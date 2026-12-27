import { normalizePath, type Diagnostic, type ReadFile } from 'mmv3'
import { isOutside, loadMap, type GameMap } from './map.ts'
import { pullPage } from './page.ts'
import { loadSession, saveSession, type Session } from './session.ts'
import { ACCEPTED, PENDING } from './submit.ts'

// 存檔的格式，見 docs/plan.md 的「存檔」。這裡只決定有哪些檔案和內容，存在哪裡由 CLI 和介面決定

export const GAME = 'game.json'
export const MAP = 'map'
export const BACKUP = 'backup'
/** 從地圖拉出來的檔案。 */
export const WORK = 'work'
/** 玩家自己建的檔案。和 work 分開，更新地圖之後才不會和新的檔案同名。 */
export const OWN = 'my'
const VERSION = 1

export interface Save {
  /** 地圖從哪裡來，更新時使用。CLI 是設定檔或章節檔的絕對路徑，網頁版是資料夾或 ZIP 的名稱。 */
  source: string
  session: Session
}

/** 玩家的紀錄。不包含地圖，它只有更新時才會改變。 */
export function recordFiles({ source, session }: Save): Map<string, string> {
  const { accepted, pending } = saveSession(session)
  return new Map([
    [GAME, `${JSON.stringify({ version: VERSION, source, path: session.map.path }, null, 2)}\n`],
    [PENDING, pending],
    [ACCEPTED, accepted],
  ])
}

/** 地圖的副本。 */
export function mapFiles(map: GameMap): Map<string, string> {
  return putInside(MAP, map.files)
}

/** 有 diagnostics 時，file 是在存檔裡的路徑。map 代表地圖沒通過檢查，record 代表有宣告不成立。 */
export type ReadSaveResult =
  | { ok: true; save: Save }
  | { ok: false; reason: 'missing' | 'invalid' | 'newer'; file: string }
  | { ok: false; reason: 'map' | 'record'; diagnostics: Diagnostic[] }

/** read 收到的是在存檔裡的路徑。別人給的存檔也受同樣的規則限制，見 loadSession。 */
export function readSave(read: ReadFile): ReadSaveResult {
  const game = read(GAME)
  if (game === undefined) return { ok: false, reason: 'missing', file: GAME }
  const { version, source, path } = parseObject(game)
  if (typeof version === 'number' && version > VERSION) return { ok: false, reason: 'newer', file: GAME }
  const entry = typeof path === 'string' ? normalizePath(path) : undefined
  if (version !== VERSION || typeof source !== 'string' || entry === undefined || isOutside(entry)) return { ok: false, reason: 'invalid', file: GAME }

  const readMap = (file: string) => read(`${MAP}/${file}`)
  if (readMap(entry) === undefined) return { ok: false, reason: 'missing', file: `${MAP}/${entry}` }
  const map = loadMap(entry, readMap)
  if (!map.ok) return { ok: false, reason: 'map', diagnostics: map.diagnostics.map((diagnostic) => ({ ...diagnostic, file: `${MAP}/${diagnostic.file}` })) }
  const loaded = loadSession(map.map, { accepted: read(ACCEPTED) ?? '', pending: read(PENDING) ?? '' })
  return loaded.ok ? { ok: true, save: { source, session: loaded.session } } : { ok: false, reason: 'record', diagnostics: loaded.diagnostics }
}

function parseObject(text: string): Record<string, unknown> {
  try {
    return (JSON.parse(text) ?? {}) as Record<string, unknown>
  } catch (error) {
    if (error instanceof SyntaxError) return {}
    throw error
  }
}

/** 放進資料夾裡。 */
export function putInside(folder: string, files: Iterable<readonly [path: string, source: string]>): Map<string, string> {
  return new Map([...files].map(([path, source]) => [`${folder}/${path}`, source]))
}

/** 資料夾裡的檔案，路徑相對於它。 */
export function takeFrom(folder: string, files: Iterable<readonly [path: string, source: string]>): Map<string, string> {
  const start = `${folder}/`
  return new Map([...files].filter(([path]) => path.startsWith(start)).map(([path, source]) => [path.slice(start.length), source]))
}

/**
 * 換成 next 之後，拉出來的檔案有哪些要跟著改變。readWork 讀取它們，路徑和地圖的相同。
 * 玩家改過的不覆蓋，放在 kept。refreshed 是新的內容。
 */
export function findPulled(session: Session, next: Session, readWork: ReadFile): { refreshed: Map<string, string>; kept: string[] } {
  const refreshed = new Map<string, string>()
  const kept: string[] = []
  for (const file of session.map.files.keys()) {
    const text = readWork(file)
    const before = pullPage(session, file)
    const after = pullPage(next, file)
    if (text === undefined || before === after || text === after) continue
    if (text === before && after !== undefined) refreshed.set(file, after)
    else kept.push(file)
  }
  return { refreshed, kept }
}
