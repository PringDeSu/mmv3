import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Diagnostic } from 'mmv3'
import { loadMap, loadSession, newSession, pullPage, saveSession, type GameMap, type Session } from './index.ts'

// 存檔的資料夾，格式見 docs/plan.md 的「存檔」

const GAME = 'game.json'
const MAP = 'map'
const ACCEPTED = 'accepted.mmv3'
const PENDING = 'pending.mmv3'
const BACKUP = 'backup'
const WORK = 'work'
const MANAGED = [GAME, MAP, ACCEPTED, PENDING]
const VERSION = 1

export interface Save {
  folder: string
  /** 地圖的設定檔或章節檔的絕對路徑，更新時從這裡讀取。 */
  source: string
  session: Session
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
  return { source, map: loadMapFrom(dirname(source), basename(source)) }
}

function loadMapFrom(folder: string, path: string): GameMap {
  const read = (file: string) => tryRead(join(folder, file))
  if (read(path) === undefined) throw new Failure(`cannot read "${join(folder, path)}"`, 2)
  const result = loadMap(path, read)
  if (!result.ok) throw new Failure(formatDiagnostics(result.diagnostics, (file) => read(file) ?? '', (file) => join(folder, file)), 1)
  return result.map
}

export function createSave(folder: string, source: string, map: GameMap): Save {
  const existing = MANAGED.find((name) => existsSync(join(folder, name)))
  if (existing) throw new Failure(`"${join(folder, existing)}" already exists`, 2)
  mkdirSync(folder, { recursive: true })
  writeFolder(join(folder, MAP), map.files)
  const save = { folder, source, session: newSession(map) }
  writeSave(save)
  return save
}

/** 從 start 往上尋找存檔。 */
export function openSave(start: string): Save {
  let folder = resolve(start)
  while (!existsSync(join(folder, GAME))) {
    const parent = dirname(folder)
    if (parent === folder) throw new Failure('there is no game here; use "new" to start one, or go to the folder of a game', 2)
    folder = parent
  }
  const { source, path } = readGame(join(folder, GAME))
  const map = loadMapFrom(join(folder, MAP), path)
  const saved = { accepted: tryRead(join(folder, ACCEPTED)) ?? '', pending: tryRead(join(folder, PENDING)) ?? '' }
  const result = loadSession(map, saved)
  if (!result.ok) {
    const text = formatDiagnostics(result.diagnostics, (file) => (file === PENDING ? saved.pending : saved.accepted), (file) => join(folder, file))
    throw new Failure(`${text}\nthe game cannot be loaded until these are fixed`, 1)
  }
  return { folder, source, session: result.session }
}

function readGame(file: string): { source: string; path: string } {
  let json: unknown
  try {
    json = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  const { version, source, path } = (json ?? {}) as { version?: unknown; source?: unknown; path?: unknown }
  if (typeof version === 'number' && version > VERSION) throw new Failure(`"${file}" was made by a newer version of mmv3-game`, 2)
  if (version !== VERSION || typeof source !== 'string' || typeof path !== 'string') throw new Failure(`"${file}" is not valid`, 2)
  return { source, path }
}

/** 不包含地圖，它只有更新時才會改變。 */
export function writeSave({ folder, source, session }: Save): void {
  const { accepted, pending } = saveSession(session)
  // 先全部寫到暫存檔再改名，中途失敗才不會留下寫到一半的檔案
  const files = [
    [GAME, `${JSON.stringify({ version: VERSION, source, path: session.map.path }, null, 2)}\n`],
    [PENDING, pending],
    [ACCEPTED, accepted],
  ] as const
  for (const [name, text] of files) writeFileSync(join(folder, `${name}.tmp`), text)
  for (const [name] of files) renameSync(join(folder, `${name}.tmp`), join(folder, name))
}

/** 地圖的一個檔案拉出來之後放在哪裡。 */
export function workPath({ folder }: Save, file: string): string {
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

/** 換成 next 之後，拉出來的檔案有哪些要跟著改變。玩家改過的不覆蓋，放在 kept。refreshed 是新的內容。 */
export function findPulled(save: Save, next: Session): { refreshed: Map<string, string>; kept: string[] } {
  const refreshed = new Map<string, string>()
  const kept: string[] = []
  for (const file of save.session.map.files.keys()) {
    const text = tryRead(workPath(save, file))
    const before = pullPage(save.session, file)
    const after = pullPage(next, file)
    if (text === undefined || before === after || text === after) continue
    if (text === before && after !== undefined) refreshed.set(file, after)
    else kept.push(file)
  }
  return { refreshed, kept }
}

/** 換成新的地圖，以及沒有改過的 refreshed。更新前的存檔留在 backup 裡，只保留最近一次。 */
export function writeUpdate(save: Save, refreshed: ReadonlyMap<string, string>): void {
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
  writeFolder(at(WORK), refreshed)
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
