import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkBook } from 'mmv3'
import { createServer } from 'vite'
import type * as Store from '../src/store.ts'

// store.ts 使用 import.meta.glob，所以要由 Vite 載入
const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
after(() => vite.close())

class FakeStorage {
  getItem(key: string): string | null { return Object.hasOwn(this, key) ? (this as Record<string, unknown>)[key] as string : null }
  setItem(key: string, value: string): void { Object.assign(this, { [key]: value }) }
  removeItem(key: string): void { delete (this as Record<string, unknown>)[key] }
}

let storage: FakeStorage
beforeEach(() => {
  storage = new FakeStorage()
  Object.assign(globalThis, { window: { addEventListener() {} }, localStorage: storage })
})

/** 打開網頁，或重新整理。 */
async function open(): Promise<typeof Store> {
  vite.moduleGraph.invalidateAll()
  return await vite.ssrLoadModule('/src/store.ts') as typeof Store
}

const stored = () => Object.fromEntries(Object.entries(storage))
const exampleFolder = new URL('../src/example/', import.meta.url)

function readFolder(folder: URL): Record<string, string> {
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('//', '/'))
  const root = fileURLToPath(folder)
  return Object.fromEntries(paths.map((path) => [path.slice(root.length), readFileSync(path, 'utf8')]))
}

test('範例沒有錯誤', () => {
  const files = readFolder(exampleFolder)
  assert.deepEqual(checkBook('book.settings.json', (path) => files[path]).diagnostics, [])
})

test('第一次開啟時放入範例，之後不會再放一次', async () => {
  await open()
  const example = Object.entries(readFolder(exampleFolder)).map(([path, content]) => [`mmv3:file:${path}`, content])
  assert.deepEqual(stored(), Object.fromEntries([...example, ['mmv3:start', '']]))

  const { updateProject } = await open()
  updateProject(({ files }) => ({ files: new Map([...files].filter(([path]) => path !== 'src/04-next.mmv3.md')).set('entry.mmv3.md', '# 我的書\n') }))
  const edited = stored()
  await open()
  assert.deepEqual(stored(), edited)
  assert.equal(storage.getItem('mmv3:file:entry.mmv3.md'), '# 我的書\n')
  assert.equal(storage.getItem('mmv3:file:src/04-next.mmv3.md'), null)
})

test('以前的起點可以清除，而且不會因此放入範例', async () => {
  storage.setItem('mmv3:file:a.mmv3', '')
  storage.setItem('mmv3:start', 'a.mmv3')
  const { updateProject } = await open()
  assert.deepEqual(stored(), { 'mmv3:file:a.mmv3': '', 'mmv3:start': 'a.mmv3' })
  updateProject(() => ({ start: undefined }))
  await open()
  assert.deepEqual(stored(), { 'mmv3:file:a.mmv3': '', 'mmv3:start': '' })
})
