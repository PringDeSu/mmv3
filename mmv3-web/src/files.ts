import { bookEntry, isBookSettings, normalizePath } from 'mmv3'
import { isSource, relativePath } from 'mmv3-view'
import { en, type Text } from './i18n.ts'

/** 路徑（正規化後，例如 ch1/a1i.mmv3.md）→ 內容。資料夾只是路徑的一部分，所以沒有空資料夾。 */
export type Files = ReadonlyMap<string, string>

/** 使用者可以自己修正的問題，用 describe 取得目前語言的說明。 */
export class FileError extends Error {
  readonly describe: (text: Text) => string
  constructor(describe: (text: Text) => string) {
    super(describe(en))
    this.describe = describe
  }
}

/** 名稱的順序，例如 ch10 排在 ch2 後面。 */
export const compareNames = new Intl.Collator('en', { numeric: true }).compare

export function toFolderPath(input: string): string {
  const path = normalizePath(input.trim())
  if (path === '' || /^(\/|\.\.(\/|$))/.test(path)) throw new FileError((text) => text.invalidPath(input))
  // include 和 import 的路徑寫在 "…" 裡，沒有跳脫字元
  if (path.includes('"')) throw new FileError((text) => text.quoteInPath)
  return path
}

/** 專案可以有的檔案，其他的會補上副檔名，匯入時則會略過。 */
export function isProjectFile(path: string): boolean {
  return isSource(path) || isBookSettings(path)
}

/** 沒有寫 .mmv3 或 .mmv3.md 時，補上 extension。設定檔不用。 */
export function toFilePath(input: string, extension = '.mmv3.md'): string {
  if (/(^|\/)\s*$/.test(input)) throw new FileError((text) => text.noFileName)
  const path = toFolderPath(input)
  return isProjectFile(path) ? path : path + extension
}

/** 檔案 from 改名時輸入的新路徑。沒有寫副檔名時維持原本的格式。.mmv3 變成 Markdown 的話，內容就不會檢查了。 */
export function toNewPath(from: string, input: string): string {
  const path = toFilePath(input, splitExtension(from)[1])
  // 改名後就不是設定檔了，只能移動到其他資料夾
  if (isBookSettings(from) && !isBookSettings(path)) throw new FileError((text) => text.settingsName)
  return path
}

/** 分成名稱和副檔名（.mmv3 或 .mmv3.md）。 */
export function splitExtension(path: string): [name: string, extension: string] {
  const [extension] = /\.mmv3(\.md)?$/.exec(path) ?? ['']
  return [path.slice(0, path.length - extension.length), extension]
}

export function isMarkdown(path: string): boolean {
  return splitExtension(path)[1] === '.mmv3.md'
}

/** target 是檔案時只有它自己，是資料夾時包含裡面的所有檔案。 */
export function isInside(path: string, target: string): boolean {
  return path === target || path.startsWith(`${target}/`)
}

/** 把 from 移到 to 之後，path 的新路徑。 */
export function movePath(path: string, from: string, to: string): string {
  return isInside(path, from) ? to + path.slice(from.length) : path
}

export function createFile(files: Files, path: string): Files {
  if (files.has(path)) throw new FileError((text) => text.alreadyExists(path))
  return mergeFiles(files, new Map([[path, '']]))
}

/** 路徑相同時使用 added 的內容。 */
export function mergeFiles(files: Files, added: Files): Files {
  return checkNames(new Map([...files, ...added]))
}

/** 設定檔的 entry 會跟著更新，其他檔案的 include 和 import 不會。 */
export function moveFiles(files: Files, from: string, to: string): Files {
  const result = new Map<string, string>()
  for (const [path, content] of files) {
    const target = movePath(path, from, to)
    if (result.has(target)) throw new FileError((text) => text.alreadyExists(target))
    result.set(target, isBookSettings(path) ? moveEntry(path, content, from, to) : content)
  }
  return checkNames(result)
}

function moveEntry(path: string, content: string, from: string, to: string): string {
  const entry = bookEntry(path, content)
  if (entry === undefined) return content
  const [newPath, newEntry] = [movePath(path, from, to), movePath(entry, from, to)]
  // 一起移動時相對位置不變，不用修改，才會保留原本的排版
  return bookEntry(newPath, content) === newEntry ? content : withEntry(newPath, content, newEntry)
}

export function deleteFiles(files: Files, target: string): Files {
  return new Map([...files].filter(([path]) => !isInside(path, target)))
}

/** ⚑ 使用的設定檔，在專案的最外層。 */
export const SETTINGS = 'book.settings.json'

/** 目前的起點。有設定檔時以它為準，它有錯時是 undefined。saved 是以前存在瀏覽器裡的起點。 */
export function startOf(files: Files, saved: string | undefined): string | undefined {
  const settings = files.get(SETTINGS)
  return settings === undefined ? saved : bookEntry(SETTINGS, settings)
}

/** 把起點寫進設定檔，沒有設定檔時建立一份。設定檔不是合法的 JSON 時 throw FileError，不會覆蓋它。 */
export function setStart(files: Files, start: string): Files {
  return checkNames(new Map(files).set(SETTINGS, withEntry(SETTINGS, files.get(SETTINGS) ?? '{}', start)))
}

/** 只改變 entry，其他設定保留，但是排版可能改變。 */
function withEntry(path: string, content: string, entry: string): string {
  const relative = relativePath(path, entry)
  return `${JSON.stringify({ ...parseSettings(content), entry: relative.startsWith('../') ? relative : `./${relative}` }, null, 2)}\n`
}

function parseSettings(content: string): object {
  try {
    const json: unknown = JSON.parse(content)
    if (typeof json === 'object' && json !== null && !Array.isArray(json)) return json
  } catch {
    // 和不是 object 時相同
  }
  throw new FileError((text) => text.brokenSettings)
}

// 同一個名稱不能又是檔案又是資料夾，否則匯出的 ZIP 無法解開
function checkNames(files: Files): Files {
  for (const path of files.keys()) {
    for (let end = path.indexOf('/'); end !== -1; end = path.indexOf('/', end + 1)) {
      const folder = path.slice(0, end)
      if (files.has(folder)) throw new FileError((text) => text.fileAndFolder(folder))
    }
  }
  return files
}

export interface Folder {
  path: string                // 最外層是 ""
  name: string
  files: { path: string; name: string }[]
  folders: Folder[]
}

export function toTree(paths: Iterable<string>): Folder {
  const root: Folder = { path: '', name: '', files: [], folders: [] }
  const folders = new Map([['', root]])
  const folderAt = (path: string): Folder => {
    let folder = folders.get(path)
    if (!folder) {
      folder = { path, name: path.slice(path.lastIndexOf('/') + 1), files: [], folders: [] }
      folders.set(path, folder)
      folderAt(parentOf(path)).folders.push(folder)
    }
    return folder
  }
  for (const path of paths) folderAt(parentOf(path)).files.push({ path, name: path.slice(path.lastIndexOf('/') + 1) })

  for (const folder of folders.values()) {
    folder.files.sort((a, b) => compareNames(a.name, b.name))
    folder.folders.sort((a, b) => compareNames(a.name, b.name))
  }
  return root
}

function parentOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')))
}
