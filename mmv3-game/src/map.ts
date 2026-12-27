import {
  bookEntry, checkBook, checkProject, fileLinks, isBookSettings, normalizePath, syntaxTree, type Declaration, type Diagnostic, type Range,
  type ReadFile, type StatementDetail,
} from 'mmv3'
import { proofRange, toPlain } from './source.ts'

// 地圖是一本 mmv3 的書，規則見 docs/plan.md 的「地圖」

/** 玩家的名稱都以它開頭，地圖不能使用。 */
export const PLAYER_PREFIX = 'my.'

export interface GameMap {
  /** 所有的 type、變數、symbol 和 axiom，依書的順序。 */
  basics: readonly Basic[]
  /** 全部的 basics，是可以獨立檢查的 .mmv3 原始碼。 */
  base: string
  /** 設定檔的 macros，原樣交給核心。沒有設定檔時是空的。 */
  macros: unknown
  /** 名稱到定理，依書的順序。 */
  theorems: ReadonlyMap<string, MapTheorem>
  /** 從哪個檔案載入，以及讀到的所有檔案，包含它自己。用這兩個就能再載入一次同樣的地圖。 */
  path: string
  files: ReadonlyMap<string, string>
}

export interface Basic {
  name: string
  kind: Declaration['kind']
  source: string
}

export interface MapTheorem {
  name: string
  file: string
  range: Range                // 在 file 裡的位置
  /** Include 這個檔案的章節檔。沒有的話是檔案自己。 */
  chapter: string
  /** 地圖有附證明，玩家可以直接提交。否則是目標，只有名稱和敘述可以給玩家看，source 和 statement.proof 是答案。 */
  given: boolean
  source: string
  /** 證明在 file 裡的位置，包含註解，不含大括號。derive 沒有。 */
  proof: Range | undefined
  statement: StatementDetail
}

export type LoadResult = { ok: true; map: GameMap } | { ok: false; diagnostics: Diagnostic[] }

/**
 * entry 是設定檔或章節檔，相對於地圖的資料夾，read 收到的路徑也是。書沒有通過檢查時不能當作地圖。
 * 只有讀不到 entry 時會 throw，其餘問題一律放在 diagnostics。
 */
export function loadMap(entry: string, read: ReadFile): LoadResult {
  const path = normalizePath(entry)
  const files = new Map<string, string>()
  const isSettings = isBookSettings(path)
  const result = (isSettings ? checkBook : checkProject)(path, (target) => {
    // 地圖可能來自別人，不能讓它讀到資料夾外面的檔案
    const source = files.get(target) ?? (isOutside(target) ? undefined : read(target))
    if (source !== undefined) files.set(target, source)
    return source
  })
  const outside = findOutside(files)
  if (outside.length !== 0) return { ok: false, diagnostics: outside }
  if (!result.ok) return { ok: false, diagnostics: result.diagnostics }

  const { given, diagnostics } = readMarks(files)
  diagnostics.push(...findPlayerNames(result.declarations))
  if (diagnostics.length !== 0) return { ok: false, diagnostics }

  const plain = new Map([...files].map(([file, source]) => [file, toPlain(file, source)]))
  const sourceOf = ({ file, range }: Declaration) => plain.get(file)!.slice(range.from, range.to)
  const isTheorem = ({ kind }: Declaration) => kind === 'theorem'
  const chapters = findChapters(files)
  const basics = result.declarations.filter((declaration) => !isTheorem(declaration))
    .map((declaration): Basic => ({ name: declaration.name!, kind: declaration.kind, source: sourceOf(declaration) }))
  return {
    ok: true,
    map: {
      basics,
      base: basics.map(({ source }) => `${source}\n`).join(''),
      macros: isSettings ? readMacros(files.get(path)!) : {},
      theorems: new Map(result.declarations.filter(isTheorem).map((declaration) => {
        // 書通過了檢查，所以一定有名稱和完整的敘述
        const { file, range, derived } = declaration
        const name = declaration.name!
        const statement = declaration.statement!
        const source = sourceOf(declaration)
        const proof = proofRange(source)
        return [name, {
          name,
          file,
          range,
          chapter: chapters.get(file) ?? file,
          given: derived !== undefined || given.has(positionKey(file, range.from)),
          source,
          proof: proof && { from: range.from + proof.from, to: range.from + proof.to },
          statement,
        }]
      })),
      path,
      files,
    },
  }
}

/** 每個檔案由哪個章節檔 include。書通過了檢查，所以最多一個。 */
function findChapters(files: ReadonlyMap<string, string>): Map<string, string> {
  return new Map([...files].filter(([file]) => !isBookSettings(file)).flatMap(([file, source]) =>
    fileLinks(file, source).flatMap(({ kind, path }) => (kind === 'include' && path !== undefined ? [[path, file] as const] : []))))
}

/** 書通過了檢查，所以一定是合法的 JSON。開頭可能有 BOM，核心也接受。 */
function readMacros(settings: string): unknown {
  return (JSON.parse(settings.replace(/^\uFEFF/, '')) as { macros?: unknown }).macros ?? {}
}

/**
 * 找出 "// @given" 標記的宣告。只看宣告之間的註解，證明裡的不算。
 * 核心不認得標記，所以拼錯和放錯位置都要在這裡回報，否則作者不會發現。
 */
function readMarks(files: ReadonlyMap<string, string>): { given: ReadonlySet<string>; diagnostics: Diagnostic[] } {
  const given = new Set<string>()
  const diagnostics: Diagnostic[] = []
  for (const [file, source] of files) {
    if (isBookSettings(file)) continue
    const plain = toPlain(file, source)
    const comments = syntaxTree(file, source).topNode.getChildren('Program').flatMap((program) => program.getChildren('Comment'))
    for (const comment of comments) {
      const { from, to } = comment
      const [, mark, rest] = /^\/\/\s*@(\S+)\s*(.*?)\s*$/.exec(source.slice(from, to)) ?? []
      // "// @syl 的推論" 之類的說明不是標記
      if (mark === undefined || (mark !== 'given' && rest !== '')) continue
      const report = (message: string) => void diagnostics.push({ file, code: 'MAP_MARK', message, range: { from, to } })

      let next = comment.nextSibling
      while (next?.name === 'Comment') next = next.nextSibling
      const target = next?.firstChild
      if (mark !== 'given') report(`unknown mark "@${mark}"`)
      else if (rest !== '') report(`unexpected "${rest}" after "@given"`)
      else if (plain.slice(plain.lastIndexOf('\n', from - 1) + 1, from).trim() !== '') report('"@given" must be on its own line')
      else if (target?.name !== 'TheoremDef' && target?.name !== 'DeriveDef') report('"@given" must come right before a theorem')
      else given.add(positionKey(file, target.from))
    }
  }
  return { given, diagnostics }
}

function positionKey(file: string, from: number): string {
  return `${from} ${file}`
}

/** path 要是正規化後的。 */
export function isOutside(path: string): boolean {
  return /^(\/|\.\.\/)/.test(path)
}

/** 存檔裡有地圖的副本，所以地圖不能用到資料夾外面的檔案。 */
function findOutside(files: ReadonlyMap<string, string>): Diagnostic[] {
  return [...files].flatMap(([file, source]) => {
    const links = isBookSettings(file) ? [{ path: bookEntry(file, source), range: { from: 0, to: 0 } }] : fileLinks(file, source)
    return links.flatMap(({ path, range }) => path !== undefined && isOutside(path)
      ? [{ file, code: 'MAP_OUTSIDE', message: `"${path}" is outside the folder of the map`, range }]
      : [])
  })
}

function findPlayerNames(declarations: readonly Declaration[]): Diagnostic[] {
  return declarations.flatMap(({ file, name, nameRange }) => name?.startsWith(PLAYER_PREFIX)
    ? [{ file, code: 'MAP_NAME', message: `"${name}" cannot be used in a map, because names starting with "${PLAYER_PREFIX}" belong to the player`, range: nameRange! }]
    : [])
}
