import { strToU8, unzipSync, zipSync } from 'fflate'
import { isBookSettings, normalizePath, type Diagnostic } from 'mmv3'
import { splitExtension } from 'mmv3-ui/path.ts'
import { Books, isSource, lineLocator } from 'mmv3-view'
import { GAME, loadMap, mapFiles, newSession, OWN, putInside, readSave, recordFiles, takeFrom, WORK, type Save } from '../../src/index.ts'
import { en, type Text } from './i18n.ts'

// 匯入的檔案是地圖還是存檔，以及怎麼變成一份存檔。規則見 docs/plan.md 的「封面」

/** 路徑（正規化後，例如 ch1/a1i.mmv3.md）→ 內容。 */
export type Files = ReadonlyMap<string, string>

const SHOWN = 20              // 最多列出幾個錯誤，很多錯誤通常來自同一個原因

/** 使用者可以自己修正的問題，用 describe 取得目前語言的說明。errors 只有英文，因為來自核心。 */
export class ImportError extends Error {
  readonly describe: (text: Text) => string
  readonly errors: string[]
  readonly hidden: number

  constructor(describe: (text: Text) => string, diagnostics: readonly Diagnostic[] = [], files: Files = new Map()) {
    super(describe(en))
    this.describe = describe
    this.errors = diagnostics.slice(0, SHOWN).map(({ file, message, range }) => (
      `${file}:${lineLocator(files.get(file) ?? '')(range.from).line + 1}: ${message}`
    ))
    this.hidden = diagnostics.length - this.errors.length
  }
}

/** 存檔和書裡會用到的檔案，其他的不讀取。 */
export function isUseful(path: string): boolean {
  return isSource(path) || isBookSettings(path) || baseName(path) === GAME
}

export function fromZip(data: Uint8Array): Files {
  let entries: Record<string, Uint8Array>
  try {
    // macOS 會在 __MACOSX/ 放同名但不是文字的檔案
    entries = unzipSync(data, { filter: ({ name }) => isUseful(name) && !name.startsWith('__MACOSX/') })
  } catch {
    throw new ImportError((text) => text.unreadableZip)
  }
  return new Map(Object.entries(entries)
    .map(([name, bytes]) => [normalizePath(name.replaceAll('\\', '/')), bytes] as const)
    // ZIP 可能來自別人，不能指到資料夾外面
    .filter(([path]) => !/^(\/|\.\.\/)/.test(path))
    .map(([path, bytes]) => [path, decode(path, bytes)]))
}

/** 全部放在一個資料夾裡，解開時才不會散落各處。 */
export function toZip(folder: string, files: Files): Uint8Array<ArrayBuffer> {
  return zipSync(Object.fromEntries([...putInside(folder, files)].map(([path, content]) => [path, strToU8(content)])))
}

export function decode(name: string, bytes: Uint8Array): string {
  try {
    // CodeMirror 的換行一律是 \n。這裡不統一的話，錯誤的位置會對不上
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n')
  } catch {
    throw new ImportError((text) => text.notText(name))
  }
}

/** 一本可以當作地圖的書。files 的路徑相對於書的資料夾。 */
export interface Book {
  name: string
  /** 在匯入的檔案裡的位置，有很多本時用來分辨。 */
  path: string
  entry: string
  files: Files
}

export type Found = { kind: 'save'; name: string; files: Files } | { kind: 'books'; books: Book[] }

/** name 是 ZIP 的名稱，檔案沒有放在資料夾裡時使用。 */
export function findGames(files: Files, name: string): Found {
  const root = commonFolder([...files.keys()])
  const all = inside(files, root)
  const rootName = baseName(root) || name
  if (all.has(GAME)) return { kind: 'save', name: rootName, files: all }

  const books = new Books()
  books.update(files.keys(), (path) => files.get(path))
  const settings = [...files.keys()].filter(isBookSettings)
  if (settings.length !== 0) {
    return {
      kind: 'books',
      books: settings.map((path) => {
        const folder = folderOf(path)
        return { name: baseName(folder) || name, path, entry: baseName(path), files: inside(files, folder) }
      }).sort(byPath),
    }
  }
  // 沒有設定檔時從最外層的章節檔開始。都沒有章節檔時，每個檔案都可以是一本書
  const outermost = [...all.keys()].filter((path) => !books.isIncluded(join(root, path)))
  const chapters = outermost.filter((path) => [...files.keys()].some((file) => file !== join(root, path) && books.entryOf(file) === join(root, path)))
  const entries = chapters.length !== 0 ? chapters : outermost
  return {
    kind: 'books',
    books: entries.map((entry) => (
      { name: entries.length === 1 ? rootName : splitExtension(baseName(entry))[0], path: join(root, entry), entry, files: all }
    )).sort(byPath),
  }
}

/** 開始一局新遊戲，不能當作地圖時 throw ImportError。 */
export function startGame({ name, entry, files }: Book): { save: Save; files: Files } {
  const result = loadMap(entry, (path) => files.get(path))
  if (!result.ok) throw new ImportError((text) => text.brokenMap, result.diagnostics, files)
  const save = { source: name, session: newSession(result.map) }
  return { save, files: new Map([...recordFiles(save), ...mapFiles(result.map)]) }
}

/** 檢查一份存檔，不能使用時 throw ImportError。files 只留下存檔會用到的。 */
export function openFiles(files: Files): { save: Save; files: Files } {
  const result = readSave((path) => files.get(path))
  if (!result.ok) {
    switch (result.reason) {
      case 'missing': throw new ImportError((text) => text.missingInSave(result.file))
      case 'invalid': throw new ImportError((text) => text.invalidSave(result.file))
      case 'newer': throw new ImportError((text) => text.newerSave)
      case 'map': throw new ImportError((text) => text.brokenMap, result.diagnostics, files)
      case 'record': throw new ImportError((text) => text.brokenRecord, result.diagnostics, files)
    }
  }
  const { save } = result
  const kept = [WORK, OWN].flatMap((folder) => [...putInside(folder, takeFrom(folder, files))])
  return { save, files: new Map([...recordFiles(save), ...mapFiles(save.session.map), ...kept]) }
}

/** 包含所有檔案的最深的資料夾，最外層是 ""。 */
function commonFolder(paths: readonly string[]): string {
  const [first = [], ...rest] = paths.map((path) => path.split('/').slice(0, -1))
  const end = first.findIndex((name, i) => rest.some((folders) => folders[i] !== name))
  return (end === -1 ? first : first.slice(0, end)).join('/')
}

function inside(files: Files, folder: string): Files {
  return folder === '' ? files : takeFrom(folder, files)
}

function join(folder: string, path: string): string {
  return folder === '' ? path : `${folder}/${path}`
}

function folderOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')))
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

function byPath(a: Book, b: Book): number {
  return a.path < b.path ? -1 : 1
}
