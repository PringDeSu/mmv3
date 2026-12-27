import assert from 'node:assert/strict'
import { test } from 'node:test'
import { submit } from '../../src/index.ts'
import { addGame, GameStore, readGame, toPages } from '../src/game.ts'
import { startGame, type Files } from '../src/import.ts'
import type { SaveInfo, Storage } from '../src/storage.ts'

const BOOK = {
  'book.mmv3': 'include "./base.mmv3", "./t.mmv3";',
  'base.mmv3': 'type wff #0000ff;\nvar wff ph() = "x";\nwff imp(wff, wff) = "$0 $1";\naxiom ax() { ph } = imp ph ph;\n',
  't.mmv3': 'theorem t() { ph } = imp ph ph: by { qed: ax !0; }\n',
}
const NEW = startGame({ name: 'x', path: '', entry: 'book.mmv3', files: new Map(Object.entries(BOOK)) })
const DRAFT = 'theorem t() { ph } = imp ph ph: by {\n  qed: ax !0;\n}\n'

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
  async create(info: SaveInfo, files: Files) {
    this.saves.set(info.id, { info, files })
  }
  async write(id: string, files: Files, info: Partial<SaveInfo>) {
    this.writes++
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (this.isBroken) throw new Error('壞了')
    const before = this.saves.get(id)!
    this.saves.set(id, { info: { ...before.info, ...info }, files: new Map([...before.files, ...files]) })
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
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session)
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
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session)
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
  store.apply(submit(store.get().session, 't.mmv3', DRAFT).session)
  await store.settled()
  assert.equal(storage.writes, 0)
  assert.equal(store.get().work.size, 0)
  assert.equal(store.get().session.accepted.length, 0)
})

test('沒有這份存檔', async () => {
  assert.equal(await readGame(new MemoryStorage(), 'x', true), undefined)
})

test('每個檔案打開後的內容，沒有定理的只能閱讀', () => {
  const pages = toPages(NEW.save.session)
  assert.deepEqual([...pages].map(([path, { readOnly }]) => [path, readOnly]), [['book.mmv3', true], ['base.mmv3', true], ['t.mmv3', false]])
  assert.doesNotMatch(pages.get('t.mmv3')!.content, /ax !0/)
})
