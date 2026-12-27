import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Diagnostic, ReadFile } from 'mmv3'
import {
  ACCEPTED, BACKUP, GAME, loadMap, MAP, mapFiles, newSession, PENDING, putInside, readSave, recordFiles, WORK, type GameMap, type ReadSaveResult, type Save,
} from './index.ts'

// 讀寫存檔的資料夾，格式見 save.ts

const MANAGED = [GAME, MAP, ACCEPTED, PENDING]

/** source 是地圖的設定檔或章節檔的絕對路徑，更新時從這裡讀取。 */
export interface SaveFolder extends Save {
  folder: string
}

/** 不能繼續執行，code 是 exit code。 */
export class Failure extends Error {
  readonly code: 1 | 2

  constructor(message: string, code: 1 | 2) {
    super(message)
    this.code = code
  }
}

/** path 可以是資料夾，這時使用裡面的 book.settings.json。 */
export function readMap(path: string): { source: string; map: GameMap } {
  const inside = join(path, 'book.settings.json')
  const source = resolve(existsSync(inside) ? inside : path)
  const read = (file: string) => tryRead(join(dirname(source), file))
  if (read(basename(source)) === undefined) throw new Failure(`cannot read "${source}"`, 2)
  const result = loadMap(basename(source), read)
  if (!result.ok) throw new Failure(formatDiagnostics(result.diagnostics, (file) => read(file) ?? '', (file) => join(dirname(source), file)), 1)
  return { source, map: result.map }
}

export function createSave(folder: string, source: string, map: GameMap): SaveFolder {
  const existing = MANAGED.find((name) => existsSync(join(folder, name)))
  if (existing) throw new Failure(`"${join(folder, existing)}" already exists`, 2)
  mkdirSync(folder, { recursive: true })
  writeFolder(folder, mapFiles(map))
  const save = { folder, source, session: newSession(map) }
  writeSave(save)
  return save
}

/** 從 start 往上尋找存檔。 */
export function openSave(start: string): SaveFolder {
  let folder = resolve(start)
  while (!existsSync(join(folder, GAME))) {
    const parent = dirname(folder)
    if (parent === folder) throw new Failure('there is no game here; use "new" to start one, or go to the folder of a game', 2)
    folder = parent
  }
  const read = (file: string) => tryRead(join(folder, file))
  const result = readSave(read)
  if (!result.ok) throw toFailure(result, read, (file) => join(folder, file))
  return { folder, ...result.save }
}

function toFailure(result: ReadSaveResult & { ok: false }, read: ReadFile, display: (file: string) => string): Failure {
  switch (result.reason) {
    case 'missing': return new Failure(`cannot read "${display(result.file)}"`, 2)
    case 'invalid': return new Failure(`"${display(result.file)}" is not valid`, 2)
    case 'newer': return new Failure(`"${display(result.file)}" was made by a newer version of mmv3-game`, 2)
    case 'map': case 'record': {
      const text = formatDiagnostics(result.diagnostics, (file) => read(file) ?? '', display)
      return new Failure(result.reason === 'map' ? text : `${text}\nthe game cannot be loaded until these are fixed`, 1)
    }
  }
}

/** 不包含地圖，它只有更新時才會改變。 */
export function writeSave(save: SaveFolder): void {
  const at = (name: string) => join(save.folder, name)
  // 先全部寫到暫存檔再改名，中途失敗才不會留下寫到一半的檔案
  const files = recordFiles(save)
  for (const [name, text] of files) writeFileSync(at(`${name}.tmp`), text)
  for (const name of files.keys()) renameSync(at(`${name}.tmp`), at(name))
}

/** 地圖的一個檔案拉出來之後放在哪裡。 */
export function workPath({ folder }: SaveFolder, file: string): string {
  return join(folder, WORK, file)
}

/** 檔案已經存在時不會覆蓋，回傳 false。 */
export function writeNew(path: string, text: string): boolean {
  mkdirSync(dirname(path), { recursive: true })
  try {
    writeFileSync(path, text, { flag: 'wx' })
    return true
  } catch (error) {
    if (isSystemError(error) && error.code === 'EEXIST') return false
    throw error
  }
}

/** 換成新的地圖，以及沒有改過的 refreshed。更新前的存檔留在 backup 裡，只保留最近一次。 */
export function writeUpdate(save: SaveFolder, refreshed: ReadonlyMap<string, string>): void {
  const at = (...names: string[]) => join(save.folder, ...names)
  for (const name of [`${BACKUP}.tmp`, `${MAP}.tmp`]) rmSync(at(name), { recursive: true, force: true })
  mkdirSync(at(`${BACKUP}.tmp`))
  for (const name of MANAGED) if (existsSync(at(name))) cpSync(at(name), at(`${BACKUP}.tmp`, name), { recursive: true })
  writeFolder(at(`${MAP}.tmp`), save.session.map.files)
  rmSync(at(BACKUP), { recursive: true, force: true })
  renameSync(at(`${BACKUP}.tmp`), at(BACKUP))
  rmSync(at(MAP), { recursive: true })
  renameSync(at(`${MAP}.tmp`), at(MAP))
  writeSave(save)
  writeFolder(save.folder, putInside(WORK, refreshed))
}

export function writeFolder(folder: string, files: ReadonlyMap<string, string>): void {
  for (const [path, text] of files) {
    const file = join(folder, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
}

export function tryRead(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (isSystemError(error)) return undefined
    throw error
  }
}

export function isSystemError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'syscall' in error
}

/** 和 mmv3 的 CLI 相同的格式，編輯器可以由它跳到錯誤的位置。 */
export function formatDiagnostics(diagnostics: readonly Diagnostic[], sourceOf: (file: string) => string, display = (file: string) => file): string {
  return diagnostics.map(({ file, code, message, range }) => {
    const before = sourceOf(file).slice(0, range.from).split('\n')
    return `${display(file)}:${before.length}:${before.at(-1)!.length + 1}: ${code}: ${message}`
  }).join('\n')
}
