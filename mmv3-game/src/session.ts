import { check, type Declaration, type Diagnostic } from 'mmv3'
import type { GameMap } from './map.ts'
import { blank, toPlain } from './source.ts'
import { accept, ACCEPTED, bookFiles, checkFiles, joinSources, type Entry } from './submit.ts'

const PENDING = 'pending.mmv3'

/** 一局遊戲。不會改變，每個動作都回傳新的，所以復原只要保留舊的。 */
export interface Session {
  map: GameMap
  /** Environment 裡玩家加入的宣告，依加入的順序。 */
  accepted: readonly Entry[]
  /** 更新地圖或替換宣告之後，暫時不成立的宣告。有新的宣告加入時會再試一次。 */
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
  accepted: string[]          // 這次接受的
  skipped: string[]           // 已經在 environment 裡，而且內容完全相同
  restored: string[]          // 原本在 pending，現在成立了
  diagnostics: Diagnostic[]   // 沒有接受的原因，位置是在 source 裡的位置
}

/** 提交一份 .mmv3 或 .mmv3.md，由 path 的副檔名決定。通過的宣告會加入，其他的不影響它們。 */
export function submit(session: Session, path: string, source: string): SubmitResult {
  const { entries, skipped, diagnostics } = accept(session.map, session.accepted, path, source)
  const settled = settle({ ...session, accepted: [...session.accepted, ...entries] })
  return { ...settled, accepted: namesOf(entries), skipped, diagnostics }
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

export type ReplaceResult = { ok: true; session: Session; waiting: string[] } | ReplaceRefusal
type ReplaceRefusal = Refusal<'not-found' | 'not-in-source' | 'rejected'> & { diagnostics: Diagnostic[] }

/**
 * 把一個宣告換成 source 裡同名的宣告，source 的其他內容不處理。它留在原本的位置，所以只能引用排在它前面的。
 * 因此不再成立的宣告放進 pending，也列在 waiting。套用之前應該先給玩家看。
 */
export function replace(session: Session, name: string, path: string, source: string): ReplaceResult {
  const refuse = (reason: ReplaceRefusal['reason'], diagnostics: Diagnostic[] = []): ReplaceRefusal => ({ ok: false, reason, names: [], diagnostics })
  const index = session.accepted.findIndex((entry) => entry.name === name)
  if (index === -1) return refuse('not-found')
  const plain = toPlain(path, source)
  const range = check(plain).declarations.find((declaration) => declaration.name === name)?.range
  if (!range) return refuse('not-in-source')

  const old = session.accepted[index]!
  const next: Entry = { ...old, source: plain.slice(range.from, range.to) }
  const { accepted, waiting } = rebuild(session.map, session.accepted.with(index, next))
  if (waiting.includes(next)) {
    // 只留下這個宣告，前面換成空白，錯誤的位置才會和 source 相同
    const { diagnostics } = accept(session.map, session.accepted.slice(0, index), `${name}.mmv3`, blank(plain.slice(0, range.from)) + next.source)
    const later = new Set(namesOf(session.accepted.slice(index + 1)))
    return refuse('rejected', diagnostics.map((diagnostic) => {
      const used = plain.slice(diagnostic.range.from, diagnostic.range.to)
      const isLater = diagnostic.code.startsWith('UNKNOWN_') && later.has(used)
      return { ...diagnostic, file: path, ...(isLater ? { message: `"${used}" cannot be used here, because it was accepted after "${name}"` } : {}) }
    }))
  }
  const settled = settle({ ...session, accepted, pending: [...waiting, ...session.pending] })
  return { ok: true, session: settled.session, waiting: namesOf(waiting) }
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

/** 地圖的一個檔案，還沒證明的目標不顯示證明。沒有這個檔案時是 undefined。 */
export function readPage({ map, accepted }: Session, file: string): string | undefined {
  const source = map.files.get(file)
  if (source === undefined) return undefined
  const names = new Set(namesOf(accepted))
  return [...map.theorems.values()].filter((theorem) => theorem.file === file && !theorem.given && !names.has(theorem.name))
    .sort((a, b) => b.proof!.from - a.proof!.from)      // 從後面開始，前面的位置才不會改變
    .reduce((text, { proof }) => `${text.slice(0, proof!.from)}…${text.slice(proof!.to)}`, source)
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
  const { entries, diagnostics } = accept(map, [], ACCEPTED, saved.accepted)
  const waiting = check(saved.pending)
  for (const diagnostic of waiting.diagnostics) {
    if (diagnostic.code === 'SYNTAX_ERROR') diagnostics.push({ ...diagnostic, file: PENDING })
  }
  if (diagnostics.length !== 0) return { ok: false, diagnostics }
  const pending = waiting.declarations.map(({ name, kind, range }): Entry => {
    const source = saved.pending.slice(range.from, range.to)
    const theorem = map.theorems.get(name!)
    return { name: name!, kind, source, given: theorem !== undefined && theorem.given && theorem.source === source }
  })
  return { ok: true, session: { map, accepted: entries, pending } }
}

/** 從空的 environment 依序重新加入所有的宣告。waiting 是不成立的，維持原本的順序。 */
export function rebuild(map: GameMap, entries: readonly Entry[]): { accepted: Entry[]; waiting: Entry[] } {
  const { entries: accepted } = accept(map, [], ACCEPTED, joinSources(entries))
  const names = new Set(namesOf(accepted))
  return { accepted, waiting: entries.filter(({ name }) => !names.has(name)) }
}

/** 再試一次 pending，直到沒有新的成立，因為更新地圖可能改變它們的順序。同名的宣告已經成立時就不再需要了。 */
export function settle(session: Session): { session: Session; restored: string[] } {
  let { accepted } = session
  const restored: string[] = []
  for (;;) {
    const names = new Set(namesOf(accepted))
    const pending = session.pending.filter(({ name }) => !names.has(name))
    const entries = pending.length === 0 ? [] : accept(session.map, accepted, PENDING, joinSources(pending)).entries
    if (entries.length === 0) return { session: { ...session, accepted, pending }, restored }
    accepted = [...accepted, ...entries]
    restored.push(...namesOf(entries))
  }
}

export function namesOf(entries: readonly Entry[]): string[] {
  return entries.map(({ name }) => name)
}
