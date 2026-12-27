import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check } from 'mmv3'
import { loadMap } from '../src/map.ts'
import { readFixture } from './files.ts'

const base = `type wff #0000ff;
var wff ph() = "p";
var wff ps() = "q";
wff imp(wff, wff) = "$0 > $1";
axiom ax-mp() { ph, imp ph ps } = ps;
axiom ax-1() {} = imp ph (imp ps ph);
`
const a1i = 'theorem a1i() { ph } = imp ps ph: by { 0: ax-1[..]; qed: ax-mp !0 @0; }'

function load(files: Record<string, string>, path = 'book.mmv3') {
  const result = loadMap(path, (target) => files[target])
  return result.ok ? result.map : assert.fail(JSON.stringify(result.diagnostics))
}

/** 每個錯誤的 [檔案, code, 標示的文字]。 */
function errors(files: Record<string, string>, path = 'book.mmv3') {
  const result = loadMap(path, (target) => files[target])
  if (result.ok) assert.fail('應該不能當作地圖')
  return result.diagnostics.map(({ file, code, range }) => [file, code, files[file]!.slice(range.from, range.to)])
}

/** 單一檔案的地圖裡，哪些定理有附證明。 */
function given(source: string, path = 'book.mmv3') {
  return [...load({ [path]: source }, path).theorems.values()].filter((theorem) => theorem.given).map(({ name }) => name)
}

test('核心的範例都能當作地圖，基礎可以獨立檢查', () => {
  const books = {
    book: ['book.mmv3', ['a1i', 'a2i', 'id', 'syl']],
    'markdown-book': ['book.mmv3.md', ['a1i', 'a2i', 'id', 'syl']],
    'macro-book': ['book.settings.json', ['a1d', 'a1i', 'a2i', 'id', 'syl']],
    project: ['main.mmv3', undefined],
    '.': ['prop.mmv3', undefined],
  } as const
  for (const [folder, [path, names]] of Object.entries(books)) {
    const result = loadMap(path, readFixture(folder))
    assert.ok(result.ok, folder)
    const { base, theorems, files } = result.map
    const checked = check(base)
    assert.ok(checked.ok, folder)
    assert.ok(checked.declarations.length !== 0 && checked.declarations.every(({ kind }) => kind !== 'theorem'), folder)
    assert.ok(theorems.size !== 0, folder)
    if (names) assert.deepEqual([...theorems.keys()].sort(), names)
    // 讀到的檔案就是完整的副本
    const copy = loadMap(path, (target) => files.get(target))
    assert.ok(copy.ok && copy.map.base === base, folder)
  }
})

test('定理依書的順序，derive 附證明', () => {
  const result = loadMap('book.settings.json', readFixture('macro-book'))
  assert.ok(result.ok)
  const { theorems, macros } = result.map
  assert.deepEqual([...theorems.values()].map(({ name, file, given }) => [name, file, given]), [
    ['id', 'ch1/id.mmv3.md', false],
    ['a1i', 'ch1/inference.mmv3.md', false],
    ['a2i', 'ch1/inference.mmv3.md', true],
    ['syl', 'ch2/syl.mmv3', false],
    ['a1d', 'ch2/syl.mmv3', true],
  ])
  assert.equal(theorems.get('a2i')!.source, 'derive a2i = inference ax-2;')
  assert.deepEqual(Object.keys(macros as object), ['inference', 'deduction'])
})

test('後面章節的 type、symbol 和 axiom 也在基礎裡', () => {
  const map = load({
    'book.mmv3': 'include "./1.mmv3", "./2.mmv3.md";',
    '1.mmv3': base + a1i,
    '2.mmv3.md': `> \`\`\`mmv3\n> type setvar #ff0000; var setvar x() = "x";\n> wff all(setvar,\n>   wff) = "A $0 $1";\n> axiom ax-gen() { ph } = all x ph;\n> theorem g() { ph } =\n>   all x ph: by { qed: ax-gen[..] !0; }\n> \`\`\``,
  })
  const { ok, declarations } = check(map.base)
  assert.ok(ok)
  assert.deepEqual(declarations.map(({ name }) => name), ['wff', 'ph', 'ps', 'imp', 'ax-mp', 'ax-1', 'setvar', 'x', 'all', 'ax-gen'])
  assert.ok(check(map.base + map.theorems.get('g')!.source).ok)
  assert.deepEqual(map.macros, {})
})

test('@given 標記它後面的定理', () => {
  const other = a1i.replace('a1i', 'other')
  assert.deepEqual(given(`${base}// @given\n${a1i}\n${other}`), ['a1i'])
  assert.deepEqual(given(`${base}${a1i}\n  //@given  \r\n// 很難\n\n${other}`), ['other'])
  assert.deepEqual(given(`# 書\n\n\`\`\`mmv3\n${base}\`\`\`\n\n> \`\`\`mmv3\n> // @given\n> ${a1i}\n> \`\`\`\n\n- 清單\n\n  \`\`\`mmv3\n  // @given\n  ${other}\n  \`\`\`\n`, 'book.mmv3.md'), ['a1i', 'other'])
})

test('不是標記的註解', () => {
  const inside = a1i.replace('qed:', '\n// @0\n// @given\nqed:')
  assert.deepEqual(given(`${base}// @syl 的推論\n// 可以寫 @given\n${inside}`), [])
  // 說明文字不是註解
  assert.deepEqual(given(`// @given\n\n\`\`\`mmv3\n${base}${a1i}\n\`\`\``, 'book.mmv3.md'), [])
})

test('寫錯的標記', () => {
  const cases: [string, string][] = [
    [`${base}// @gvien\n${a1i}`, '// @gvien'],
    [`${base}// @given 太難\n${a1i}`, '// @given 太難'],
    [`${base}${a1i} // @given\n${a1i.replace('a1i', 'other')}`, '// @given'],
    [`// @given\n${base}`, '// @given'],
    [`${base}${a1i}\n// @given`, '// @given'],
  ]
  for (const [source, text] of cases) assert.deepEqual(errors({ 'book.mmv3': source }), [['book.mmv3', 'MAP_MARK', text]])
  // 不能標記下一個區塊的定理
  const split = `\`\`\`mmv3\n${base}// @given\n\`\`\`\n\n\`\`\`mmv3\n${a1i}\n\`\`\``
  assert.deepEqual(errors({ 'book.mmv3.md': split }, 'book.mmv3.md'), [['book.mmv3.md', 'MAP_MARK', '// @given']])
})

test('地圖不能使用玩家的名稱', () => {
  const source = `${base}var wff my.x() = "x"; ${a1i.replace('a1i', 'my.a1i')} ${a1i.replace('a1i', 'my-a1i')}`
  assert.deepEqual(errors({ 'book.mmv3': source }), [['book.mmv3', 'MAP_NAME', 'my.x'], ['book.mmv3', 'MAP_NAME', 'my.a1i']])
})

test('地圖不能用到資料夾外面的檔案', () => {
  assert.deepEqual(errors({ 'book.mmv3': `import "./lib/../../base.mmv3"; ${a1i}`, '../base.mmv3': base }), [['book.mmv3', 'MAP_OUTSIDE', './lib/../../base.mmv3']])
  assert.deepEqual(errors({ 'book.settings.json': '{ "entry": "../b.mmv3" }', '../b.mmv3': base }, 'book.settings.json'), [['book.settings.json', 'MAP_OUTSIDE', '']])
  // 完全不會去讀，因為地圖可能來自別人
  const read: string[] = []
  const files: Record<string, string> = { 'book.mmv3': 'include "../secret.mmv3", "/etc/secret.mmv3", "./1.mmv3";', '1.mmv3': 'import "./x/../../secret.mmv3";' }
  assert.ok(!loadMap('book.mmv3', (path) => {
    read.push(path)
    return files[path]
  }).ok)
  assert.deepEqual([...new Set(read)].sort(), ['1.mmv3', 'book.mmv3'])
})

test('沒通過檢查的書不能當作地圖', () => {
  assert.deepEqual(errors({ 'book.mmv3': `${base}// @gvien\ntheorem t() {} = ph: by { qed: nope; }` }), [['book.mmv3', 'UNKNOWN_STATEMENT', 'nope']])
  assert.deepEqual(errors({ 'book.settings.json': '{' }, 'book.settings.json'), [['book.settings.json', 'SETTINGS_INVALID', '']])
  assert.throws(() => loadMap('book.mmv3', () => undefined), /cannot read "book\.mmv3"/)
})

test('設定檔開頭可以有 BOM，也可以省略 macros', () => {
  const files = { 'book.settings.json': '\uFEFF{ "entry": "./b.mmv3" }', 'b.mmv3': base + a1i }
  assert.deepEqual(load(files, 'book.settings.json').macros, {})
  assert.equal(load(files, './x/../book.settings.json').path, 'book.settings.json')
})
