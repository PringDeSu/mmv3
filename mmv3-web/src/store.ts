import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Files } from './files.ts'

// 每個檔案各存一個 key，這樣兩個分頁編輯不同的檔案時不會互相覆蓋
const FILE = 'mmv3:file:'
// 以前的起點，現在寫在設定檔裡，見 files.ts 的 startOf。沒有時是 ""。
// 這個 key 一定要存在：沒有它代表第一次開啟，會放入範例，蓋掉同名的檔案
const START = 'mmv3:start'

export interface Project {
  files: Files
  start: string | undefined
  saved: boolean              // false 代表有修改存不進瀏覽器，例如空間不足
}

let project: Project = { files: new Map(), start: undefined, saved: true }
const unsaved = new Set<string>()
const listeners = new Set<() => void>()

const stored = load()
if (stored) project = stored
else {
  unsaved.add(START)          // 起點沒有改變，所以要另外要求寫入
  updateProject(() => ({ files: example() }))
}

// 其他分頁的修改
window.addEventListener('storage', ({ key, newValue }) => {
  if (key === START) publish({ ...project, start: newValue || undefined })
  if (!key?.startsWith(FILE)) return
  const files = new Map(project.files)
  if (newValue === null) files.delete(key.slice(FILE.length))
  else files.set(key.slice(FILE.length), newValue)
  publish({ ...project, files })
})

export function useProject(): Project {
  return useSyncExternalStore(subscribe, () => project)
}

/** 修改後立刻存進瀏覽器。change 收到的一定是最新的內容。 */
export function updateProject(change: (project: Project) => Partial<Pick<Project, 'files' | 'start'>>): void {
  const previous = project
  const next = { ...previous, ...change(previous) }

  const changed = new Set(unsaved)      // 之前沒存成功的也再試一次
  // 先刪除再寫入，空間快滿時才改得了檔名
  for (const path of previous.files.keys()) if (!next.files.has(path)) changed.add(FILE + path)
  for (const [path, content] of next.files) if (previous.files.get(path) !== content) changed.add(FILE + path)
  if (previous.start !== next.start) changed.add(START)
  for (const key of changed) {
    const value = key === START ? next.start ?? '' : next.files.get(key.slice(FILE.length))
    if (write(key, value)) unsaved.delete(key)
    else unsaved.add(key)
  }
  publish({ ...next, saved: unsaved.size === 0 })
}

/** 記住一個介面設定。 */
export function useSetting(name: string, initial: string) {
  const [value, setValue] = useState(() => read(`mmv3:${name}`) ?? initial)
  useEffect(() => void write(`mmv3:${name}`, value), [name, value])
  return [value, setValue] as const
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function publish(next: Project): void {
  project = next
  for (const listener of listeners) listener()
}

function load(): Project | undefined {
  const start = read(START)
  if (start === undefined) return undefined
  const files = new Map<string, string>()
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(FILE)) files.set(key.slice(FILE.length), localStorage.getItem(key)!)
  }
  return { files, start: start || undefined, saved: true }
}

function example(): Files {
  const sources = import.meta.glob<string>(['./example/**/*.mmv3', './example/**/*.mmv3.md', './example/**/book.settings.json'], { query: '?raw', import: 'default', eager: true })
  return new Map(Object.entries(sources).map(([path, content]) => [path.slice('./example/'.length), content]))
}

// 瀏覽器設定成不能存資料時，使用 localStorage 就會 throw

function read(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined
  } catch {
    return undefined
  }
}

function write(key: string, value: string | undefined): boolean {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
