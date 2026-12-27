import { splitExtension } from 'mmv3-ui/path.ts'
import { UserError } from './errors.ts'
import { decode, fromZip, isUseful, type Files } from './import.ts'

// 讀取玩家選擇或拖進來的檔案

export interface Upload {
  /** 最外層的名稱，沒有資料夾時使用。 */
  name: string
  files: Files
}

// 通常有很多檔案，而且一定不是書的一部分
const SKIPPED = new Set(['.git', 'node_modules'])

/** 一個 ZIP，或一個資料夾裡的所有檔案。 */
export async function readUpload(chosen: Iterable<readonly [path: string, file: File]>): Promise<Upload> {
  const all = [...chosen]
  const [first] = all
  if (all.length === 1 && first && /\.zip$/i.test(first[0])) {
    const files = fromZip(new Uint8Array(await first[1].arrayBuffer()))
    return withFiles(first[0].replace(/^.*\/|\.zip$/gi, ''), files)
  }
  const useful = all.filter(([path]) => isUseful(path) && !path.split('/').some((name) => SKIPPED.has(name)))
  const files = await Promise.all(useful.map(async ([path, file]) => [path, decode(path, new Uint8Array(await file.arrayBuffer()))] as const))
  return withFiles(splitExtension(useful[0]?.[0].split('/')[0] ?? '')[0], new Map(files))
}

function withFiles(name: string, files: Files): Upload {
  if (files.size === 0) throw new UserError((text) => text.noBook)
  return { name, files }
}

/** 按鈕選擇的檔案。選擇資料夾時，路徑從它的名稱開始。 */
export function fromInput(files: FileList): [path: string, file: File][] {
  return [...files].map((file) => [file.webkitRelativePath || file.name, file])
}

/** 拖進來的檔案和資料夾。要在 drop 的當下呼叫，之後瀏覽器就不提供了。 */
export async function fromDrop({ items }: DataTransfer): Promise<[path: string, file: File][]> {
  const entries = [...items].map((item) => item.webkitGetAsEntry()).filter((entry) => entry !== null)
  return (await Promise.all(entries.map((entry) => readEntry(entry, '')))).flat()
}

async function readEntry(entry: FileSystemEntry, folder: string): Promise<[path: string, file: File][]> {
  const path = `${folder}${entry.name}`
  if (entry.isFile) return [[path, await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))]]
  if (SKIPPED.has(entry.name)) return []
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const entries: FileSystemEntry[] = []
  for (;;) {
    // 一次只會給一部分，沒有了才是空的
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (some.length === 0) break
    entries.push(...some)
  }
  return (await Promise.all(entries.map((entry) => readEntry(entry, `${path}/`)))).flat()
}
