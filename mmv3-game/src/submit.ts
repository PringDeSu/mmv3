import { checkBook, syntaxTree, type CheckResult, type Declaration, type Diagnostic, type Range } from 'mmv3'
import { PLAYER_PREFIX, type GameMap } from './map.ts'
import { blank, toPlain } from './source.ts'
import { compareStatement } from './statement.ts'

// 決定玩家的宣告能不能進入 environment，規則見 docs/plan.md 的「玩家的宣告」和「提交」

/** Environment 裡的一個宣告。type、變數和 symbol 也算，但地圖的基礎不在這裡。 */
export interface Entry {
  name: string
  kind: Declaration['kind']
  source: string
  /** 使用地圖附的證明，而不是玩家自己的。 */
  given: boolean
}

/** 一本虛擬的書：地圖的基礎、已接受的宣告，以及這次提交的草稿。 */
const SETTINGS = 'book.settings.json'
const BOOK = 'book.mmv3'
const BASE = 'base.mmv3'
export const ACCEPTED = 'accepted.mmv3'
const DRAFT = 'draft.mmv3'

export function bookFiles(map: GameMap, accepted: readonly Entry[], draft?: string): Map<string, string> {
  const parts = new Map([[BASE, map.base], [ACCEPTED, joinSources(accepted)]])
  if (draft !== undefined) parts.set(DRAFT, draft)
  return new Map([
    [SETTINGS, `${JSON.stringify({ entry: `./${BOOK}`, macros: map.macros }, null, 2)}\n`],
    [BOOK, [...parts.keys()].map((path) => `include "./${path}";\n`).join('')],
    ...parts,
  ])
}

export function checkFiles(files: ReadonlyMap<string, string>): CheckResult {
  return checkBook(SETTINGS, (path) => files.get(path))
}

export function joinSources(entries: readonly Pick<Entry, 'source'>[]): string {
  return entries.map(({ source }) => `${source}\n`).join('\n')
}

export interface Acceptance {
  entries: Entry[]            // 新接受的，依接受的順序
  skipped: string[]           // 內容和已接受的完全相同
  diagnostics: Diagnostic[]   // 沒有接受的原因，位置是在 source 裡的位置
}

type Problem = Omit<Diagnostic, 'file'>

/** Environment 只有一個，所以不需要 include 和 import。留著的話，核心會把整份草稿當成章節檔。 */
function toDraft(path: string, source: string): { draft: string; diagnostics: Diagnostic[] } {
  const plain = toPlain(path, source)
  const programs = syntaxTree(DRAFT, plain).topNode.getChildren('Program')
  const links = programs.flatMap((program) => [...program.getChildren('IncludeDef'), ...program.getChildren('ImportDef')]).map(({ from, to }) => ({ from, to }))
  return {
    draft: links.reduce(blankRange, plain),
    diagnostics: links.map((range) => ({ file: path, code: 'GAME_IMPORT', message: 'include and import are not needed here, because everything accepted can be used', range })),
  }
}

/** 哪些宣告可以依序加在 accepted 後面。每個宣告各自決定，和 .mmv3 檔案一樣只能引用前面的。 */
export function accept(map: GameMap, accepted: readonly Entry[], path: string, source: string): Acceptance {
  const { draft: original, diagnostics: links } = toDraft(path, source)
  const known = new Map(accepted.map((entry) => [entry.name, entry]))
  const rejected = new Set<string>()
  const skipped: string[] = []
  const diagnostics = new Map<string, Diagnostic>()
  let draft = original
  let declared = new Set<string | undefined>()

  const report = ({ code, message, range }: Problem) => {
    const name = draft.slice(range.from, range.to)
    // 寫在草稿裡的，核心會說明是有錯還是順序不對
    const text = code.startsWith('UNKNOWN_') && rejected.has(name) ? `"${name}" cannot be used, because it was not accepted`
      : code === 'UNKNOWN_STATEMENT' && map.theorems.has(name) && !declared.has(name) ? `"${name}" has not been proved yet`
      : message.replaceAll(`"${DRAFT}"`, `"${path}"`)
    diagnostics.set(`${range.from} ${range.to} ${code}`, { file: path, code, message: text, range })
  }

  // 不能接受的宣告也可能通過核心的檢查，例如 axiom，這時引用它的也會通過。
  // 所以拿掉之後要重新檢查，直到剩下的全部都能接受。每次至少少一個，一定會結束
  for (;;) {
    const result = checkFiles(bookFiles(map, accepted, draft))
    const declarations = result.declarations.filter(({ file }) => file === DRAFT)
    const errors = result.diagnostics.filter(({ file }) => file === DRAFT)
    declared = new Set(declarations.map(({ name }) => name))
    const entries = new Map<string, Entry>()
    const removed: { name: string | undefined; range: Range }[] = []

    for (const error of errors) if (!declarations.some(({ range }) => contains(range, error.range))) report(error)
    for (const declaration of declarations) {
      const { name, kind, range, nameRange, ok } = declaration
      const text = draft.slice(range.from, range.to)
      if (name !== undefined && known.get(name)?.source === text) {
        skipped.push(name)
        removed.push({ name: undefined, range })
        continue
      }
      const theorem = name === undefined ? undefined : map.theorems.get(name)
      const given = theorem !== undefined && theorem.given && theorem.source === text
      const broken = findViolation(declaration, map, known, given)
      // 規則不允許的宣告，內容有沒有錯都不重要
      const problems: Problem[] = broken ? [{ ...broken, range: nameRange ?? range }] : errors.filter((error) => contains(range, error.range))
      if (!broken && theorem && !problems.some(({ code }) => code === 'SYNTAX_ERROR') && isComplete(declaration)) {
        const mismatch = compareStatement(declaration.statement!, theorem.statement)
        if (mismatch) problems.push({ ...mismatch, range: nameRange! })
      }
      // 核心允許不同種類的宣告同名，但是玩家只用名稱指定要移除或替換哪一個
      if (ok && problems.length === 0 && entries.has(name!)) {
        problems.push({ code: 'DUPLICATE_NAME', message: `"${name}" is already declared`, range: nameRange! })
      }
      problems.forEach(report)
      if (ok && problems.length === 0) entries.set(name!, { name: name!, kind, source: text, given })
      else removed.push({ name, range })
    }

    if (removed.length === 0) {
      const all = [...links, ...diagnostics.values()].sort((a, b) => a.range.from - b.range.from)
      return { entries: [...entries.values()], skipped, diagnostics: all }
    }
    for (const { name, range } of removed) {
      draft = blankRange(draft, range)
      if (name !== undefined && !entries.has(name)) rejected.add(name)
    }
  }
}

/** 不用看內容就能決定的規則。 */
function findViolation({ name, kind, derived }: Declaration, map: GameMap, known: ReadonlyMap<string, Entry>, given: boolean): Omit<Problem, 'range'> | undefined {
  if (kind === 'axiom') return { code: 'GAME_AXIOM', message: 'only the map can declare axioms' }
  if (name === undefined) return undefined      // 語法有錯，由核心回報
  if (known.has(name)) return { code: 'GAME_ACCEPTED', message: `"${name}" is already accepted with different content; remove or replace it first` }
  if (derived && !given) return { code: 'GAME_DERIVE', message: 'only the map can use derive; write the proof yourself' }
  if (!name.startsWith(PLAYER_PREFIX) && !(kind === 'theorem' && map.theorems.has(name))) {
    return { code: 'GAME_NAME', message: `"${name}" is not a theorem of the map; your own names must start with "${PLAYER_PREFIX}"` }
  }
  return undefined
}

function isComplete({ statement }: Declaration): boolean {
  return statement !== undefined && statement.concl !== undefined && statement.hyps.every((hyp) => hyp !== undefined)
}

function contains(outer: Range, inner: Range): boolean {
  return outer.from <= inner.from && inner.to <= outer.to
}

function blankRange(text: string, { from, to }: Range): string {
  return text.slice(0, from) + blank(text.slice(from, to)) + text.slice(to)
}
