import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBook, toJson, type CheckResult, type Declaration } from 'mmv3'
import { checkFrom, findDefinition, toPage, type Check } from 'mmv3-view'
import { ELSEWHERE, exportBook, loadMap, newSession, preview, pullPage, readPage, type Preview, type PreviewOptions, type Session } from '../src/index.ts'
import { readFixture } from './files.ts'
import { a1i, a2i, base, macros, makeMap, play, syl, sylAlone } from './maps.ts'

const map = makeMap([base, a1i, a2i, syl])
const empty = (source: string) => source.replace(/\{ 0: .*;/, '{ qed: ;')
const helper = 'theorem my.k() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }'

/** 草稿裡的宣告和狀態，依順序。 */
function statesOf(shown: Preview) {
  return shown.result.declarations.filter(({ file }) => file === shown.entry).map((declaration) => {
    const { kind, ...rest } = shown.stateOf(declaration)!
    return [declaration.name, kind, ...Object.values(rest)]
  })
}

function run(session: Session, source: string, path = 'draft.mmv3', options?: PreviewOptions) {
  const shown = preview(session, path, source, options)
  const check: Check = shown
  const { cards, inlines } = toPage(check, path)
  return { shown, check, states: statesOf(shown), html: cards.map(({ html }) => html).join('\n'), inlines, errors: shown.result.diagnostics.map(({ code, range }) => [code, source.slice(range.from, range.to)]) }
}

test('每一種狀態', () => {
  const given = makeMap([base, `${a1i}\n${a2i}\n// @given\n${syl}\ntheorem id() {} = imp ph ph: by { 0: ax-2[ph: ph, ps: imp ph ph, ch: ph]; 1: ax-1[ph: ph, ps: imp ph ph]; 2: ax-mp @1 @0; 3: ax-1[ph: ph, ps: ph]; qed: ax-mp @3 @2; }`])
  const session = play(given, a1i, helper)
  const { states, errors, html, shown } = run(session, [
    'var wff ph() = "p";', a1i, empty(a2i), syl, helper.replace('qed', '// 新的\nqed'), 'theorem my.new() { ph } = ph: by { qed: ax-1[..]; }', helper.replace('my.k', 'my.m'),
    'axiom my.c() {} = ph;', 'theorem my.u() {} = ph: by { qed: my.c[..]; }', empty(a1i),
  ].join('\n'))
  assert.deepEqual(states, [
    ['ph', 'basic'], ['a1i', 'accepted'], ['a2i', 'unwritten'], ['syl', 'locked', ['a2i']], ['my.k', 'ready', true], ['my.new', 'failed'], ['my.m', 'ready', false], ['my.u', 'failed'], ['a1i', 'proved'],
  ])
  assert.deepEqual(errors, [['CONCLUSION_MISMATCH', 'qed: ax-1[..];'], ['GAME_AXIOM', 'my.c'], ['GAME_CITE', 'my.c']])
  // 違反規則的只顯示錯誤，沒有卡片
  assert.ok(html.includes('only the map can declare axioms') && !html.includes('id="mmv3-my.c"'))
  // 還沒寫和鎖住的只顯示敘述
  const proofs = new Map(shown.result.declarations.filter(({ file }) => file === 'draft.mmv3').map(({ range, statement }) => [range.from, statement?.proof.length]))
  assert.deepEqual([...proofs.values()], [undefined, 2, 0, 0, 1, 1, 1, 1, 0])
  // 和提交的結果相同
  assert.deepEqual([shown.submission.accepted, shown.submission.replaced], [['my.m'], ['my.k']])
  assert.equal(session.accepted.length, 2)
})

/** 不比較 import、連結的目標，以及通過的符號，因為說明文字會提到還沒證明的定理。 */
const clean = (html: string) => html.replace(/ (data-)?href="[^"]*"/g, '').replace(/ ?<span class="mmv3-(ok|error)" title="[^"]*">[✓✗]<\/span>/g, '')
  .replace(/<div class="mmv3-card"><div class="code-line" data-line="\d+"><span class="mmv3-kind">import.*?<\/div><\/div>/gs, '')

test('通過的卡片和直接檢查原書相同', () => {
  const read = readFixture('macro-book')
  const loaded = loadMap('book.settings.json', read)
  assert.ok(loaded.ok)
  const real = checkFrom('book.settings.json', read)!
  const noImport = (file: string) => read(file)!.replace(/^import .*$/gm, (line) => ' '.repeat(line.length))
  let session = newSession(loaded.map)
  for (const file of ['ch1/inference.mmv3.md', 'ch1/id.mmv3.md', 'ch2/syl.mmv3']) {
    // 提交之前和之後，也就是新的和重複的
    for (const state of ['ready', 'accepted']) {
      const { shown, check, errors } = run(session, noImport(file), file, { files: loaded.map.files })
      assert.deepEqual([errors, new Set(statesOf(shown).map(([, kind]) => kind))], [[], new Set([state])], file)
      const [ours, theirs] = [toPage(check, file), toPage(real, file)]
      assert.deepEqual(ours.cards.map(({ html }) => clean(html)), theirs.cards.map(({ html }) => clean(html)), file)
      assert.deepEqual([...ours.inlines].map(([text, html]) => [text, clean(html)]), [...theirs.inlines].map(([text, html]) => [text, clean(html)]), file)
      session = shown.submission.session
    }
  }
})

test('不能引用的原因寫在卡片裡', () => {
  const wrong = a1i.replace('imp ps ph', 'imp ph ph').replace('ax-1[..]', 'ax-1[ps: ph, ..]')
  const { html, errors, states } = run(newSession(map), [
    'theorem my.a() { ph } = imp ps ph: by { qed: a1i[..] !0; }', wrong, 'theorem my.b() { ph } = imp ph ph: by { qed: a1i[..] !0; }', 'theorem my.d() {} = ph: by { qed: nope; }',
  ].join('\n'))
  assert.deepEqual(states.map(([, kind]) => kind), ['failed', 'failed', 'failed', 'failed'])
  assert.deepEqual(errors, [['GAME_CITE', 'a1i'], ['GAME_STATEMENT', 'a1i'], ['GAME_CITE', 'a1i'], ['UNKNOWN_STATEMENT', 'nope']])
  // 核心認為 wrong 沒有錯，所以會顯示成可以引用
  assert.equal(html.split('沒有可以引用的').length, 4)
  assert.ok(html.includes('&#34;a1i&#34; cannot be used, because it was not accepted'))
  assert.ok(!html.includes('unknown statement'))
})

test('說明文字可以提到還沒證明的定理，連結指到真正的檔案', () => {
  const files = new Map([...map.files, ['my/tmp.mmv3.md', `\`\`\`mmv3\n${helper}\n\`\`\`\n`]])
  const session = play(map, helper, a1i)
  const page = (names: string[]) => `${names.map((name) => `\`@${name}\``).join(' ')} \`$imp ph ps\`\n\n- 清單\n\n  \`\`\`mmv3\n  ${empty(a2i)}\n  \`\`\`\n`
  const { inlines, errors, shown } = run(session, page(['my.k', 'a1i', 'a2i', 'syl', 'ax-1', 'nope']), 'my/a.mmv3.md', { files })
  assert.deepEqual(errors, [['UNKNOWN_STATEMENT', 'nope']])
  const href = (name: string) => / href="([^"]*)"/.exec(inlines.get(`@${name}`)!)?.[1]
  assert.deepEqual(['my.k', 'a1i', 'a2i', 'syl', 'ax-1', 'nope'].map(href), ['tmp.mmv3.md#mmv3-my.k', '../1.mmv3#L1', '#mmv3-a2i', '../3.mmv3#L1', '../0.mmv3#L7', undefined])
  // 引用旁邊的符號，由狀態決定
  const cited = shown.result.inlines.flatMap((inline) => (inline.kind === 'cite' && inline.statement ? [[inline.statement.name, shown.stateOf(inline.statement)?.kind]] : []))
  assert.deepEqual(cited, [['my.k', 'accepted'], ['a1i', 'accepted'], ['a2i', 'unwritten'], ['syl', 'unproved'], ['ax-1', 'accepted']])
  assert.ok(inlines.get('$imp ph ps')!.includes('mmv3-tex'))
  // 證明仍然不能引用
  assert.deepEqual(run(session, 'theorem my.z() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch): by { qed: a2i !0; }').errors, [['GAME_CITE', 'a2i']])
})

test('跳到定義', () => {
  const pulled = pullPage(newSession(map), '1.mmv3')!
  const own = `// 我的\n${a1i}\n${helper}`
  const files = new Map([...map.files, ['1.mmv3', pulled], ['my/own.mmv3', own], ['draft.mmv3', '舊的內容']])
  const session = play(map, own, 'theorem my.gone() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }')
  const source = `${a2i}\n// 刪掉提交過的檔案\ntheorem my.t() {} = imp ph (imp ps ph): by { 0: a1i[..] !0; 1: my.gone[..]; 2: a2i[..]; 3: syl[..]; qed: ax-1[..]; }`
  const { shown, check } = run(session, source, 'draft.mmv3', { files })
  const definition = (text: string) => {
    const found = findDefinition(check, 'draft.mmv3', source.lastIndexOf(text) + 1)!
    const { path, range, selection } = found
    const target = shown.sources.get(path)!
    return [path, target.slice(selection.from, selection.to), target.slice(range.from, range.to).split('(')[0]]
  }
  // 地圖的檔案裡還是空的，所以選玩家寫了證明的
  assert.deepEqual(definition('a1i'), ['my/own.mmv3', 'a1i', 'theorem a1i'])
  assert.deepEqual(definition('my.gone'), [ELSEWHERE, 'my.gone', 'theorem my.gone'])
  assert.deepEqual(definition('a2i'), ['draft.mmv3', 'a2i', 'theorem a2i'])
  assert.deepEqual(definition('syl'), ['3.mmv3', 'syl', 'theorem syl'])
  assert.deepEqual(definition('ax-1'), ['0.mmv3', 'ax-1', 'axiom ax-1'])
  assert.deepEqual(definition('imp'), ['0.mmv3', 'imp', 'wff imp'])
  // 沒有其他檔案時也找得到，包括還沒證明的
  const alone = preview(session, 'draft.mmv3', source)
  assert.deepEqual([...alone.sources.keys()], [ELSEWHERE, 'draft.mmv3'])
  for (const { file, name, nameRange } of alone.result.declarations) assert.equal(alone.sources.get(file)!.slice(nameRange!.from, nameRange!.to), name)
  assert.ok(alone.sources.get(ELSEWHERE)!.includes('theorem syl() { imp ph ps, imp ps ch } = imp ph ch: by {\n  qed: ;\n}\n'))
})

test('地圖有相同名稱的檔案時，不會和玩家的混在一起', () => {
  const files = new Map([
    ['book.mmv3', 'include "./environment.mmv3";\ninclude "./my/tmp.mmv3";'],
    ['environment.mmv3', base],
    ['my/tmp.mmv3', 'theorem a() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }'],
  ])
  const loaded = loadMap('book.mmv3', (path) => files.get(path))
  assert.ok(loaded.ok)
  const { shown, states } = run(play(loaded.map, helper), 'theorem a() {} = imp ph (imp ps ph): by { qed: my.k[..]; }', '/my/tmp.mmv3', { files })
  assert.deepEqual(states, [['a', 'ready', false]])
  const fileOf = (name: string) => shown.result.declarations.find((declaration) => declaration.name === name)!.file
  assert.deepEqual(['ax-1', 'my.k', 'a'].map(fileOf), ['environment.mmv3', ELSEWHERE, '/my/tmp.mmv3'])
  assert.equal(shown.sources.get('environment.mmv3'), base)
})

test('草稿裡有錯或還沒寫時，原本的仍然可以引用', () => {
  const session = play(map, a1i)
  const use = 'theorem my.t() { ph } = imp ps ph: by { qed: a1i[..] !0; }'
  for (const [source, kind] of [[empty(a1i), 'proved'], [a1i.replace('ax-1', 'nope'), 'failed']] as const) {
    const { shown, states } = run(session, `${source}\n${use}`, 'draft.mmv3', { files: map.files })
    assert.deepEqual(states.map(([name, kind]) => [name, kind]), [['a1i', kind], ['my.t', 'ready']])
    assert.deepEqual(shown.result.declarations.filter(({ name }) => name === 'a1i').map(({ file, ok }) => [file, ok]), [['1.mmv3', true], ['draft.mmv3', false]])
  }
})

test('玩家用自己的證明加入之後，地圖附的不會換掉它', () => {
  const given = makeMap([base, `${a1i}\n${a2i}\n// @given\n${syl}`])
  const session = play(given, sylAlone)
  const { states, errors, shown } = run(session, syl, 'draft.mmv3', { files: new Map([['my/own.mmv3', sylAlone]]) })
  // 地圖附的證明引用還沒證明的 a1i，所以不能顯示成已經加入
  assert.deepEqual([states, errors, shown.submission.skipped], [[['syl', 'proved']], [], ['syl']])
  assert.deepEqual(shown.result.declarations.filter(({ name }) => name === 'syl').map(({ file, ok, statement }) => [file, ok, statement!.proof.length]), [['my/own.mmv3', true, 5], ['draft.mmv3', false, 0]])
})

test('替換之後不再成立的，列出原因', () => {
  const symbols = 'wff my.f(wff) = "f $0";'
  const user = 'theorem my.t() {} = imp (my.f ph) (imp ps (my.f ph)): by { qed: ax-1[ph: my.f ph, ..]; }'
  const session = play(map, symbols, user, a1i)
  const { states, errors, shown } = run(session, `wff my.f(wff, wff) = "$0 $1";\n${user}\n${a1i}`)
  assert.deepEqual([states, shown.submission.waiting], [[['my.f', 'ready', true], ['my.t', 'waiting'], ['a1i', 'accepted']], ['my.t']])
  assert.ok(errors.length !== 0 && shown.submission.diagnostics.length === 0)
})

test('derive 的卡片', () => {
  const derived = 'derive a1d = deduction ax-1;'
  const map = makeMap([base, `${a1i}\n${a2i}\n${syl}\n${derived}`], { macros: { ...macros, deduction: { imp: 'imp', syl: 'syl', variables: ['ph', 'ps', 'ch'] } } })
  const proofOf = (session: Session) => {
    const { shown, states: [[, kind] = []] } = run(session, derived)
    const { range, statement } = shown.result.declarations.find(({ file }) => file === 'draft.mmv3')!
    assert.ok(statement?.concl && statement.proof.every((line) => line.range.from === range.from && line.range.to === range.to))
    return [kind, statement.proof.length]
  }
  const session = play(map, sylAlone)
  assert.deepEqual([proofOf(newSession(map)), proofOf(session), proofOf(play(map, sylAlone, derived))], [['locked', 0], ['ready', 2], ['accepted', 2]])
})

test('只能閱讀的檔案', () => {
  const read = readFixture('macro-book')
  const loaded = loadMap('book.settings.json', read)
  assert.ok(loaded.ok)
  const session = newSession(loaded.map)
  const { files } = loaded.map
  const real = checkFrom('book.settings.json', read)!
  for (const file of ['book.mmv3.md', 'base.mmv3.md', 'ch1/chapter.mmv3.md']) {
    const { check, errors, html, states } = run(session, readPage(session, file)!, file, { files, readOnly: true })
    assert.deepEqual([errors, states.every(([, kind]) => kind === 'basic')], [[], true], file)
    assert.ok(!html.includes('讀不到檔案') && !html.includes('✗'), file)
    assert.deepEqual(toPage(check, file).cards.map(({ html }) => clean(html)), toPage(real, file).cards.map(({ html }) => clean(html)), file)
  }
  assert.deepEqual(run(session, files.get('book.mmv3.md')!, 'book.mmv3.md').errors.map(([code]) => code), ['GAME_IMPORT', 'GAME_IMPORT', 'GAME_IMPORT'])
})

/** 不包含位置，因為在不同的檔案裡。 */
function contentOf(result: CheckResult, declaration: Declaration): string {
  const [json] = toJson({ ...result, declarations: [declaration] }).declarations
  return JSON.stringify({ ...json, file: '', nameRange: null }, (key, value) => (key === 'range' ? undefined : value))
}

test('隨機修改的草稿，預覽和提交的結果一致', () => {
  const map = makeMap([base, `${a1i}\n${a2i}\n// @given\n${syl}\nderive a1d = deduction ax-1;`], { macros: { ...macros, deduction: { imp: 'imp', syl: 'syl', variables: ['ph', 'ps', 'ch'] } } })
  let seed = 7
  const random = (limit: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % 9973 % limit
  const pick = <T>(items: readonly T[]) => items[random(items.length)]!
  const pieces = [
    a1i, a2i, syl, sylAlone, helper, 'derive a1d = deduction ax-1;', 'derive a1d = inference ax-2;', empty(a1i), empty(syl), a1i.replace('imp ps ph', 'imp ph ph'), a2i.replace('0:', '// 新的\n0:'),
    'wff my.f(wff) = "f $0";', 'wff my.f(wff, wff) = "$0 $1";', 'theorem my.t() {} = imp (my.f ph) (imp ps (my.f ph)): by { 0: my.k[..]; qed: ax-1[ph: my.f ph, ..]; }', 'theorem my.t() {} = imp (my.f ph) (imp ps (my.f ph)): by { qed: ax-1[ph: my.f ph, ..]; }',
    'theorem my.s() { imp ph ps, imp ps ch } = imp ph ch: by { qed: syl[..] !0 !1; }', 'axiom my.c() {} = ph;', 'theorem my.u() {} = ph: by { qed: my.c[..]; }', 'wff imp(wff, wff) = "$0 > $1";', '// 註解',
  ]
  const kinds = new Set<string>()
  let session = newSession(map)
  for (let i = 0; i < 1500; i++) {
    if (i % 12 === 0) session = newSession(map)
    let source = Array.from({ length: 1 + random(5) }, () => pick(pieces)).join('\n')
    if (random(3) === 0) {
      const at = random(source.length)
      source = source.slice(0, at) + pick(['', '}', '{', ';', '"', '//']) + source.slice(at + random(4))
    }
    const { submission, result, sources, stateOf } = preview(session, 'draft.mmv3', source, { files: map.files })
    const book = exportBook(submission.session)
    const real = checkBook('book.settings.json', (path) => book.get(path))
    assert.ok(real.ok)
    for (const { range, name, state } of submission.verdicts) {
      kinds.add(state.kind)
      const found = result.declarations.filter((declaration) => declaration.file === 'draft.mmv3' && declaration.range.from === range.from)
      // 語法有錯時可能只剩下碎片，沒有名稱的不一定有卡片
      if (name !== undefined || state.kind === 'forbidden') assert.equal(found.length, state.kind === 'forbidden' ? 0 : 1, source)
      for (const declaration of found) {
        assert.equal(stateOf(declaration)?.kind, state.kind)
        if (declaration.ok) assert.equal(contentOf(result, declaration), contentOf(real, real.declarations.find((other) => other.name === name && other.kind === declaration.kind)!), source)
        else if (state.kind === 'failed' || state.kind === 'waiting') assert.ok(result.diagnostics.some((error) => error.range.from >= range.from), source)
      }
    }
    for (const declaration of result.declarations) {
      const { file, name, nameRange } = declaration
      assert.ok(stateOf(declaration))
      if (nameRange) assert.equal(sources.get(file)!.slice(nameRange.from, nameRange.to), name)
    }
    session = submission.session
  }
  assert.deepEqual([...kinds].sort(), ['accepted', 'basic', 'failed', 'forbidden', 'locked', 'proved', 'ready', 'unwritten', 'waiting'])
})
