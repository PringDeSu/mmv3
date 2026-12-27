import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { ACCEPTED as FORMAT_ACCEPTED, GAME as FORMAT_GAME, OWN, PENDING as FORMAT_PENDING, WORK } from '../../src/index.ts'
import type { OutsideChange } from '../api.ts'
import { ACCEPTED, DRAFTS, GAME, PENDING, Saves, toFolderName } from '../saves.ts'

const FILES: [string, string][] = [[GAME, '{}'], [ACCEPTED, ''], ['map/book.mmv3', 'x'], ['work/ch1/a.mmv3.md', 'a']]
const INFO = { playedAt: 5, proved: 1, total: 2 }

function make(t: TestContext) {
  const root = join(mkdtempSync(join(tmpdir(), 'mmv3-desktop-')), 'games')
  t.after(() => rmSync(dirname(root), { recursive: true, force: true }))
  const trashed: string[] = []
  const saves = new Saves(root, async (path) => void trashed.push(path))
  t.after(() => saves.unwatch())
  return { root, saves, trashed, read: (path: string) => readFileSync(join(root, path), 'utf8') }
}

test('版本和 mmv3-game 相同', () => {
  const [desktop, game] = ['../package.json', '../../package.json'].map((path) => JSON.parse(readFileSync(join(import.meta.dirname, path), 'utf8')).version)
  assert.equal(desktop, game)
})

test('名稱和存檔的格式相同', () => {
  assert.deepEqual([GAME, ACCEPTED, PENDING, DRAFTS], [FORMAT_GAME, FORMAT_ACCEPTED, FORMAT_PENDING, [WORK, OWN]])
})

test('建立、讀取、列出、改名和刪除', async (t) => {
  const { root, saves, trashed } = make(t)
  assert.deepEqual(await saves.list(), [])
  assert.equal(await saves.create('我的 遊戲', FILES, INFO), '我的 遊戲')
  assert.equal(await saves.create('我的 遊戲', FILES, INFO), '我的 遊戲 2')
  const found = (await saves.read('我的 遊戲'))!
  assert.deepEqual([found.info, new Map(found.files)], [INFO, new Map(FILES)])
  assert.deepEqual((await saves.list())[0], { id: '我的 遊戲', ...INFO })

  await saves.rename('我的 遊戲', 'a/b')
  await saves.rename('我的 遊戲 2', 'a/b')
  assert.deepEqual(readdirSync(root).sort(), ['a_b', 'a_b 2'])
  await saves.rename('a_b', 'a_b')
  await saves.remove('a_b')
  assert.deepEqual(trashed, [join(root, 'a_b')])
  assert.equal(await saves.read('沒有'), undefined)
})

test('不是存檔的資料夾不列出，在別的地方玩過的沒有完成度', async (t) => {
  const { root, saves } = make(t)
  await saves.create('a', FILES, INFO)
  mkdirSync(join(root, 'b'))
  mkdirSync(join(root, '.git'))
  writeFileSync(join(root, 'c'), '')
  assert.deepEqual((await saves.list()).map(({ id }) => id), ['a'])

  utimesSync(join(root, 'a', ACCEPTED), 1, 1)
  assert.deepEqual(await saves.list(), [{ id: 'a', playedAt: 5 }])
  // 在這裡修改別的檔案之後，仍然要重新計算
  await saves.write('a', [['my/x.mmv3', '']], { open: 'x' })
  assert.deepEqual(await saves.list(), [{ id: 'a', playedAt: 5, open: 'x' }])
  await saves.write('a', [], { proved: 2, total: 2 })
  assert.deepEqual(await saves.list(), [{ id: 'a', playedAt: 5, proved: 2, total: 2, open: 'x' }])

  // CLI 建立的沒有 .info.json，被改壞的也一樣
  writeFileSync(join(root, 'a/.info.json'), '[')
  utimesSync(join(root, 'a', GAME), 2, 2)
  assert.deepEqual(await saves.list(), [{ id: 'a', playedAt: 2000 }])
})

test('寫入和刪除，空的資料夾也刪除', async (t) => {
  const { root, saves, read } = make(t)
  await saves.create('a', FILES, INFO)
  await saves.write('a', [['work/ch1/a.mmv3.md', undefined], ['my/x/b.mmv3', 'b'], ['my/沒有.mmv3', undefined]], { open: 'x' })
  assert.equal(read('a/my/x/b.mmv3'), 'b')
  assert.ok(!existsSync(join(root, 'a/work')) && !existsSync(join(root, 'a/.tmp')))
  assert.deepEqual((await saves.list())[0], { id: 'a', ...INFO, open: 'x' })
  await assert.rejects(saves.write('沒有', [['my/a.mmv3', '']], {}), /does not exist/)
  assert.ok(!existsSync(join(root, '沒有')))
})

test('不能離開存檔的資料夾，也只能是文字檔', async (t) => {
  const { root, saves } = make(t)
  await saves.create('a', FILES, INFO)
  for (const id of ['', '..', '.', '.git', 'a/map', '../games/a', 'a\\b']) await assert.rejects(async () => saves.read(id), /invalid name/, id)
  for (const path of ['../b.mmv3', '/b.mmv3', 'my/../../b.mmv3', 'my//b.mmv3', 'my\\b.mmv3', 'C:b.mmv3', '.info.json', 'my/.b.mmv3', 'my/b.sh', 'my/b.desktop', '']) {
    await assert.rejects(saves.write('a', [['my/ok.mmv3', ''], [path, 'x']], {}), /invalid path/, path)
    assert.throws(() => saves.locate('a', path), /invalid path/, path)
  }
  assert.ok(!existsSync(join(root, 'a/my')))        // 全部檢查完才開始寫

  // 別人給的存檔可能有指到外面的 symlink
  const outside = join(dirname(root), 'outside')
  mkdirSync(outside)
  writeFileSync(join(outside, 'secret.mmv3'), 'x')
  symlinkSync(outside, join(root, 'a/my'))
  symlinkSync(join(outside, 'secret.mmv3'), join(root, 'a/work/link.mmv3'))
  assert.deepEqual((await saves.read('a'))!.files.map(([path]) => path).sort(), FILES.map(([path]) => path).sort())
  await assert.rejects(saves.write('a', [['my/new.mmv3', '']], {}), /not a folder/)
  await assert.rejects(saves.write('a', [['my/secret.mmv3', undefined]], {}), /not a folder/)
  // 取代的是 symlink，不是它指到的檔案
  await saves.write('a', [['work/link.mmv3', 'y']], {})
  assert.deepEqual([readdirSync(outside), readFileSync(join(outside, 'secret.mmv3'), 'utf8')], [['secret.mmv3'], 'x'])
})

test('寫不進去時不改變任何檔案', async (t) => {
  const { root, saves, read } = make(t)
  await saves.create('a', FILES, INFO)
  writeFileSync(join(root, 'a/my'), '')             // 不能建立資料夾
  const tooLong = `work/${'x'.repeat(300)}.mmv3`
  await assert.rejects(saves.write('a', [['work/ch1/a.mmv3.md', 'new'], [tooLong, '']], {}))
  assert.equal(read('a/work/ch1/a.mmv3.md'), 'a')
  assert.ok(!existsSync(join(root, 'a/.tmp')))
  await assert.rejects(saves.create('b', [[GAME, '{}'], [tooLong, '']], INFO))
  assert.ok(!existsSync(join(root, 'b')))
})

test('每個系統都能使用的名稱', () => {
  const cases = { 'a/b:c?': 'a_b_c_', ' ..a. ': 'a', '': 'game', '...': 'game', CON: 'game CON', 'nul.txt': 'game nul.txt', console: 'console', 'a\nb': 'a_b' }
  for (const [name, expected] of Object.entries(cases)) assert.equal(toFolderName(name), expected)
  assert.equal([...toFolderName('𝜑'.repeat(99))].length, 60)
})

test('只通知其他程式改變的', async (t) => {
  const { root, saves } = make(t)
  await saves.create('a', FILES, INFO)
  const at = (path: string) => join(root, 'a', path)
  const seen: OutsideChange[] = []
  await saves.watch('a', (change) => seen.push(change))
  /** 等到通知為止。 */
  const next = async () => {
    for (let i = 0; seen.length === 0; i++) {
      assert.ok(i < 100, '沒有通知')
      await sleep(20)
    }
    return seen.splice(0)
  }

  await saves.write('a', [['my/b.mmv3', '1'], ['work/ch1/a.mmv3.md', undefined], [ACCEPTED, 'x']], {})
  await sleep(300)
  assert.deepEqual(seen, [])

  // 直接寫，和先寫到別的檔案再改名的編輯器。\r\n 變成 \n
  writeFileSync(at('my/b.mmv3'), '2\r\n')
  assert.deepEqual(await next(), [{ drafts: [['my/b.mmv3', '2\n']], isRecordChanged: false }])
  writeFileSync(at('my/b~'), '3')
  renameSync(at('my/b~'), at('my/b.mmv3'))
  assert.deepEqual(await next(), [{ drafts: [['my/b.mmv3', '3']], isRecordChanged: false }])
  // 後來才有的資料夾
  mkdirSync(at('work/ch2'), { recursive: true })
  writeFileSync(at('work/ch2/c.mmv3'), '4')
  assert.deepEqual(await next(), [{ drafts: [['work/ch2/c.mmv3', '4']], isRecordChanged: false }])
  rmSync(at('my/b.mmv3'))
  assert.deepEqual(await next(), [{ drafts: [['my/b.mmv3', undefined]], isRecordChanged: false }])
  // 內容相同也算，因為 CLI 更新地圖時一定會重寫它
  writeFileSync(at(ACCEPTED), 'x')
  assert.deepEqual(await next(), [{ drafts: [], isRecordChanged: true }])

  // 自己寫的同時，別的檔案也改變了
  writeFileSync(at('work/ch2/c.mmv3'), '5')
  await saves.write('a', [['my/d.mmv3', '6']], {})
  await saves.rescan()
  assert.deepEqual(await next(), [{ drafts: [['work/ch2/c.mmv3', '5']], isRecordChanged: false }])

  saves.unwatch('b')
  saves.unwatch('a')
  writeFileSync(at('my/d.mmv3'), '7')
  await saves.rescan()
  await sleep(200)
  assert.deepEqual(seen, [])
})
