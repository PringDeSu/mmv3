import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { a1i, a2i, base, syl, sylAlone } from './maps.ts'

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
const CORE = fileURLToPath(new URL('../../mmv3/src/cli.ts', import.meta.url))
const MACRO_BOOK = fileURLToPath(new URL('../../mmv3/test/fixtures/valid/macro-book', import.meta.url))

const book = {
  'book/book.settings.json': '{ "entry": "./book.mmv3" }',
  'book/book.mmv3': 'include "./base.mmv3", "./1.mmv3.md";',
  'book/base.mmv3': base,
  'book/1.mmv3.md': `# 第 1 章\n\n先證明 \`@a1i\`。\n\n\`\`\`mmv3\n${a1i}\n${a2i}\n\`\`\`\n\n很難：\n\n\`\`\`mmv3\n// @given\n${syl}\n\`\`\`\n`,
}

/** 在暫存資料夾裡執行。start 是開始一局 book 之後，在 game 資料夾裡。 */
function setup(t: TestContext, files: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'mmv3-game-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (files: Record<string, string>) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      writeFileSync(join(root, path), text)
    }
  }
  const execute = (script: string, folder: string, args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { cwd: join(root, folder), encoding: 'utf8' })
    return { status, out: stdout.trimEnd().split('\n'), err: stderr.trimEnd() }
  }
  const runIn = (folder: string, ...args: string[]) => execute(CLI, folder, args)
  const run = (...args: string[]) => runIn('game', ...args)
  write(files)
  return { root, write, runIn, run, core: (...args: string[]) => execute(CORE, 'game', args), read: (path: string) => readFileSync(join(root, path), 'utf8') }
}

function start(t: TestContext, files: Record<string, string> = {}) {
  const context = setup(t, { ...book, ...files })
  assert.equal(context.runIn('.', 'new', 'book', 'game').status, 0)
  return context
}

/** 資料夾裡所有檔案的內容，用來確認沒有改變。 */
function snapshot(folder: string): Record<string, string> {
  return Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name)).sort().map((path) => [relative(folder, path), readFileSync(path, 'utf8')]))
}

test('用核心的 macro-book 玩到 100%，匯出的書能通過檢查', (t) => {
  const { root, run, runIn, core, write } = setup(t)
  assert.deepEqual(runIn('.', 'new', MACRO_BOOK, 'game'), {
    status: 0, out: ['started in game', '0/3 goals proved', 'cd there and try "status" and "read"'], err: '',
  })
  assert.deepEqual(run('status').out, [
    'ch1/chapter.mmv3.md: 0/2',
    '  id() {} = imp ph ph',
    '  a1i() { ph } = imp ps ph',
    '  a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch)  // comes with its proof in ch1/inference.mmv3.md',
    'book.mmv3.md: 0/1',
    '  syl() { imp ph ps, imp ps ch } = imp ph ch',
    '  a1d() { imp ph ps } = imp ph (imp ch ps)  // comes with its proof in ch2/syl.mmv3',
    '0/3 goals proved',
  ])

  // 先證後面的目標，再用自己的輔助定理證前面的
  write({
    'game/syl.mmv3': `${sylAlone}\nderive a1d = deduction ax-1;`,
    'game/a2i.mmv3': run('show', 'a2i').out.join('\n'),
    'game/rest.mmv3.md': `# 筆記\n\n\`\`\`mmv3\n${a1i}\ntheorem my.k() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }\n\`\`\`\n\n> \`\`\`mmv3\n> theorem id() {} = imp ph ph: by {\n>   0: my.k[ps: imp ph ph, ..];\n>   1: a2i @0;\n>   2: my.k[ps: ph, ..];\n>   qed: ax-mp @2 @1;\n> }\n> \`\`\`\n`,
  })
  assert.deepEqual(run('submit', 'syl.mmv3', 'a2i.mmv3'), { status: 0, out: ['accepted: syl, a1d', 'accepted: a2i', '1/3 goals proved'], err: '' })
  assert.deepEqual(run('submit', 'rest.mmv3.md', 'syl.mmv3'), {
    status: 0, out: ['accepted: a1i, my.k, id', 'already accepted: syl, a1d', '3/3 goals proved, the map is complete!'], err: '',
  })
  assert.deepEqual(run('status').out, ['ch1/chapter.mmv3.md: 2/2', 'book.mmv3.md: 1/1', 'your own declarations: 1', '3/3 goals proved, the map is complete!'])

  assert.equal(run('export', 'out').status, 0)
  assert.deepEqual(core('out/book.settings.json'), { status: 0, out: ['out/book.settings.json: ok (6 theorems from 3 axioms)'], err: '' })
  assert.deepEqual(run('export', 'out'), { status: 2, out: [''], err: '"out" is not empty' })
  // 地圖是完整的副本
  assert.deepEqual(snapshot(join(root, 'game/map')), snapshot(MACRO_BOOK))
})

test('沒通過的宣告標出位置，其他的照常接受', (t) => {
  const { run, write, read } = start(t, {
    'game/draft.mmv3.md': `說明\n\n\`\`\`mmv3\n${a1i}\naxiom my.c() {} = ph;\n  ${syl}\n\`\`\`\n`,
    'game/empty.mmv3': '// 還沒寫',
  })
  assert.deepEqual(run('submit', 'draft.mmv3.md', 'empty.mmv3'), {
    status: 1,
    out: [
      'accepted: a1i',
      'draft.mmv3.md:5:7: GAME_AXIOM: only the map can declare axioms',
      'draft.mmv3.md:6:82: UNKNOWN_STATEMENT: "a2i" has not been proved yet',
      'empty.mmv3: nothing to submit',
      '1/2 goals proved',
    ],
    err: '',
  })
  assert.equal(read('game/accepted.mmv3').trim(), a1i)
  write({ 'game/draft.mmv3.md': `\`\`\`mmv3\n${a1i.replace('0: ax-1[..];', '1: ax-1[..];').replace('@0', '@1')}\n\`\`\`` })
  const again = run('submit', 'draft.mmv3.md')
  assert.equal(again.status, 1)
  assert.match(again.out[0]!, /^draft\.mmv3\.md:2:9: GAME_ACCEPTED: /)
})

test('read 和 show 不顯示還沒證明的目標的證明', (t) => {
  const { run, runIn, write } = start(t)
  assert.deepEqual(run('read').out, ['book.mmv3', 'base.mmv3', '1.mmv3.md'])
  const page = run('read', '1.mmv3.md').out
  assert.deepEqual([page[2], page[5], page.filter((line) => line.includes('ax-1'))], ['先證明 `@a1i`。', 'theorem a1i() { ph } = imp ps ph: by { … }', []])
  assert.ok(page.includes(syl))
  assert.deepEqual(run('read', 'nope.mmv3'), { status: 2, out: [''], err: 'there is no "nope.mmv3" in the map; use "read" to list its files' })
  // 不能讀到地圖以外的檔案
  assert.equal(run('read', '../game.json').status, 2)

  assert.deepEqual(run('show', 'a1i').out, ['// 1.mmv3.md', 'theorem a1i() { ph } = imp ps ph: by {', '  qed: ;', '}'])
  assert.deepEqual(run('show', 'syl').out, ['// 1.mmv3.md, comes with its proof', syl])
  assert.deepEqual(run('show', 'ax-1').out, ['axiom ax-1() {} = imp ph (imp ps ph);'])
  assert.deepEqual(run('show', 'nope'), { status: 2, out: [''], err: 'there is no "nope"' })
  assert.deepEqual(run('show').out.slice(-3), [
    'axiom ax-mp() { ph, imp ph ps } = ps', 'axiom ax-1() {} = imp ph (imp ps ph)', 'axiom ax-2() {} = imp (imp ph (imp ps ch)) (imp (imp ph ps) (imp ph ch))',
  ])

  // 證明之後就可以看，在存檔裡的任何資料夾都能執行
  write({ 'game/notes/a.mmv3': a1i })
  assert.equal(runIn('game/notes', 'submit', 'a.mmv3').status, 0)
  assert.deepEqual(run('show', 'a1i').out, [a1i])
  assert.equal(run('show').out.at(-1), 'theorem a1i() { ph } = imp ps ph')
  assert.ok(run('read', '1.mmv3.md').out.includes(a1i))
})

test('show 會寫出 derive 的敘述', (t) => {
  const { run, runIn, write } = setup(t)
  runIn('.', 'new', MACRO_BOOK, 'game')
  const expected = ['// a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch)', 'derive a2i = inference ax-2;']
  assert.deepEqual(run('show', 'a2i').out, ['// ch1/inference.mmv3.md, comes with its proof', ...expected])
  write({ 'game/a.mmv3': expected[1]! })
  assert.equal(run('submit', 'a.mmv3').status, 0)
  assert.deepEqual(run('show', 'a2i').out, expected)
})

test('移除和替換，會讓其他宣告不成立時要先確認', (t) => {
  const { root, run, write } = start(t, {
    'game/k.mmv3': 'theorem my.k() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }\ntheorem a1i() { ph } = imp ps ph: by { 0: my.k[..]; qed: ax-mp !0 @0; }',
  })
  assert.equal(run('submit', 'k.mmv3').status, 0)
  assert.deepEqual(run('remove', 'my.k'), { status: 1, out: ['"my.k" is used by a1i; remove them first'], err: '' })
  assert.deepEqual(run('remove', 'nope'), { status: 1, out: ['you have no "nope"'], err: '' })

  // 不影響其他宣告的，直接替換
  write({ 'game/new.mmv3': a1i })
  assert.deepEqual(run('replace', 'a1i', 'new.mmv3'), { status: 0, out: ['replaced: a1i', '1/2 goals proved'], err: '' })
  assert.equal(run('replace', 'a1i', 'k.mmv3').status, 0)
  assert.deepEqual(run('replace', 'my.k', 'new.mmv3'), { status: 1, out: ['there is no "my.k" in new.mmv3'], err: '' })
  assert.deepEqual(run('replace', 'my.z', 'new.mmv3'), { status: 1, out: ['you have no "my.z"'], err: '' })
  write({ 'game/new.mmv3': 'theorem my.k() {} = ph: by { qed: nope; }' })
  assert.deepEqual(run('replace', 'my.k', 'new.mmv3'), { status: 1, out: ['new.mmv3:1:35: UNKNOWN_STATEMENT: unknown statement "nope"'], err: '' })

  write({ 'game/new.mmv3': 'theorem my.k() { ph } = ph: by { 0: ax-1[ps: ph, ..]; 1: ax-mp !0 @0; qed: ax-mp !0 @1; }' })
  const before = snapshot(join(root, 'game'))
  assert.deepEqual(run('replace', 'my.k', 'new.mmv3'), {
    status: 0, out: ['these no longer hold, and wait until they do: a1i', 'nothing is changed yet; add --apply to do it'], err: '',
  })
  assert.deepEqual(snapshot(join(root, 'game')), before)
  assert.deepEqual(run('replace', 'my.k', 'new.mmv3', '--apply').out.slice(1), ['replaced: my.k', '0/2 goals proved'])
  assert.deepEqual(run('status').out.slice(-3), ['your own declarations: 1', 'waiting: a1i', '0/2 goals proved'])
  assert.deepEqual(run('show', 'a1i').out.slice(0, 3), [
    '// waiting until it holds again', 'theorem a1i() { ph } = imp ps ph: by { 0: my.k[..]; qed: ax-mp !0 @0; }', '// 1.mmv3.md',
  ])

  // 換回來之後自動恢復
  assert.equal(run('replace', 'my.k', 'k.mmv3').out.at(-1), '1/2 goals proved')
  assert.deepEqual(run('remove', 'a1i'), { status: 0, out: ['removed: a1i', '0/2 goals proved'], err: '' })
})

test('更新地圖，加上 --apply 才會改變存檔', (t) => {
  const { root, run, write, read } = start(t, { 'game/a.mmv3': `${a1i} ${a2i}` })
  assert.equal(run('submit', 'a.mmv3').status, 0)
  assert.deepEqual(run('update'), { status: 0, out: ['the map has not changed'], err: '' })
  const before = snapshot(join(root, 'game'))

  // 作者寫到一半，不影響正在玩的人
  write({ 'book/2.mmv3': 'theorem t() {} = ph: by { qed: ; }', 'book/book.mmv3': 'include "./base.mmv3", "./1.mmv3.md", "./2.mmv3";' })
  const broken = run('update')
  assert.equal(broken.status, 1)
  assert.match(broken.err, /^\S*book\/2\.mmv3:1:\d+: SYNTAX_ERROR: /)
  assert.equal(run('status').out.at(-1), '2/2 goals proved, the map is complete!')

  write({ 'book/2.mmv3': 'theorem id() {} = imp ph ph: by { 0: ax-1[ps: imp ph ph, ..]; 1: a2i @0; 2: ax-1[ps: ph, ..]; qed: ax-mp @2 @1; }' })
  const changes = ['new theorems: id', '2/2 goals proved, the map is complete! -> 2/3 goals proved']
  assert.deepEqual(run('update'), { status: 0, out: [...changes, 'nothing is changed yet; add --apply to do it'], err: '' })
  assert.deepEqual(snapshot(join(root, 'game')), before)
  assert.deepEqual(run('update', '--apply'), { status: 0, out: [...changes, 'updated; the previous game is in backup/'], err: '' })
  assert.deepEqual(run('status').out, [
    'book.mmv3: 2/3', '  syl() { imp ph ps, imp ps ch } = imp ph ch  // comes with its proof in 1.mmv3.md', '  id() {} = imp ph ph', '2/3 goals proved',
  ])
  assert.equal(run('update').out[0], 'the map has not changed')

  // 更新前的存檔可以直接玩
  const { 'a.mmv3': _, ...managed } = before
  assert.deepEqual(snapshot(join(root, 'game/backup')), managed)

  // 從別的地方更新，之後就用新的來源
  cpSync(join(root, 'book'), join(root, 'moved'), { recursive: true })
  rmSync(join(root, 'book'), { recursive: true })
  assert.deepEqual([run('update').status, run('update', '../moved').status, run('update').status], [2, 0, 0])
  assert.equal(JSON.parse(read('game/game.json')).source, join(root, 'moved/book.settings.json'))
})

test('存檔有問題時不讀取，也不會蓋掉它', (t) => {
  const { root, run, runIn, write } = start(t)
  write({ 'game/accepted.mmv3': `${a1i}\n${syl}\n`, 'game/a2i.mmv3': a2i })
  const before = snapshot(join(root, 'game'))
  const { status, err } = run('submit', 'a2i.mmv3')
  assert.equal(status, 1)
  assert.match(err, /accepted\.mmv3:2:\d+: UNKNOWN_STATEMENT: .*\nthe game cannot be loaded until these are fixed$/)
  assert.deepEqual(snapshot(join(root, 'game')), before)

  for (const [text, message] of [
    ['{', /is not valid$/], ['null', /is not valid$/], ['{ "version": 1 }', /is not valid$/], ['{ "version": 2 }', /was made by a newer version of mmv3-game$/],
  ] as const) {
    write({ 'game/game.json': text })
    const { status, err } = run('status')
    assert.equal(status, 2)
    assert.match(err, message)
  }
  assert.deepEqual(runIn('.', 'new', 'book', 'game'), { status: 2, out: [''], err: `"${join('game', 'game.json')}" already exists` })
})

test('用法錯誤和讀不到檔案', (t) => {
  const { root, run, runIn } = start(t, { 'game/a.txt': '' })
  assert.match(run('--help').out[0]!, /^usage: mmv3-game/)
  assert.equal(run('--help').status, 0)
  for (const args of [[], ['nope'], ['toString'], ['status', 'x'], ['submit'], ['new', 'x'], ['status', '--apply']]) {
    const { status, err } = run(...args)
    assert.equal(status, 2, args.join(' '))
    assert.match(err, /^usage: mmv3-game/)
  }
  assert.match(run('status', '--bad').err, /^Unknown option '--bad'/)
  assert.deepEqual(run('submit', 'a.txt'), { status: 2, out: [''], err: '"a.txt" must be a .mmv3 or .mmv3.md file' })
  assert.match(run('submit', 'missing.mmv3').err, /^ENOENT/)
  assert.deepEqual(runIn('.', 'new', 'nope', 'other'), { status: 2, out: [''], err: `cannot read "${join(root, 'nope')}"` })
  assert.match(runIn('.', 'status').err, /^there is no game here/)
})
