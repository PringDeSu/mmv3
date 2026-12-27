import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Books, checkFrom, checkOpen, diagnosticsByFile, isSource, lineLocator, outcomes, visibleRange, type Mark } from '../src/checker.ts'

const base = 'type wff #000000; var wff ph() = "p"; axiom ax() {} = ph;'
const theorem = (name: string, cite: string) => `theorem ${name}() {} = ph: by { qed: ${cite}[..]; }`

function setup(files: Record<string, string>) {
  const read = (path: string) => files[path]
  const books = new Books()
  const update = () => books.update(Object.keys(files), read)
  update()
  return {
    books, update,
    /** 打開這些檔案時，各從哪裡開始檢查，以及每個檔案的錯誤代號。 */
    check: (open: string[], preferred?: string) => {
      const checks = checkOpen(open, books, read, () => preferred)
      return {
        entries: Object.fromEntries([...checks].map(([path, { entry }]) => [path, entry])),
        settings: Object.fromEntries([...checks].map(([path, { settings }]) => [path, settings])),
        errors: Object.fromEntries([...diagnosticsByFile(checks)].map(([path, list]) => [path, list.map(({ code }) => code)])),
      }
    },
  }
}

test('哪些檔案是 mmv3', () => {
  assert.deepEqual(['/a.mmv3', '/a.mmv3.md', '/a.md', '/a.mmv3.txt', '/mmv3'].map(isSource), [true, true, false, false, false])
})

test('從最外層的章節檔開始檢查', () => {
  const { check } = setup({
    '/w/book.mmv3.md': '# 書\n```mmv3\ninclude "./base.mmv3", "./c1/chapter.mmv3";\n```',
    '/w/base.mmv3': base,
    '/w/c1/chapter.mmv3': 'include "./a.mmv3.md";',
    '/w/c1/a.mmv3.md': `\`\`\`mmv3\n${theorem('a', 'ax')}\n\`\`\``,
    '/w/draft.mmv3': 'import "./base.mmv3"; ' + theorem('d', 'nope'),
  })
  const { entries, errors } = check(['/w/c1/a.mmv3.md', '/w/c1/chapter.mmv3', '/w/draft.mmv3'])
  assert.deepEqual(entries, { '/w/c1/a.mmv3.md': '/w/book.mmv3.md', '/w/c1/chapter.mmv3': '/w/book.mmv3.md', '/w/draft.mmv3': '/w/draft.mmv3' })
  assert.deepEqual(errors, { '/w/draft.mmv3': ['UNKNOWN_STATEMENT'] })
})

test('屬於很多本書、互相 include、不存在的檔案', () => {
  const { books, check } = setup({
    '/b.mmv3': 'include "./x.mmv3";', '/a.mmv3': 'include "./x.mmv3";', '/x.mmv3': '',
    '/p.mmv3': 'include "./q.mmv3";', '/q.mmv3': 'include "./p.mmv3";',
  })
  assert.equal(books.entryOf('/x.mmv3'), '/a.mmv3')
  assert.equal(books.entryOf('/p.mmv3'), '/p.mmv3')
  assert.deepEqual(check(['/nope.mmv3']), { entries: {}, settings: {}, errors: {} })
})

test('檔案改變後，所屬的書也跟著改變', () => {
  const files: Record<string, string> = { '/book.mmv3': 'include "./a.mmv3";', '/a.mmv3': '' }
  const { books } = setup(files)
  assert.equal(books.entryOf('/a.mmv3'), '/book.mmv3')
  files['/book.mmv3'] = ''
  books.update(Object.keys(files), (path) => files[path])
  assert.equal(books.entryOf('/a.mmv3'), '/a.mmv3')
})

test('指定的起點用不到目前的檔案，或不存在時，自動尋找', () => {
  const { check } = setup({ '/a.mmv3': 'include "./x.mmv3";', '/b.mmv3': 'include "./x.mmv3";', '/x.mmv3': '', '/y.mmv3': '' })
  assert.deepEqual(check(['/x.mmv3', '/y.mmv3'], '/b.mmv3').entries, { '/x.mmv3': '/b.mmv3', '/y.mmv3': '/y.mmv3' })
  assert.deepEqual(check(['/x.mmv3'], '/nope.mmv3').entries, { '/x.mmv3': '/a.mmv3' })
  // 狀態列靠這個分辨「不存在」和「沒有用到目前的檔案」
  const checks = new Map()
  checkOpen(['/y.mmv3'], new Books(), (path) => (path === '/nope.mmv3' ? undefined : ''), () => '/nope.mmv3', checks)
  assert.deepEqual([checks.has('/nope.mmv3'), checks.get('/nope.mmv3')], [true, undefined])
})

test('從設定檔開始檢查', () => {
  const files: Record<string, string> = {
    '/w/book.settings.json': '{ "entry": "./ch/book.mmv3", "macros": { "inference": { "imp": "imp", "mp": "ax-mp" } } }',
    '/w/ch/book.mmv3': `${base} var wff ps() = "q"; wff imp(wff, wff) = "$0$1"; axiom ax-mp() { ph, imp ph ps } = ps; axiom ax-1() {} = imp ph (imp ps ph); derive a1i = inference ax-1;`,
  }
  const read = (path: string) => files[path]
  const check = checkFrom('/w/book.settings.json', read)!
  assert.deepEqual([check.result.ok, check.entry, check.settings, [...check.sources.keys()]], [true, '/w/ch/book.mmv3', '/w/book.settings.json', ['/w/book.settings.json', '/w/ch/book.mmv3']])
  assert.equal(checkFrom('/w/ch/book.mmv3', read)!.settings, undefined)

  // 不知道從哪裡開始時，內容仍然包含設定檔，才能標示它的錯誤
  const broken = checkFrom('/w/book.settings.json', () => '{')!
  assert.deepEqual([broken.entry, [...broken.sources]], ['/w/book.settings.json', [['/w/book.settings.json', '{']]])
  assert.deepEqual(broken.result.diagnostics.map(({ code }) => code), ['SETTINGS_INVALID'])
  assert.equal(checkFrom('/nope/book.settings.json', read), undefined)
})

// 有設定檔的書。derive 能通過，代表使用了那份設定

const logic = `${base} var wff ps() = "q"; wff imp(wff, wff) = "$0$1"; axiom ax-mp() { ph, imp ph ps } = ps; axiom ax-1() {} = imp ph (imp ps ph);`
const settings = (entry: string) => `{ "entry": "${entry}", "macros": { "inference": { "imp": "imp", "mp": "ax-mp" } } }`
const derive = (name: string) => `derive ${name} = inference ax-1;`

test('屬於設定檔的書時，從它的 entry 開始，優先於指定的起點', () => {
  const { check } = setup({
    '/w/book.settings.json': settings('./all/book.mmv3'),
    '/w/all/book.mmv3': 'include "../base.mmv3", "./chapter.mmv3";',
    '/w/all/chapter.mmv3': 'include "../a.mmv3";',
    '/w/base.mmv3': logic, '/w/a.mmv3': derive('a'),
    '/w/draft.mmv3': `import "./base.mmv3"; ${derive('d')}`,
    '/w/other.mmv3': 'include "./loose.mmv3";', '/w/loose.mmv3': '',
  })
  const open = ['/w/book.settings.json', '/w/all/book.mmv3', '/w/all/chapter.mmv3', '/w/a.mmv3']
  for (const preferred of [undefined, '/w/base.mmv3', '/w/a.mmv3']) {
    const { entries, settings, errors } = check(open, preferred)
    assert.deepEqual(entries, Object.fromEntries(open.map((path) => [path, '/w/all/book.mmv3'])))
    assert.deepEqual(settings, Object.fromEntries(open.map((path) => [path, '/w/book.settings.json'])))
    assert.deepEqual(errors, {})
  }
  // 不屬於那本書的，和沒有設定檔時相同
  assert.deepEqual(check(['/w/draft.mmv3', '/w/loose.mmv3']), {
    entries: { '/w/draft.mmv3': '/w/draft.mmv3', '/w/loose.mmv3': '/w/other.mmv3' },
    settings: { '/w/draft.mmv3': undefined, '/w/loose.mmv3': undefined },
    errors: { '/w/draft.mmv3': ['MACRO_DISABLED'] },
  })
})

test('只有被 import 的檔案，使用真的有讀到它的設定', () => {
  const { check } = setup({
    '/book.settings.json': settings('./main.mmv3'),
    '/main.mmv3': 'import "./lib/x/a.mmv3";',
    '/lib/x/a.mmv3': `import "../../base.mmv3"; ${derive('a')}`,
    '/base.mmv3': logic,
    // 比較近，但是沒有用到 a
    '/lib/book.settings.json': settings('./b.mmv3'), '/lib/b.mmv3': '',
  })
  const { settings: used, errors } = check(['/lib/x/a.mmv3', '/lib/b.mmv3'])
  assert.deepEqual([used, errors], [{ '/lib/x/a.mmv3': '/book.settings.json', '/lib/b.mmv3': '/lib/book.settings.json' }, {}])
})

test('屬於很多份設定時，選資料夾最淺的，再依路徑排序', () => {
  const { check } = setup({
    '/w/z/book.settings.json': settings('./book.mmv3'), '/w/z/book.mmv3': 'include "../lib/book.mmv3";',
    '/w/y/book.settings.json': settings('./book.mmv3'), '/w/y/book.mmv3': 'include "../lib/book.mmv3";',
    '/w/lib/deep/book.settings.json': settings('../book.mmv3'), '/w/lib/book.mmv3': 'include "./a.mmv3";', '/w/lib/a.mmv3': '',
  })
  assert.deepEqual(check(['/w/lib/a.mmv3']).settings, { '/w/lib/a.mmv3': '/w/y/book.settings.json' })
})

test('設定檔壞掉時，其他檔案用原本的方式檢查，並顯示設定檔的錯誤', () => {
  const files: Record<string, string> = {
    '/w/book.settings.json': '{', '/w/book.mmv3': 'include "./base.mmv3", "./a.mmv3";', '/w/base.mmv3': logic, '/w/a.mmv3': derive('a'),
    '/x.mmv3': '',
  }
  const { check, update } = setup(files)
  const open = ['/w/a.mmv3', '/w/base.mmv3', '/x.mmv3']
  for (const [source, code] of [['{', 'SETTINGS_INVALID'], [settings('./nope.mmv3'), 'FILE_NOT_FOUND'], [settings('book.mmv3'), 'PATH_INVALID']] as const) {
    files['/w/book.settings.json'] = source
    update()
    assert.deepEqual(check(open), {
      entries: { '/w/a.mmv3': '/w/book.mmv3', '/w/base.mmv3': '/w/book.mmv3', '/x.mmv3': '/x.mmv3' },
      settings: { '/w/a.mmv3': undefined, '/w/base.mmv3': undefined, '/x.mmv3': undefined },
      errors: { '/w/book.settings.json': [code], '/w/a.mmv3': ['MACRO_DISABLED'] },
    })
    // 設定檔自己也打開時，錯誤仍然只有一個
    assert.deepEqual(check(['/w/a.mmv3', '/w/book.settings.json']).errors, { '/w/book.settings.json': [code], '/w/a.mmv3': ['MACRO_DISABLED'] })
  }
  // 修正之後
  files['/w/book.settings.json'] = settings('./book.mmv3')
  update()
  assert.deepEqual(check(open).errors, {})
  delete files['/w/book.settings.json']
  update()
  assert.deepEqual(check(open).errors, { '/w/a.mmv3': ['MACRO_DISABLED'] })
})

test('設定檔壞掉時，同一本書仍然只檢查一次，位置也找得到', () => {
  const files: Record<string, string> = { 'book.settings.json': '{', 'book.mmv3': 'include "./a.mmv3", "./b.mmv3";', 'a.mmv3': '', 'b.mmv3': '' }
  const { books } = setup(files)
  const checks = checkOpen(['a.mmv3', 'b.mmv3'], books, (path) => files[path], () => undefined)
  assert.equal(new Set(checks.values()).size, 1)
  const { sources, result } = checks.get('a.mmv3')!
  assert.deepEqual([result.ok, result.diagnostics.every(({ file }) => sources.has(file))], [false, true])
})

test('同一個檔案的錯誤只顯示一次，打開的檔案用它自己的書', () => {
  // x 單獨檢查時看不到 base；在書裡則沒有問題
  const files = {
    '/book.mmv3': 'include "./base.mmv3", "./x.mmv3";', '/base.mmv3': `${base} axiom bad() {} = nope;`,
    '/x.mmv3': theorem('x', 'ax'), '/draft.mmv3': 'import "./x.mmv3";',
  }
  assert.deepEqual(setup(files).check(['/draft.mmv3', '/x.mmv3']).errors, { '/base.mmv3': ['UNKNOWN_SYMBOL'] })
  assert.deepEqual(setup(files).check(['/draft.mmv3']).errors, { '/x.mmv3': ['UNKNOWN_SYMBOL', 'UNKNOWN_STATEMENT'] })
})

test('位置', () => {
  const locate = lineLocator('ab\r\nc\n\nd')
  assert.deepEqual([0, 2, 4, 6, 7, 8].map((offset) => { const { line, character } = locate(offset); return [line, character] }),
    [[0, 0], [0, 2], [1, 0], [2, 0], [3, 0], [3, 1]])
  assert.deepEqual(visibleRange('ab  \n', { from: 5, to: 5 }), { from: 1, to: 2 })
  assert.deepEqual(visibleRange('  ', { from: 2, to: 2 }), { from: 0, to: 2 })
  assert.deepEqual(visibleRange('abc', { from: 0, to: 2 }), { from: 0, to: 2 })
})

test('每個宣告是否通過，同一行只有一個', () => {
  const files: Record<string, string> = {
    '/book.mmv3': 'include "./base.mmv3", "./a.mmv3.md";', '/base.mmv3': base,
    '/a.mmv3.md': `說明\n\n> \`\`\`mmv3\n> ${theorem('a', 'ax')}\n> ${theorem('b', 'nope')}\n>   axiom c() {} = ph; ${theorem('d', 'nope')}\n> theorem e() {\n> \`\`\``,
  }
  const check = checkFrom('/book.mmv3', (path) => files[path])!
  assert.deepEqual(outcomes(check, '/base.mmv3'), [{ line: 0, character: 0, ok: true }])
  assert.deepEqual(outcomes(check, '/a.mmv3.md').map(({ line, character, ok }) => [line, character, ok]), [[3, 2, true], [4, 2, false], [5, 4, false], [6, 2, false]])
  assert.deepEqual([outcomes(check, '/book.mmv3'), outcomes(check, '/x.mmv3')], [[], []])
})

test('自己決定符號，同一行顯示最需要注意的', () => {
  const source = `${base}\n${theorem('a', 'ax')} ${theorem('b', 'ax')}\n${theorem('a2', 'ax')} ${theorem('b2', 'no')} axiom c() {} = ph;`
  const check = checkFrom('/a.mmv3', () => source)!
  const marks: Record<string, Mark> = {
    a: { symbol: '✓', title: '可以提交', tone: 'info' },
    a2: { symbol: '○', title: '還沒寫', tone: 'muted' },
    c: { symbol: '●', title: '已加入', tone: 'ok' },
  }
  assert.deepEqual(outcomes({ ...check, mark: ({ name }) => marks[name!] }, '/a.mmv3'), [
    { line: 0, character: 0, ok: true },
    { line: 1, character: 0, ok: true, mark: marks.a },
    { line: 2, character: 0, ok: false },                 // b2 沒有自己的符號，而且有錯
  ])
  assert.deepEqual(outcomes({ ...check, mark: ({ name }) => (name === 'b2' ? marks.a2 : marks.c) }, '/a.mmv3').map(({ mark }) => mark?.symbol), ['●', '●', '○'])
})

test('換算行和欄的結果和逐行尋找相同', () => {
  const source = 'a\n\r\nbc\r\rd\n'.repeat(5)
  const locate = lineLocator(source)
  for (let offset = 0; offset <= source.length; offset++) {
    const lines = source.slice(0, offset).split(/\r\n|\r|\n/)
    // 位置在 \r 和 \n 中間時，仍然是前一行
    if (source[offset - 1] === '\r' && source[offset] === '\n') continue
    assert.deepEqual(locate(offset), { line: lines.length - 1, character: lines.at(-1)!.length })
  }
})
