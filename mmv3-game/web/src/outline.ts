import { bookEntry, fileLinks, isBookSettings } from 'mmv3'
import { isMarkdown, splitExtension } from 'mmv3-ui/path.ts'
import { isSource } from 'mmv3-view'
import { progress, type GameMap, type Session } from '../../src/index.ts'

// 地圖的目錄，依 include 的順序

export interface OutlineItem {
  path: string
  title: string
  /** 章節檔才有，是它 include 的檔案。 */
  items?: OutlineItem[]
}

/** 地圖從哪個檔案開始讀。 */
export function firstPage({ path, files }: GameMap): string {
  // 書通過了檢查，所以設定檔一定有 entry
  return isBookSettings(path) ? bookEntry(path, files.get(path)!)! : path
}

export function toOutline(map: GameMap): OutlineItem[] {
  const seen = new Set<string>()
  const visit = (path: string): OutlineItem[] => {
    const source = map.files.get(path)
    if (source === undefined || !isSource(path) || seen.has(path)) return []
    seen.add(path)
    const included = fileLinks(path, source).flatMap(({ kind, path }) => (kind === 'include' && path !== undefined ? [path] : []))
    if (included.length === 0) return [{ path, title: nameOf(path) }]
    return [{ path, title: chapterTitle(map, path), items: included.flatMap(visit) }]
  }
  // 只有 import、沒有 include 的檔案放在最後面
  return [firstPage(map), ...map.files.keys()].flatMap(visit)
}

/** 章節檔的標題。沒有寫的話是資料夾的名稱，因為檔名通常都是 chapter。 */
export function chapterTitle({ files }: GameMap, path: string): string {
  const heading = isMarkdown(path) ? findHeading(files.get(path) ?? '') : undefined
  return heading ?? path.split('/').at(-2) ?? nameOf(path)
}

/** 第一個程式碼區塊之前的標題，不含粗體之類的符號。 */
function findHeading(source: string): string | undefined {
  const [before = ''] = source.split(/^\s*(?:```|~~~)/m, 1)
  return /^ {0,3}#{1,6}[ \t]+(.*?)[ \t#]*$/m.exec(before)?.[1]?.replace(/[*`]/g, '') || undefined
}

function nameOf(path: string): string {
  return splitExtension(path.slice(path.lastIndexOf('/') + 1))[0]
}

export interface Quest {
  name: string
  file: string
  state: 'proved' | 'unproved' | 'waiting'      // waiting 是證明過，但是不再成立
}

export interface Chapter {
  path: string
  title: string
  proved: number
  quests: Quest[]
}

/** 每一章的目標。只有附證明的定理的章節不列出。 */
export function toChapters(session: Session): Chapter[] {
  const waiting = new Set(session.pending.map(({ name }) => name))
  return progress(session).chapters.filter(({ total }) => total !== 0).map(({ path, proved, theorems }) => ({
    path,
    title: chapterTitle(session.map, path),
    proved,
    quests: theorems.filter(({ given }) => !given).map(({ name, file, accepted }) => (
      { name, file, state: accepted ? 'proved' : waiting.has(name) ? 'waiting' : 'unproved' }
    )),
  }))
}

/** 每個檔案有幾個定理，已經加入幾個。附證明的也算，因為它們也要提交才能使用。 */
export function countByFile(session: Session): Map<string, { added: number; total: number }> {
  const counts = new Map<string, { added: number; total: number }>()
  for (const { file, accepted } of progress(session).chapters.flatMap(({ theorems }) => theorems)) {
    const { added, total } = counts.get(file) ?? { added: 0, total: 0 }
    counts.set(file, { added: added + (accepted ? 1 : 0), total: total + 1 })
  }
  return counts
}
