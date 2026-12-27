import assert from 'node:assert/strict'
import { test } from 'node:test'
import { submit } from '../../src/index.ts'
import { addGame, GameStore, readGame, toPages } from '../src/game.ts'
import { openFiles, startGame, type Changes, type Files } from '../src/import.ts'
import type { SaveInfo, Storage } from '../src/storage.ts'
import { withChanges } from './changes.ts'

const BOOK = {
  'book.mmv3': 'include "./base.mmv3", "./t.mmv3";',
  'base.mmv3': 'type wff #0000ff;\nvar wff ph() = "x";\nwff imp(wff, wff) = "$0 $1";\naxiom ax() { ph } = imp ph ph;\n',
  't.mmv3': 'theorem t() { ph } = imp ph ph: by { qed: ax !0; }\n',
}
const NEW = startGame({ name: 'x', path: '', entry: 'book.mmv3', files: new Map(Object.entries(BOOK)) })
const DRAFT = 'theorem t() { ph } = imp ph ph: by {\n  qed: ax !0;\n}\n'

const STEP = { kind: 'submit', names: ['t'] } as const

/** 存在記憶體裡。可以讓寫入等待或失敗。 */
class MemoryStorage implements Storage {
  readonly saves = new Map<string, { info: SaveInfo; files: Files }>()
  writes = 0
  isBroken = false

  async list() {
    return [...this.saves.values()].map(({ info }) => info)
  }
  async read(id: string) {
    return this.saves.get(id)
  }
  async create(info: Omit<SaveInfo, 'id'>, files: Files) {
    const id = String(this.saves.size)
    this.saves.set(id, { info: { id, ...info }, files })
    return id
  }
  async write(id: string, changes: Changes, info: Partial<SaveInfo>) {
    this.writes++
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (this.isBroken) throw new Error('壞了')
    const before = this.saves.get(id)!
    this.saves.set(id, { info: { ...before.info, ...info }, files: withChanges(before.files, changes) })
  }
  async rename(id: string, name: string) {
    this.saves.get(id)!.info.name = name
  }
  async remove(id: string) {
    this.saves.delete(id)
  }
}

async function open(canEdit = true): Promise<{ storage: MemoryStorage; id: string; store: GameStore }> {
  const storage = new MemoryStorage()
  const id = await addGame(storage, 'x', NEW)
  return { storage, id, store: (await readGame(storage, id, canEdit))! }
}

test('名稱重複時加上編號', async () => {
  const storage = new MemoryStorage()
  for (let i = 0; i < 3; i++) await addGame(storage, 'x', NEW)
  assert.deepEqual((await storage.list()).map(({ name }) => name), ['x', 'x 2', 'x 3'])
  assert.equal(new Set(storage.saves.keys()).size, 3)
})

test('修改和提交之後立刻存檔，再打開時相同', async () => {
  const { storage, id, store } = await open()
  const seen: unknown[] = []
  store.subscribe(() => seen.push(store.get()))
  store.open('t.mmv3')
  store.edit('t.mmv3', DRAFT)
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session, STEP)
  assert.equal(seen.length, 3)
  await store.settled()

  const again = (await readGame(storage, id, true))!
  assert.equal(again.lastOpen, 't.mmv3')
  assert.deepEqual(again.get().work, new Map([['t.mmv3', DRAFT]]))
  assert.deepEqual(again.get().session.accepted, store.get().session.accepted)
  const [info] = await storage.list()
  assert.deepEqual([info!.proved, info!.total], [1, 1])
})

test('正在寫的時候累積修改，最後的內容一定存到', async () => {
  const { storage, id, store } = await open()
  for (let i = 0; i <= 100; i++) store.edit('t.mmv3', `// ${i}`)
  await store.settled()
  assert.equal(storage.writes, 2)
  assert.equal(storage.saves.get(id)!.files.get('work/t.mmv3'), '// 100')
})

test('存不進去時提醒，下次修改時全部再試一次', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { storage, id, store } = await open()
  storage.isBroken = true
  store.edit('t.mmv3', '// 1')
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session, STEP)
  await store.settled()
  assert.equal(store.get().saved, false)
  storage.isBroken = false
  store.edit('t.mmv3', '// 2')
  await store.settled()
  assert.equal(store.get().saved, true)
  const { files, info } = storage.saves.get(id)!
  assert.equal(files.get('work/t.mmv3'), '// 2')
  assert.match(files.get('accepted.mmv3')!, /theorem t/)
  assert.equal(info.proved, 1)
})

test('只能閱讀時不會改變', async () => {
  const { storage, store } = await open(false)
  store.edit('t.mmv3', DRAFT)
  store.open('t.mmv3')
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session, STEP)
  store.undo()
  await store.settled()
  assert.equal(storage.writes, 0)
  assert.equal(store.get().work.size, 0)
  assert.equal(store.get().session.accepted.length, 0)
})

test('復原只改變 environment，不改變檔案，也會存檔', async () => {
  const { storage, id, store } = await open()
  const [start] = [store.get().session]
  store.edit('t.mmv3', DRAFT)
  store.apply(submit(start, 't.mmv3', DRAFT).session, STEP)
  store.apply(submit(store.get().session, 'x.mmv3', 'theorem my.t() { ph } = imp ph ph: by { qed: t !0; }').session, { kind: 'submit', names: ['my.t'] })
  assert.deepEqual(store.get().past.map(({ names }) => names), [['t'], ['my.t']])
  assert.deepEqual(store.undo()!.names, ['my.t'])
  assert.deepEqual(store.get().session.accepted.map(({ name }) => name), ['t'])
  store.undo()
  assert.equal(store.undo(), undefined)
  assert.equal(store.get().session, start)
  await store.settled()
  const { files, info } = storage.saves.get(id)!
  assert.equal(files.get('accepted.mmv3'), '')
  assert.equal(files.get('work/t.mmv3'), DRAFT)
  assert.equal(info.proved, 0)
})

test('自己的檔案放在 my/，刪除地圖的檔案會變回還沒改過的樣子', async () => {
  const { storage, id, store } = await open()
  store.edit('/my/a.mmv3', '// a')
  store.edit('t.mmv3', DRAFT)
  await store.settled()
  assert.equal(storage.saves.get(id)!.files.get('my/a.mmv3'), '// a')
  assert.deepEqual([...(await readGame(storage, id, true))!.get().work.keys()].sort(), ['/my/a.mmv3', 't.mmv3'])

  store.changeFiles(new Map([['/my/a.mmv3', undefined], ['/my/b/c.mmv3', '// a'], ['t.mmv3', undefined]]))
  await store.settled()
  assert.deepEqual([...storage.saves.get(id)!.files.keys()].filter((path) => /^(my|work)\//.test(path)), ['my/b/c.mmv3'])
  assert.deepEqual(store.get().work, new Map([['/my/b/c.mmv3', '// a']]))
})

test('work/ 裡不屬於地圖的檔案也是自己的，留在原本的位置', async () => {
  const storage = new MemoryStorage()
  const files = new Map([...NEW.files, ['work/t.mmv3', DRAFT], ['work/tmp.mmv3.md', '1'], ['my/tmp.mmv3.md', '2'], ['work/base.mmv3', '3'], ['work/book.settings.json', '{}']])
  const id = await addGame(storage, 'x', openFiles(files))
  const store = (await readGame(storage, id, true))!
  assert.deepEqual(store.get().work, new Map([['t.mmv3', DRAFT], ['/work/tmp.mmv3.md', '1'], ['/work/base.mmv3', '3'], ['/my/tmp.mmv3.md', '2']]))
  store.edit('/work/tmp.mmv3.md', '4')
  await store.settled()
  assert.equal(storage.saves.get(id)!.files.get('work/tmp.mmv3.md'), '4')
})

test('其他程式改變的檔案，不用再寫，並告訴介面從哪裡開始不同', async () => {
  const { storage, store } = await open()
  store.edit('/my/a.mmv3', 'abc')
  store.edit('/my/b.mmv3', '')
  await store.settled()
  const { writes } = storage
  const seen: unknown[] = []
  store.onOutside((files) => seen.push(files))
  store.receive([['my/a.mmv3', 'abd'], ['my/b.mmv3', undefined], ['work/t.mmv3', DRAFT], ['work/new.mmv3', 'x'], ['work/x.json', '{}'], ['map/t.mmv3', 'x']])
  assert.deepEqual(store.get().work, new Map([['/my/a.mmv3', 'abd'], ['t.mmv3', DRAFT], ['/work/new.mmv3', 'x']]))
  // 地圖的檔案和還沒改過時比較
  const page = toPages(store.get().session).get('t.mmv3')!.content
  const position = [...DRAFT].findIndex((letter, i) => letter !== page[i])
  assert.ok(position > 0)
  assert.deepEqual(seen, [[{ path: '/my/a.mmv3', content: 'abd', position: 2 }, { path: 't.mmv3', content: DRAFT, position }, { path: '/work/new.mmv3', content: 'x', position: 0 }]])
  // 相同的不算改變
  store.receive([['my/a.mmv3', 'abd']])
  await store.settled()
  assert.equal(seen.length, 1)
  assert.equal(storage.writes, writes)
})

test('還沒寫的舊內容不會蓋掉其他程式寫的', async () => {
  const { storage, store } = await open()
  store.edit('/my/a.mmv3', '1')
  store.edit('/my/a.mmv3', '2')         // 等上一次寫完
  store.receive([['my/a.mmv3', '3']])
  await store.settled()
  assert.equal(store.get().work.get('/my/a.mmv3'), '3')
  assert.notEqual(storage.saves.get('0')!.files.get('my/a.mmv3'), '2')
})

test('關閉之後不再改變存檔', async () => {
  const { storage, id, store } = await open()
  store.edit('/my/a.mmv3', '1')
  await store.close()
  store.edit('/my/a.mmv3', '2')
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session, STEP)
  await store.settled()
  const { files } = storage.saves.get(id)!
  assert.deepEqual([files.get('my/a.mmv3'), files.get('accepted.mmv3')], ['1', ''])
})

test('沒有這份存檔', async () => {
  assert.equal(await readGame(new MemoryStorage(), 'x', true), undefined)
})

test('每個檔案打開後的內容，沒有定理的只能閱讀', () => {
  const pages = toPages(NEW.save.session)
  assert.deepEqual([...pages].map(([path, { readOnly }]) => [path, readOnly]), [['book.mmv3', true], ['base.mmv3', true], ['t.mmv3', false]])
  assert.doesNotMatch(pages.get('t.mmv3')!.content, /ax !0/)
})
