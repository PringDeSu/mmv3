import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { parser } from 'mmv3'
import oniguruma from 'vscode-oniguruma'
import textmate from 'vscode-textmate'

const require = createRequire(import.meta.url)
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

await oniguruma.loadWASM(readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')))
const registry = new textmate.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
    createOnigString: (text) => new oniguruma.OnigString(text),
  }),
  loadGrammar: async () => textmate.parseRawGrammar(read('../syntaxes/mmv3.tmLanguage.json'), 'mmv3.json'),
})
const grammar = (await registry.loadGrammar('source.mmv3'))!

/** 有上色的文字和它最內層的 scope，不含 ".mmv3"。 */
function tokenize(source: string): { from: number; text: string; scope: string }[] {
  let state = textmate.INITIAL
  let start = 0
  return source.split('\n').flatMap((line) => {
    const { tokens, ruleStack } = grammar.tokenizeLine(line, state)
    state = ruleStack
    const from = start
    start += line.length + 1
    return tokens.flatMap(({ startIndex, endIndex, scopes }) => {
      const text = line.slice(startIndex, endIndex)
      const scope = scopes.at(-1)!.replace(/\.mmv3$/, '')
      return scopes.length === 1 || text.trim() === '' ? [] : [{ from: from + startIndex, text, scope }]
    })
  })
}
const colors = (source: string) => tokenize(source).map(({ text, scope }) => `${text}: ${scope}`)

test('宣告', () => {
  assert.deepEqual(colors('type wff #0000ff; // 註解'), ['type: storage.type', 'wff: entity.name.type', '#0000ff: constant.other.color', '// 註解: comment.line.double-slash'])
  assert.deepEqual(colors('var wff ph() = "x";').slice(0, 3), ['var: storage.modifier', 'wff: entity.name.type', 'ph: entity.name.function'])
  assert.deepEqual(colors('wff imp(wff, wff) = "x";').slice(0, 2), ['wff: entity.name.type', 'imp: entity.name.function'])
  assert.deepEqual(colors('import "./a.mmv3";')[0], 'import: keyword.control.import')
})

test('sentence 裡的括號不是 symbol 的宣告，名稱裡的關鍵字不上色', () => {
  assert.deepEqual(colors('axiom ax-1() { imp ph (imp ps ph) } = imp ph (imp ps ph);'), ['axiom: storage.type', 'ax-1: entity.name.function'])
  assert.deepEqual(colors('axiom a() {} = by.type type-x my-axiom;'), ['axiom: storage.type', 'a: entity.name.function'])
})

test('證明', () => {
  assert.deepEqual(colors('theorem t() {} = ph: by {\n  0: ax-1[ph: imp ph ph, ..] !0;\n  qed: t @0;\n}\naxiom'), [
    'theorem: storage.type', 't: entity.name.function', 'by: keyword.other', '0: variable.other.label', 'ax-1: entity.name.function',
    'ph: variable.parameter', '..: keyword.operator.rest', '!0: variable.other.label', 'qed: variable.other.label', 't: entity.name.function',
    '@0: variable.other.label', 'axiom: storage.type',
  ])
})

test('寫到一半的證明不影響後面的宣告', () => {
  assert.deepEqual(colors('theorem t() {} = ph: by {\n  0: a[ph: \n\naxiom b() {} = ph;').slice(-2), ['axiom: storage.type', 'b: entity.name.function'])
})

test('derive', () => {
  const derive = ['derive: storage.type', 'con4d: entity.name.function', 'deduction: keyword.other', 'con4: entity.name.function']
  assert.deepEqual(colors('derive con4d = deduction con4;'), derive)
  assert.deepEqual(colors('derive con4d // 註解\n  = deduction\n  con4;'), derive.toSpliced(2, 0, '// 註解: comment.line.double-slash'))
  assert.deepEqual(colors('derive x = m a b.c;').slice(-2), ['a: entity.name.function', 'b.c: entity.name.function'])
})

test('寫到一半的 derive 和證明，互相不影響', () => {
  const first = 'derive: storage.type'
  assert.deepEqual(colors('theorem t() {} = ph: by {\n  0: a[ph: \n\nderive b = m c;').slice(-4), [first, 'b: entity.name.function', 'm: keyword.other', 'c: entity.name.function'])
  assert.deepEqual(colors('theorem t() {} = ph: by {\n  0: a\n\nderive b = m c;').slice(-4)[0], first)
  for (const start of ['derive', 'derive a', 'derive a =', 'derive a = m', 'derive a = m b']) {
    assert.deepEqual(colors(`${start}\naxiom b() {} = ph;`).slice(-2), ['axiom: storage.type', 'b: entity.name.function'], start)
    assert.deepEqual(colors(`${start}\nderive b = m c;`).slice(-4)[0], first, start)
  }
})

// 以核心的 parser 為準，上色的結果要一致
test('範例檔的上色和 parser 相同', () => {
  const expected: Record<string, string> = {
    TypeKeyword: 'storage.type', AxiomKeyword: 'storage.type', TheoremKeyword: 'storage.type', DeriveKeyword: 'storage.type', VarKeyword: 'storage.modifier', ByKeyword: 'keyword.other',
    IncludeKeyword: 'keyword.control.import', ImportKeyword: 'keyword.control.import', ColorCode: 'constant.other.color', Type: 'entity.name.type', Cite: 'entity.name.function', Macro: 'keyword.other',
    Arg: 'variable.other.label', Comment: 'comment.line.double-slash', 'TypeDef/Name': 'entity.name.type', 'SymbolDef/Name': 'entity.name.function',
    'AxiomDef/Name': 'entity.name.function', 'TheoremDef/Name': 'entity.name.function', 'DeriveDef/Name': 'entity.name.function', 'ProofLine/Name': 'variable.other.label', 'VarTableEntry/Var': 'variable.parameter',
  }
  const root = new URL('../../mmv3/test/fixtures/valid/', import.meta.url)
  const files = globSync('**/*.mmv3', { cwd: root })
  assert.ok(files.includes('macro-book/ch2/syl.mmv3'))      // 有 derive
  for (const file of files) {
    const source = readFileSync(new URL(file, root), 'utf8')
    const wanted: string[] = []
    parser.parse(source).iterate({
      enter: ({ name, from, to, node }) => {
        const scope = expected[name] ?? expected[`${node.parent?.name}/${name}`]
        if (scope) wanted.push(`${from} ${source.slice(from, to)}: ${scope}`)
      },
    })
    const found = tokenize(source).filter(({ scope }) => !/^(string|keyword\.operator)/.test(scope))
    assert.deepEqual(found.map(({ from, text, scope }) => `${from} ${text}: ${scope}`), wanted, file)
  }
})
