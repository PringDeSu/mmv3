import { bookEntry, checkBook, checkProject, fileLinks, isBookSettings, type CheckResult, type Diagnostic, type Range, type ReadFile } from 'mmv3'

// 決定從哪個檔案開始檢查，以及要顯示哪些結果。只讀取傳進來的內容，以後太慢時可以移到 worker

export interface Check {
  entry: string                           // 從哪個檔案開始。設定檔有錯、不知道從哪裡開始時，是設定檔自己
  settings?: string                       // 使用的設定檔
  sources: ReadonlyMap<string, string>    // 檢查時讀到的檔案和內容，包含設定檔
  result: CheckResult
}

export function isSource(path: string): boolean {
  return /\.mmv3(\.md)?$/.test(path)
}

/** start 是章節檔、普通檔或設定檔，不存在時回傳 undefined。 */
export function checkFrom(start: string, read: ReadFile): Check | undefined {
  const sources = new Map<string, string>()
  const readAndRemember = (path: string) => {
    const source = read(path)
    if (source !== undefined) sources.set(path, source)
    return source
  }
  const source = readAndRemember(start)
  if (source === undefined) return undefined
  if (!isBookSettings(start)) return { entry: start, sources, result: checkProject(start, readAndRemember) }
  return { entry: bookEntry(start, source) ?? start, settings: start, sources, result: checkBook(start, readAndRemember) }
}

/** 找出每個檔案屬於哪本書，也就是最外層的章節檔。 */
export class Books {
  readonly #known = new Map<string, { source: string; included: string[] }>()
  #chapters = new Map<string, string[]>()         // 檔案 → 直接 include 它的章節檔

  /** paths 是所有可能的章節檔。內容沒變的檔案不會重新 parse。 */
  update(paths: Iterable<string>, read: ReadFile): void {
    this.#chapters = new Map()
    // 依路徑排序，結果才不會受檔案系統的順序影響
    for (const path of [...paths].sort()) {
      const source = read(path)
      if (source === undefined) continue
      let known = this.#known.get(path)
      if (known?.source !== source) {
        // 大多數檔案沒有 include，不用 parse
        const links = source.includes('include') ? fileLinks(path, source) : []
        known = { source, included: links.flatMap(({ kind, path }) => (kind === 'include' && path !== undefined ? [path] : [])) }
        this.#known.set(path, known)
      }
      for (const target of known.included) {
        const chapters = this.#chapters.get(target)
        if (chapters) chapters.push(path)
        else this.#chapters.set(target, [path])
      }
    }
  }

  /** 有很多本時選路徑排在最前面的。不屬於任何一本時就是 path 自己。 */
  entryOf(path: string): string {
    const seen = new Set([path])
    const roots: string[] = []
    // Set 在走訪途中加入的元素也會被走訪到
    for (const file of seen) {
      const chapters = this.#chapters.get(file)
      if (!chapters && file !== path) roots.push(file)
      for (const chapter of chapters ?? []) seen.add(chapter)
    }
    return roots.sort()[0] ?? path
  }
}

/**
 * 檢查 open 裡的每個檔案所屬的書，每本只檢查一次。
 * preferred 是使用者指定的起點，用不到那個檔案時才自動尋找。checks 是已經檢查過的起點，會加入新的結果，
 * 不存在的起點是 undefined。
 */
export function checkOpen(
  open: Iterable<string>,
  books: Books,
  read: ReadFile,
  preferred: (path: string) => string | undefined,
  checks = new Map<string, Check | undefined>(),
): Map<string, Check> {
  const from = (entry: string) => {
    if (!checks.has(entry)) checks.set(entry, checkFrom(entry, read))
    return checks.get(entry)
  }
  const result = new Map<string, Check>()
  for (const path of open) {
    const entry = preferred(path)
    const chosen = entry === undefined ? undefined : from(entry)
    const check = chosen?.sources.has(path) ? chosen : from(books.entryOf(path))
    if (check) result.set(path, check)
  }
  return result
}

/**
 * 每個檔案要顯示的錯誤，沒有錯誤的檔案不列出。
 * 一個檔案可能在很多本書裡，只顯示一次：打開的檔案用它自己的那本，其他的用最先檢查到的。
 */
export function diagnosticsByFile(checks: ReadonlyMap<string, Check>): Map<string, Diagnostic[]> {
  const owner = new Map(checks)
  for (const check of checks.values()) {
    for (const path of check.sources.keys()) if (!owner.has(path)) owner.set(path, check)
  }
  const result = new Map<string, Diagnostic[]>()
  for (const check of new Set(checks.values())) {
    for (const diagnostic of check.result.diagnostics) {
      const { file } = diagnostic
      if (owner.get(file) !== check) continue
      const list = result.get(file)
      if (list) list.push(diagnostic)
      else result.set(file, [diagnostic])
    }
  }
  return result
}

/** 每個宣告的開頭在哪裡，以及是否通過。同一行只有一個，全部通過才算通過。 */
export function outcomes({ sources, result }: Check, path: string): { line: number; character: number; ok: boolean }[] {
  const locate = lineLocator(sources.get(path) ?? '')
  const lines = new Map<number, { line: number; character: number; ok: boolean }>()
  for (const { file, range, ok } of result.declarations) {
    if (file !== path) continue
    const start = locate(range.from)
    const known = lines.get(start.line)
    if (known) known.ok &&= ok
    else lines.set(start.line, { ...start, ok })
  }
  return [...lines.values()]
}

/** 少了東西時 range 的寬度是零，而且可能在下一行的開頭。改標在前一個字，也就是該補上的地方。 */
export function visibleRange(source: string, { from, to }: Range): Range {
  if (from !== to) return { from, to }
  const last = /(\S)\s*$/u.exec(source.slice(0, from))
  return last ? { from: last.index, to: last.index + last[1]!.length } : { from: 0, to }
}

/** 把 offset 換算成行和欄，都從 0 開始。換行的規則和 VS Code 相同。 */
export function lineLocator(source: string): (offset: number) => { line: number; character: number } {
  const starts = [0]
  for (const { index, 0: { length } } of source.matchAll(/\r\n|\r|\n/g)) starts.push(index + length)
  return (offset) => {
    // 每個宣告都會用到，所以用二分搜尋
    let line = 0
    for (let end = starts.length; end - line > 1;) {
      const middle = (line + end) >> 1
      if (starts[middle]! <= offset) line = middle
      else end = middle
    }
    return { line, character: offset - starts[line]! }
  }
}
