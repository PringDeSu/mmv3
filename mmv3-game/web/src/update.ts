import { BACKUP, MAP, mapFiles, pullPage, putInside, recordFiles, takeFrom, updateMap, WORK, type Session, type UpdateResult } from '../../src/index.ts'
import type { Text } from './i18n.ts'
import { openFiles, startGame, type Book, type Changes, type Files } from './import.ts'

// 把一份存檔換成新的地圖，規則見 docs/plan.md 的「更新地圖」

export interface UpdatePlan extends UpdateResult {
  before: Session
  /** 玩家改過，而且新的地圖不同的檔案。它們維持原樣。 */
  kept: string[]
  /** 玩家改過，但是新的地圖沒有了。打開存檔時會變成玩家自己的檔案。 */
  orphans: string[]
  /** 存檔裡要改變的檔案，和更新前的備份。地圖沒有改變時是空的。 */
  changes: Changes
}

/** files 是整份存檔。書不能當作地圖，或存檔有問題時 throw UserError。 */
export function planUpdate(files: Files, book: Book): UpdatePlan {
  const { save } = openFiles(files)
  const { map } = startGame(book).save.session
  const before = save.session
  const result = updateMap(before, map)
  const [from, to] = [mapFiles(before.map), mapFiles(map)]
  const plan: UpdatePlan = { ...result, before, kept: [], orphans: [], changes: new Map() }
  if (map.path === before.map.path && to.size === from.size && [...to].every(([path, content]) => from.get(path) === content)) return plan

  const changes = new Map<string, string | undefined>()
  for (const path of files.keys()) if (path.startsWith(`${BACKUP}/`) || path.startsWith(`${MAP}/`)) changes.set(path, undefined)
  const record = recordFiles(save)
  for (const [path, content] of putInside(BACKUP, [...record, ...from])) changes.set(path, content)
  for (const [path, content] of [...to, ...recordFiles({ source: book.name, session: result.session })]) changes.set(path, content)
  for (const [file, content] of takeFrom(WORK, files)) {
    const [old, next] = [pullPage(before, file), pullPage(result.session, file)]
    // 沒有改過的不用留著，打開時就是新的內容
    if (content === old) changes.set(`${WORK}/${file}`, undefined)
    else if (next === undefined) plan.orphans.push(file)
    else if (next !== old && content !== next) plan.kept.push(file)
  }
  return { ...plan, changes }
}

/** 給玩家看會改變什麼，一項一行。 */
export function describeUpdate({ before, added, renamed, reopened, waiting, kept, orphans }: UpdatePlan, text: Text): string {
  // 每個只列一次。更新之前就不成立的，不是這次改變的
  const known = new Set([...reopened, ...before.pending.map(({ name }) => name)])
  const list = (describe: (count: number, names: string) => string, names: readonly string[]) => (names.length === 0 ? [] : [describe(names.length, shorten(names))])
  const lines = [
    ...list(text.updateAdded, added),
    ...list(text.updateRenamed, renamed.map(([from, to]) => `${from} → ${to}`)),
    ...list(text.updateReopened, reopened),
    ...list(text.updateWaiting, waiting.filter((name) => !known.has(name))),
    ...list(text.updateKept, kept),
    ...list(text.updateOrphans, orphans),
  ]
  return lines.length === 0 ? text.updateSmall : lines.join('\n')
}

const SHOWN = 10

function shorten(names: readonly string[]): string {
  return names.slice(0, SHOWN).join(', ') + (names.length > SHOWN ? ' …' : '')
}
