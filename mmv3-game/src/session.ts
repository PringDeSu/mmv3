import { check, type Declaration, type Diagnostic } from 'mmv3'
import type { GameMap } from './map.ts'
import { accept, ACCEPTED, bookFiles, checkFiles, isGiven, joinSources, namesOf, PENDING, rebuild, type Entry, type Locked, type Verdict } from './submit.ts'

/** 一局遊戲。不會改變，每個動作都回傳新的，所以復原只要保留舊的。 */
export interface Session {
  map: GameMap
  /** Environment 裡玩家加入的宣告，依加入的順序。 */
  accepted: readonly Entry[]
  /** 更新地圖或替換宣告之後，暫時不成立的宣告。每次提交之後會再試一次。 */
  pending: readonly Entry[]
}

/** 沒有做到時，names 是和 reason 有關的名稱。 */
export interface Refusal<Reason extends string> {
  ok: false
  reason: Reason
  names: string[]
}

export function newSession(map: GameMap): Session {
  return { map, accepted: [], pending: [] }
}

export interface SubmitResult {
  session: Session
  accepted: string[]          // 這次新接受的
  replaced: string[]          // 原本就有，換成新的內容
  skipped: string[]           // 已經在 environment 裡，不用改變
  unwritten: string[]         // 還沒寫證明，不算錯誤
  locked: Locked[]            // 地圖附的證明，要先證明 needs 裡的定理，不算錯誤
  restored: string[]          // 原本在 pending，現在成立了
  waiting: string[]           // 因為替換而不再成立，放進 pending。套用之前應該先給玩家看
  diagnostics: Diagnostic[]   // 沒有接受的原因，位置是在 source 裡的位置
  verdicts: Verdict[]         // 每個宣告的結果，依位置
}

/** 提交一份 .mmv3 或 .mmv3.md，由 path 的副檔名決定。通過的宣告會加入或替換原本的，其他的不影響它們。 */
export function submit(session: Session, path: string, source: string): SubmitResult {
  const { map, pending } = session
  const { accepted, added, replaced, waiting, skipped, unwritten, locked, diagnostics, verdicts } = accept(map, session.accepted, path, source)
  const settled = settle({ map, accepted, pending: [...waiting, ...pending] })
  const isWaiting = (name: string) => waiting.some((entry) => entry.name === name)
  const lost = namesOf(settled.session.pending).filter(isWaiting)
  return {
    session: settled.session,
    accepted: added,
    replaced,
    skipped,
    unwritten,
    locked,
    restored: settled.restored.filter((name) => !isWaiting(name)),
    waiting: lost,
    diagnostics,
    verdicts: verdicts.map((verdict) => (verdict.state.kind === 'accepted' && lost.includes(verdict.name!) ? { ...verdict, state: { kind: 'waiting' } } : verdict)),
  }
}

/** 移除一個宣告，pending 裡的也可以。used 時沒有移除，names 是依賴它的宣告。 */
export function remove(session: Session, name: string): { ok: true; session: Session } | Refusal<'not-found' | 'used'> {
  const without = (entries: readonly Entry[]) => entries.filter((entry) => entry.name !== name)
  const accepted = without(session.accepted)
  const pending = without(session.pending)
  if (accepted.length === session.accepted.length) {
    if (pending.length === session.pending.length) return { ok: false, reason: 'not-found', names: [] }
    return { ok: true, session: { ...session, pending } }
  }
  const { waiting } = rebuild(session.map, accepted)
  if (waiting.length !== 0) return { ok: false, reason: 'used', names: namesOf(waiting) }
  return { ok: true, session: { ...session, accepted, pending } }
}

export interface Progress {
  /** 目標的數量，不含附證明的定理。 */
  proved: number
  total: number
  chapters: ChapterProgress[]
}

export interface ChapterProgress {
  /** 章節檔。沒有被章節檔 include 的檔案，是它自己。 */
  path: string
  proved: number
  total: number
  theorems: TheoremProgress[]
}

export interface TheoremProgress {
  name: string
  file: string
  given: boolean
  accepted: boolean
}

export function progress({ map, accepted }: Session): Progress {
  const names = new Set(namesOf(accepted))
  const chapters = new Map<string, ChapterProgress>()
  for (const { name, file, chapter: path, given } of map.theorems.values()) {
    let chapter = chapters.get(path)
    if (!chapter) chapters.set(path, chapter = { path, proved: 0, total: 0, theorems: [] })
    const isAccepted = names.has(name)
    chapter.theorems.push({ name, file, given, accepted: isAccepted })
    if (given) continue
    chapter.total++
    if (isAccepted) chapter.proved++
  }
  const sum = (key: 'proved' | 'total') => [...chapters.values()].reduce((total, chapter) => total + chapter[key], 0)
  return { proved: sum('proved'), total: sum('total'), chapters: [...chapters.values()] }
}

/** 目前可以使用的所有宣告：地圖的基礎，以及已接受的。依順序。 */
export function environment({ map, accepted }: Session): { declaration: Declaration; source: string }[] {
  const files = bookFiles(map, accepted)
  return checkFiles(files).declarations.map((declaration) => {
    const { file, range } = declaration
    return { declaration, source: files.get(file)!.slice(range.from, range.to) }
  })
}

/** 匯出成一本可以用核心檢查的書，路徑到內容。不含 pending。 */
export function exportBook({ map, accepted }: Session): Map<string, string> {
  return bookFiles(map, accepted)
}

/** 玩家的紀錄，都是 .mmv3 原始碼。地圖要另外存。 */
export interface SavedSession {
  accepted: string
  pending: string
}

export function saveSession({ accepted, pending }: Session): SavedSession {
  return { accepted: joinSources(accepted), pending: joinSources(pending) }
}

/**
 * 重新提交所有的紀錄，所以存檔和玩家的草稿受同樣的規則限制。map 要是存檔時的那一份。
 * 有任何問題都不讀取，因為之後存檔時會蓋掉不成立的宣告。
 */
export function loadSession(map: GameMap, saved: SavedSession): { ok: true; session: Session } | { ok: false; diagnostics: Diagnostic[] } {
  const { accepted, diagnostics, quiet } = accept(map, [], ACCEPTED, saved.accepted)
  diagnostics.push(...quiet)
  const waiting = check(saved.pending)
  for (const diagnostic of waiting.diagnostics) {
    if (diagnostic.code === 'SYNTAX_ERROR') diagnostics.push({ ...diagnostic, file: PENDING })
  }
  if (diagnostics.length !== 0) return { ok: false, diagnostics }
  const pending = waiting.declarations.map(({ name, kind, range }): Entry => {
    const source = saved.pending.slice(range.from, range.to)
    return { name: name!, kind, source, given: isGiven(map.theorems.get(name!), source) }
  })
  return { ok: true, session: { map, accepted, pending } }
}

/** 再試一次 pending，直到沒有新的成立，因為更新地圖可能改變它們的順序。同名的宣告已經成立時就不再需要了。 */
export function settle(session: Session): { session: Session; restored: string[] } {
  let { accepted } = session
  const restored: string[] = []
  for (;;) {
    const names = new Set(namesOf(accepted))
    const pending = session.pending.filter(({ name }) => !names.has(name))
    if (pending.length === 0) return { session: { ...session, accepted, pending }, restored }
    const result = accept(session.map, accepted, PENDING, joinSources(pending))
    if (result.added.length === 0) return { session: { ...session, accepted, pending }, restored }
    accepted = result.accepted
    restored.push(...result.added)
  }
}
