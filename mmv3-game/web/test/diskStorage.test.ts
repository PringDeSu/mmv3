import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Desktop } from '../../desktop/api.ts'
import { Saves } from '../../desktop/saves.ts'
import { diskStorage } from '../src/diskStorage.ts'
import { addGame, readGame } from '../src/game.ts'
import { startGame } from '../src/import.ts'

const BOOK = new Map([
  ['book.mmv3', 'include "./base.mmv3", "./t.mmv3";'],
  ['base.mmv3', 'type wff #0000ff;\nvar wff ph() = "x";\nwff imp(wff, wff) = "$0 $1";\naxiom ax() { ph } = imp ph ph;\n'],
  ['t.mmv3', 'theorem t() { ph } = imp ph ph: by { qed: ax !0; }\n'],
])

test('和 CLI 使用同一份存檔', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'mmv3-disk-'))
  t.after(() => rmSync(root, { recursive: true }))
  const saves = new Saves(root, async () => {})
  // 沒有用到的不用提供
  const storage = diskStorage(new Proxy({}, { get: (_, name) => (saves[name as keyof Saves] as () => unknown).bind(saves) }) as Desktop)
  const id = await addGame(storage, '遊戲 1', startGame({ name: 'book', path: '', entry: 'book.mmv3', files: BOOK }))
  const store = (await readGame(storage, id, true))!
  store.edit('t.mmv3', BOOK.get('t.mmv3')!)
  store.open('t.mmv3')
  await store.close()
  assert.deepEqual((await storage.list()).map(({ name, proved, total, open }) => [name, proved, total, open]), [['遊戲 1', 0, 1, 't.mmv3']])

  const cli = (...args: string[]) => execFileSync(process.execPath, [join(import.meta.dirname, '../../src/cli.ts'), ...args], { cwd: join(root, id), encoding: 'utf8' })
  cli('submit', 'work/t.mmv3')
  assert.match(cli('status'), /1\/1/)
  assert.deepEqual((await storage.list()).map(({ proved, total, open }) => [proved, total, open]), [[1, 1, 't.mmv3']])
  assert.deepEqual((await readGame(storage, id, true))!.get().session.accepted.map(({ name }) => name), ['t'])
  // 重新計算之後記住
  assert.match(readFileSync(join(root, id, '.info.json'), 'utf8'), /"proved":1,"total":1,"open":"t\.mmv3"/)

  // 改壞的仍然列出來
  writeFileSync(join(root, id, 'accepted.mmv3'), 'theorem')
  assert.deepEqual((await storage.list()).map(({ name, proved, total }) => [name, proved, total]), [['遊戲 1', 0, 0]])
})
