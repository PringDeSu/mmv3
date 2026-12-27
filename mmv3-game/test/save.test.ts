import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { mapFiles, newSession, OWN, pullPage, putInside, readSave, recordFiles, submit, takeFrom, WORK, type Save } from '../src/index.ts'
import { a1i, a2i, base, makeMap, play, syl } from './maps.ts'

const map = makeMap([base, a1i, a2i, syl])
const filesOf = (save: Save) => new Map([...mapFiles(save.session.map), ...recordFiles(save)])
const read = (files: ReadonlyMap<string, string>) => readSave((path) => files.get(path))
/** 內容相同的存檔，寫出來的檔案也相同。 */
const same = (a: Save, b: Save) => assert.deepEqual([...filesOf(a)], [...filesOf(b)])

/** 有一個宣告在 pending 的存檔。 */
function makeSave(): Save {
  const user = 'theorem my.t() {} = imp (my.f ph) (imp ps (my.f ph)): by { qed: ax-1[ph: my.f ph, ..]; }'
  const { session } = submit(play(map, 'wff my.f(wff) = "f $0";', user, a1i), 'a.mmv3', 'wff my.f(wff, wff) = "$0 $1";')
  assert.deepEqual([session.accepted.length, session.pending.length], [2, 1])
  return { source: 'book', session }
}

test('存檔變成檔案，再讀回來', () => {
  const save = makeSave()
  const files = filesOf(save)
  assert.deepEqual([...files.keys()].filter((path) => !path.startsWith('map/')), ['game.json', 'pending.mmv3', 'accepted.mmv3'])
  const result = read(files)
  assert.ok(result.ok)
  same(result.save, save)
  assert.deepEqual(result.save.session.accepted, save.session.accepted)
  // 玩家的檔案不是紀錄的一部分，有沒有都一樣
  const more = new Map([...files, ...putInside(WORK, [['1.mmv3', a1i]]), ...putInside(OWN, [['a/b.mmv3', '//']])])
  assert.ok(read(more).ok)
  assert.deepEqual([[...takeFrom(WORK, more)], [...takeFrom(OWN, more)]], [[['1.mmv3', a1i]], [['a/b.mmv3', '//']]])
  assert.deepEqual([...takeFrom('map', files)], [...map.files])
})

test('不能讀取的原因', () => {
  const files = filesOf(makeSave())
  const reasonOf = (changes: Record<string, string | undefined>) => {
    const changed = new Map([...files, ...Object.entries(changes)].flatMap(([path, text]) => (text === undefined ? [] : [[path, text] as const])))
    for (const [path, text] of Object.entries(changes)) if (text === undefined) changed.delete(path)
    const result = read(changed)
    assert.ok(!result.ok)
    return 'file' in result ? [result.reason, result.file] : [result.reason, ...new Set(result.diagnostics.map(({ file }) => file))]
  }
  const game = (changes: object) => ({ 'game.json': JSON.stringify({ version: 1, source: 'book', path: 'book.settings.json', ...changes }) })
  assert.deepEqual(reasonOf({ 'game.json': undefined }), ['missing', 'game.json'])
  assert.deepEqual(reasonOf({ 'map/book.settings.json': undefined }), ['missing', 'map/book.settings.json'])
  for (const text of ['{', 'null', '[]', '1']) assert.deepEqual(reasonOf({ 'game.json': text }), ['invalid', 'game.json'])
  assert.deepEqual(reasonOf(game({ version: 2 })), ['newer', 'game.json'])
  // 不能讀到地圖外面的檔案
  for (const path of [undefined, '../accepted.mmv3', 'a/../../accepted.mmv3', '/etc/passwd']) assert.deepEqual(reasonOf(game({ path })), ['invalid', 'game.json'])
  assert.deepEqual(reasonOf({ 'map/3.mmv3': 'theorem' }), ['map', 'map/3.mmv3'])
  assert.deepEqual(reasonOf({ 'accepted.mmv3': 'axiom my.a() {} = ph;' }), ['record', 'accepted.mmv3'])
  assert.deepEqual(reasonOf({ 'pending.mmv3': 'theorem' }), ['record', 'pending.mmv3'])
  // 沒有紀錄就是還沒開始
  const empty = read(new Map([...files].filter(([path]) => path !== 'accepted.mmv3' && path !== 'pending.mmv3')))
  assert.ok(empty.ok && empty.save.session.accepted.length === 0)
})

test('和 CLI 使用相同的格式', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'mmv3-game-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (files: ReadonlyMap<string, string>) => {
    for (const [path, text] of files) {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      writeFileSync(join(root, path), text)
    }
  }
  const run = (folder: string, ...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.ts', import.meta.url)), ...args], { cwd: join(root, folder), encoding: 'utf8' })
    assert.equal(status, 0, stderr)
    return stdout
  }
  const readAll = (folder: string) => new Map(readdirSync(join(root, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name)).map((path) => [relative(join(root, folder), path), readFileSync(path, 'utf8')]))

  // CLI 建立的，網頁可以讀取
  write(putInside('book', map.files))
  run('.', 'new', 'book', 'cli')
  run('cli', 'pull', 'a1i')
  write(new Map([[`cli/${WORK}/1.mmv3`, a1i]]))
  run('cli', 'submit', `${WORK}/1.mmv3`)
  const files = readAll('cli')
  const result = read(files)
  assert.ok(result.ok)
  same(result.save, { source: join(root, 'book/book.settings.json'), session: play(map, a1i) })
  assert.deepEqual([...takeFrom(WORK, files)], [['1.mmv3', a1i]])

  // 反過來也可以
  const save = makeSave()
  write(putInside('web', new Map([...filesOf(save), ...putInside(WORK, [['2.mmv3', pullPage(newSession(map), '2.mmv3')!.replace('qed: ;', '0: ax-2[..]; qed: ax-mp !0 @0;')]])])))
  assert.match(run('web', 'submit', `${WORK}/2.mmv3`), /^accepted: a2i\n2\/3 goals proved/)
  assert.match(run('web', 'status'), /waiting: my\.t/)
})
