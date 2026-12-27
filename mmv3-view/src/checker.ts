import { bookEntry, checkBook, checkProject, fileLinks, isBookSettings, type CheckResult, type Declaration, type Diagnostic, type Range, type ReadFile } from 'mmv3'

// 決定從哪個檔案開始檢查，以及要顯示哪些結果。只讀取傳進來的內容，以後太慢時可以移到 worker

export interface Check {
  entry: string                           // 從哪個檔案開始。設定檔有錯、不知道從哪裡開始時，是設定檔自己
  settings?: string                       // 使用的設定檔
  sources: ReadonlyMap<string, string>    // 檢查時讀到的檔案和內容，包含設定檔
  result: CheckResult
  /** 宣告要顯示的符號，代替 ✓ 和 ✗。沒有或回傳 undefined 時，依宣告的 ok 顯示。 */
  mark?(declaration: Pick<Declaration, 'file' | 'name' | 'range'>): Mark | undefined
}

export interface Mark {
  symbol: string
  title: string                           // 滑鼠移到上面時的說明
  tone: Tone
}

/** 顏色，愈後面的愈需要注意。 */
const TONES = ['ok', 'info', 'muted', 'error'] as const
export type Tone = typeof TONES[number]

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

/** 找出每個檔案屬於哪本書：使用哪份設定檔，以及最外層的章節檔。 */
export class Books {
  readonly #known = new Map<string, { source: string; included: string[]; entry: string | undefined }>()
  #chapters = new Map<string, string[]>()                 // 檔案 → 直接 include 它的章節檔
  #settings = new Map<string, string | undefined>()       // 設定檔 → 它的 entry，不知道時是 undefined

  /** paths 是所有可能的章節檔和設定檔。內容沒變的檔案不會重新 parse。 */
  update(paths: Iterable<string>, read: ReadFile): void {
    this.#chapters = new Map()
    this.#settings = new Map()
    // 依路徑排序，結果才不會受檔案系統的順序影響
    for (const path of [...paths].sort()) {
      const source = read(path)
      if (source === undefined) continue
      let known = this.#known.get(path)
      if (known?.source !== source) {
        const isSettings = isBookSettings(path)
        // 大多數檔案沒有 include，不用 parse
        const links = !isSettings && source.includes('include') ? fileLinks(path, source) : []
        known = {
          source,
          included: links.flatMap(({ kind, path }) => (kind === 'include' && path !== undefined ? [path] : [])),
          entry: isSettings ? bookEntry(path, source) : undefined,
        }
        this.#known.set(path, known)
      }
      if (isBookSettings(path)) this.#settings.set(path, known.entry)
      for (const target of known.included) {
        const chapters = this.#chapters.get(target)
        if (chapters) chapters.push(path)
        else this.#chapters.set(target, [path])
      }
    }
  }

  /** 最外層的章節檔。有很多個時選路徑排在最前面的。不屬於任何一個時就是 path 自己。 */
  entryOf(path: string): string {
    const roots = [...this.#ancestors(path)].filter((file) => file !== path && !this.#chapters.has(file))
    return roots.sort()[0] ?? path
  }

  /** 沿著 include 往上走，會遇到哪份設定檔的 entry。有很多份時選資料夾最淺的，因為 include 別人的書時用自己的設定。 */
  settingsOf(path: string): string | undefined {
    const files = this.#ancestors(path)
    const depth = (path: string) => path.split('/').length
    return [...this.#settings.keys()]
      .filter((settings) => files.has(this.#settings.get(settings) ?? ''))
      .sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1))[0]
  }

  /** path 所在的資料夾和所有上層資料夾裡的設定檔，最近的在最前面。 */
  settingsAbove(path: string): string[] {
    return [...this.#settings.keys()]
      .filter((settings) => path.startsWith(settings.slice(0, settings.lastIndexOf('/') + 1)))
      .sort((a, b) => b.length - a.length)
  }

  /** 設定檔的 entry，不知道時是 undefined。 */
  entryIn(settings: string): string | undefined {
    return this.#settings.get(settings)
  }

  isIncluded(path: string): boolean {
    return this.#chapters.has(path)
  }

  /** path 自己，以及直接或間接 include 它的所有章節檔。 */
  #ancestors(path: string): Set<string> {
    const files = new Set([path])
    // Set 在走訪途中加入的元素也會被走訪到
    for (const file of files) for (const chapter of this.#chapters.get(file) ?? []) files.add(chapter)
    return files
  }
}

/**
 * 檢查 open 裡的每個檔案所屬的書，每本只檢查一次。規則見 docs/development.md。
 * preferred 是使用者指定的起點，沒有設定檔時才使用。checks 是已經檢查過的起點，會加入新的結果，
 * 不存在的起點是 undefined。
 */
export function checkOpen(
  open: Iterable<string>,
  books: Books,
  read: ReadFile,
  preferred: (path: string) => string | undefined,
  checks = new Map<string, Check | undefined>(),
): Map<string, Check> {
  const from = (start: string) => {
    if (!checks.has(start)) checks.set(start, checkFrom(start, read))
    return checks.get(start)
  }
  /** 使用設定檔的結果。真的有用到 path 才算。 */
  const withSettings = (path: string) => {
    const included = isBookSettings(path) ? path : books.settingsOf(path)
    // 只有被 import 的檔案，要檢查了才知道屬於哪本書
    const candidates = included !== undefined ? [included] : books.isIncluded(path) ? [] : books.settingsAbove(path)
    for (const settings of candidates) {
      const check = from(settings)
      if (check?.sources.has(path)) return check
    }
    return undefined
  }
  const withoutSettings = (path: string) => {
    const entry = preferred(path)
    const chosen = entry === undefined ? undefined : from(entry)
    const check = chosen?.sources.has(path) ? chosen : from(books.entryOf(path))
    // 設定檔有錯、不知道書從哪裡開始時，也要顯示它的錯誤，否則看不出 derive 為什麼不能使用
    const [settings] = books.settingsAbove(path)
    if (!check || settings === undefined) return check
    const start = books.entryIn(settings)
    if (start !== undefined && read(start) !== undefined) return check
    const broken = from(settings)
    if (!broken) return check
    // 同一本書只有一個結果，顯示時才能分辨是不是同一本
    const key = `${settings}\n${check.entry}`
    if (!checks.has(key)) checks.set(key, addErrors(check, broken))
    return checks.get(key)
  }
  const result = new Map<string, Check>()
  for (const path of open) {
    const check = withSettings(path) ?? withoutSettings(path)
    if (check) result.set(path, check)
  }
  return result
}

/** 把 other 的錯誤也放進 check。 */
function addErrors(check: Check, other: Check): Check {
  return {
    ...check,
    sources: new Map([...other.sources, ...check.sources]),
    result: { ...check.result, ok: false, diagnostics: [...other.result.diagnostics, ...check.result.diagnostics] },
  }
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

export interface Outcome {
  line: number
  character: number
  ok: boolean
  mark?: Mark                             // 有自己的符號時才有
}

/** 每個宣告的開頭在哪裡，以及是否通過。同一行只有一個，全部通過才算通過，符號則是最需要注意的那一個。 */
export function outcomes(check: Check, path: string): Outcome[] {
  const locate = lineLocator(check.sources.get(path) ?? '')
  const lines = new Map<number, Outcome>()
  const levelOf = ({ ok, mark }: Pick<Outcome, 'ok' | 'mark'>) => TONES.indexOf(mark?.tone ?? (ok ? 'ok' : 'error'))
  for (const declaration of check.result.declarations) {
    if (declaration.file !== path) continue
    const mark = check.mark?.(declaration)
    const next: Outcome = { ...locate(declaration.range.from), ok: declaration.ok, ...(mark && { mark }) }
    const known = lines.get(next.line)
    if (!known) lines.set(next.line, next)
    else lines.set(next.line, { ...(levelOf(next) > levelOf(known) ? next : known), character: known.character, ok: known.ok && next.ok })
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
