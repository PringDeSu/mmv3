import { check, checkBook, syntaxTree, type CheckResult, type Declaration, type Diagnostic, type Range } from 'mmv3'
import { PLAYER_PREFIX, type GameMap, type MapTheorem } from './map.ts'
import { blankRange, contains, isSameSource, isUnwritten, proofRange, toPlain } from './source.ts'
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
export const PENDING = 'pending.mmv3'

export function bookFiles(map: GameMap, accepted: readonly Entry[], drafts: Iterable<readonly [path: string, source: string]> = []): Map<string, string> {
  const parts = new Map([[BASE, map.base], [ACCEPTED, joinSources(accepted)], ...drafts])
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

/** 地圖附的證明，但是引用的定理還沒證明。 */
export interface Locked {
  name: string
  needs: string[]
}

/** 草稿裡一個宣告的結果。 */
export interface Verdict {
  name: string | undefined    // 語法有錯時可能沒有
  range: Range
  state:
    | { kind: 'basic' }                               // 和地圖的 type、symbol 或 axiom 相同，不用提交
    | { kind: 'accepted' }                            // 和 environment 裡的相同
    | { kind: 'ready'; replaces: boolean }            // 可以加入。replaces 代表換掉原本的
    | { kind: 'unwritten' }                           // 還沒寫證明
    | { kind: 'proved' }                              // 已經用別的證明加入了。這裡是空的，或是地圖附的，不會換掉它
    | { kind: 'locked'; needs: readonly string[] }    // 地圖附的證明，要先證明 needs
    | { kind: 'waiting' }                             // 已經加入，但是這次的替換會讓它不再成立
    | { kind: 'failed' }
    | { kind: 'forbidden' }                           // 違反規則，內容有沒有錯都不重要。也可能是打錯字留下的碎片
}

export interface Acceptance {
  accepted: Entry[]           // 新的 environment
  added: string[]             // 新接受的，依接受的順序
  replaced: string[]          // 原本就有，換成新的內容
  waiting: Entry[]            // 因為替換而不再成立的
  skipped: string[]           // 內容和已接受的完全相同
  unwritten: string[]         // 還沒開始寫證明
  locked: Locked[]
  /** 每個宣告的結果，依位置。語法有錯的宣告，範圍可能包含別的宣告。 */
  verdicts: Verdict[]
  diagnostics: Diagnostic[]   // 沒有接受的原因，位置是在 source 裡的位置
  /** unwritten 和 locked 原本的錯誤。玩家沒有做錯，但是存檔裡不能有。 */
  quiet: Diagnostic[]
}

type Problem = Omit<Diagnostic, 'file'>

/** 哪些宣告可以依序加進 environment。每個宣告各自決定，和 .mmv3 檔案一樣只能引用前面的。 */
export function accept(map: GameMap, accepted: readonly Entry[], path: string, source: string): Acceptance {
  const { draft: whole, diagnostics: links } = toDraft(path, source)
  const known = new Map(accepted.map((entry) => [entry.name, entry]))
  const { draft, skipped, changes, verdicts } = dropKnown(map, known, whole)

  // 替換的宣告沒通過時，原本的要留著，所以拿掉它再重新開始
  const refused: Diagnostic[] = []
  let left = draft
  for (;;) {
    const attempt = tryDraft(map, accepted, path, left, changes)
    if (attempt.refused) {
      const { verdict, diagnostics } = attempt.refused
      refused.push(...diagnostics)
      verdicts.push(verdict)
      left = blankRange(left, verdict.range)
      changes.splice(changes.findIndex(({ range }) => range === verdict.range), 1)
      continue
    }
    const { entries, ranges, ...result } = attempt
    const ready = [...ranges].map(([name, range]): Verdict => ({ name, range, state: { kind: 'ready', replaces: known.has(name) } }))
    return {
      ...result,
      accepted: entries,
      added: result.added.filter((name) => !known.has(name)),
      replaced: result.added.filter((name) => known.has(name)),
      skipped,
      verdicts: [...verdicts, ...ready, ...result.verdicts].sort((a, b) => a.range.from - b.range.from),
      diagnostics: [...links, ...refused, ...result.diagnostics].sort((a, b) => a.range.from - b.range.from),
    }
  }
}

/** Environment 只有一個，所以不需要 include 和 import。留著的話，核心會把整份草稿當成章節檔。 */
function toDraft(path: string, source: string): { draft: string; diagnostics: Diagnostic[] } {
  const plain = toPlain(path, source)
  const programs = syntaxTree('draft.mmv3', plain).topNode.getChildren('Program')
  const links = programs.flatMap((program) => [...program.getChildren('IncludeDef'), ...program.getChildren('ImportDef')]).map(({ from, to }) => ({ from, to }))
  return {
    draft: links.reduce(blankRange, plain),
    diagnostics: links.map((range) => ({ file: path, code: 'GAME_IMPORT', message: 'include and import are not needed here, because everything accepted can be used', range })),
  }
}

/** 一個已接受的宣告要換成新的內容。range 是新的內容在草稿裡的位置。 */
interface Change {
  name: string
  range: Range
}

/** 拿掉不用處理的宣告，它們的內容都已經在 environment 裡。剩下的同名宣告就是要替換的。 */
function dropKnown(map: GameMap, known: ReadonlyMap<string, Entry>, draft: string): { draft: string; skipped: string[]; changes: Change[]; verdicts: Verdict[] } {
  const skipped: string[] = []
  const changes = new Map<string, Change>()
  const verdicts: Verdict[] = []
  for (const { name, kind, range } of check(draft).declarations) {
    if (name === undefined) continue
    const text = draft.slice(range.from, range.to)
    const entry = known.get(name)
    if (map.basics.some((basic) => basic.name === name && basic.kind === kind && isSameSource(basic.source, text))) {
      verdicts.push({ name, range, state: { kind: 'basic' } })
    } else if (entry) {
      // 已經證明的定理，不會因為檔案裡還是空的，或是地圖附的證明，就換掉玩家的
      const isSame = isSameSource(entry.source, text)
      const given = isGiven(map.theorems.get(name), text)
      if (isSame || given) skipped.push(name)
      if (isSame || given || isUnwritten(text)) verdicts.push({ name, range, state: { kind: isSame ? 'accepted' : 'proved' } })
      else if (entry.kind === kind && !changes.has(name)) changes.set(name, { name, range })
    }
  }
  // 同一份草稿裡有原本的，又有不同的，就是重複宣告，不是替換
  return {
    draft: verdicts.map(({ range }) => range).reduce(blankRange, draft),
    skipped, verdicts,
    changes: [...changes.values()].filter(({ name }) => !skipped.includes(name)),
  }
}

/** 草稿的一段，後面接著依賴 change 的宣告。最後一段沒有 change。 */
interface Section {
  path: string
  source: string
  change?: Change
  dependents: Entry[]
  dependentsPath: string
}

/**
 * 把草稿分成很多段，每段到一個要替換的宣告為止。依賴它的宣告移到它的後面，其他的都在草稿前面，
 * 所以新的證明可以引用所有不依賴它的宣告，也不可能循環。
 */
function toSections(map: GameMap, accepted: readonly Entry[], draft: string, changes: readonly Change[]): { independent: Entry[]; sections: Section[] } {
  if (changes.length === 0) return { independent: [...accepted], sections: [{ path: 'draft.mmv3', source: draft, dependents: [], dependentsPath: 'dependents.mmv3' }] }
  // 每個宣告依賴的最後一個 change，直接或間接都算。Accepted 依順序排列，所以只會依賴前面的
  const last = new Map<string, number>()
  const changed = new Map(changes.map(({ name }, i) => [name, i]))
  const theorems = new Set(accepted.filter(({ kind }) => kind === 'theorem').map(({ name }) => name))
  for (const entry of accepted) {
    const used = usedNames(map, entry, theorems).map((name) => last.get(name) ?? -1)
    last.set(entry.name, changed.get(entry.name) ?? used.reduce((a, b) => Math.max(a, b), -1))
  }
  const dependsOn = (index: number) => accepted.filter(({ name }) => last.get(name) === index && !changed.has(name))
  const ends = [...changes.map(({ range }) => range.to), draft.length]
  const sections = ends.map((end, i): Section => ({
    path: `draft-${i}.mmv3`,
    source: blankRange(blankRange(draft, { from: 0, to: ends[i - 1] ?? 0 }), { from: end, to: draft.length }),
    change: changes[i],
    dependents: dependsOn(i),
    dependentsPath: `dependents-${i}.mmv3`,
  }))
  return { independent: dependsOn(-1), sections }
}

/** 原始碼直接用到的名稱。定理和其他宣告可以同名，所以要分開。 */
function usedNames(map: GameMap, { name, source, given }: Entry, theorems: ReadonlySet<string>): string[] {
  // Macro 會引用設定檔裡的定理，原始碼看不出來
  const names = given ? citesOf(map.theorems.get(name)!) : []
  syntaxTree('entry.mmv3', source).iterate({
    enter: ({ name: node, from, to }) => {
      if (!['Cite', 'Symbol', 'Var', 'Type', 'Parameter'].includes(node)) return
      const used = source.slice(from, to)
      if ((node === 'Cite') === theorems.has(used)) names.push(used)
    },
  })
  return names
}

/** ranges 是接受的宣告在草稿裡的位置，verdicts 是其他的。 */
type Attempt = Pick<Acceptance, 'added' | 'waiting' | 'unwritten' | 'locked' | 'verdicts' | 'diagnostics' | 'quiet'> & { entries: Entry[]; ranges: Map<string, Range>; refused?: undefined }
interface RefusedChange {
  refused: { verdict: Verdict; diagnostics: Diagnostic[] }
}

/** changes 裡的宣告有任何一個沒通過時，只回傳第一個，因為後面的可能是由它引起的。 */
function tryDraft(map: GameMap, accepted: readonly Entry[], path: string, draft: string, changes: readonly Change[]): Attempt | RefusedChange {
  const { sections, ...parts } = toSections(map, accepted, draft, changes)
  let { independent } = parts
  const diagnostics = new Map<string, Diagnostic>()
  const quiet: Diagnostic[] = []
  const unwritten: string[] = []
  const locked: Locked[] = []
  const verdicts: Verdict[] = []
  const waiting: Entry[] = []
  const rejected = new Set<string>()
  const dependsOn = new Map(sections.flatMap(({ dependents, change }) => dependents.map(({ name }) => [name, change!.name] as const)))
  let declared = new Set<string | undefined>()

  const explain = ({ code, message, range }: Problem): Diagnostic => {
    const name = draft.slice(range.from, range.to)
    const isUnknown = code.startsWith('UNKNOWN_')
    // 寫在草稿裡的，核心會說明是有錯還是順序不對
    const text = isUnknown && dependsOn.has(name) ? `"${name}" cannot be used here, because it depends on the new "${dependsOn.get(name)}"`
      : isUnknown && rejected.has(name) ? `"${name}" cannot be used, because it was not accepted`
      : code === 'UNKNOWN_STATEMENT' && map.theorems.has(name) && (!declared.has(name) || isUnfinished(name)) ? `"${name}" has not been proved yet`
      : message.replaceAll(/"draft(-\d+)?\.mmv3"/g, `"${path}"`)
    return { file: path, code, message: text, range }
  }
  const isUnfinished = (name: string) => unwritten.includes(name) || locked.some((theorem) => theorem.name === name)

  // 不能接受的宣告也可能通過核心的檢查，例如 axiom，這時引用它的也會通過。
  // 所以拿掉之後要重新檢查，直到剩下的全部都能接受。每次至少少一個，一定會結束
  for (;;) {
    const files = sections.flatMap(({ path, source, dependents, dependentsPath }) => [[path, source], [dependentsPath, joinSources(dependents)]] as const)
    const result = checkFiles(bookFiles(map, independent, files))
    const inSection = ({ file }: { file: string }) => sections.some(({ path }) => path === file)
    const declarations = result.declarations.filter(inSection)
    const errors = result.diagnostics.filter(inSection)
    declared = new Set(declarations.map(({ name }) => name))
    const entries = new Map<string, Entry>()
    const ranges = new Map<string, Range>()
    const removed: { name: string | undefined; range: Range }[] = []

    const report = (problem: Problem) => {
      const { code, range } = problem
      diagnostics.set(`${range.from} ${range.to} ${code}`, explain(problem))
    }
    for (const error of errors) if (!declarations.some(({ range }) => contains(range, error.range))) report(error)
    for (const declaration of declarations) {
      const { name, kind, range, nameRange, ok } = declaration
      const text = draft.slice(range.from, range.to)
      const theorem = name === undefined ? undefined : map.theorems.get(name)
      const given = isGiven(theorem, text)
      const broken = findViolation(declaration, map, given)
      const inside = errors.filter((error) => contains(range, error.range))
      const empty = isUnwritten(text) ? proofRange(text) : undefined
      const isNoticed = (problem: Problem) => !empty || problem.range.from < range.from + empty.from
      // 規則不允許的宣告，內容有沒有錯都不重要。但是語法有錯時，名稱可能只是碎片，例如 theorem 打錯字
      const isFragment = broken?.code === 'GAME_NAME' && inside.some((problem) => problem.code === 'SYNTAX_ERROR' && isNoticed(problem))
      const problems: Problem[] = broken && !isFragment ? [{ ...broken, range: nameRange ?? range }] : inside
      if (!broken && theorem && !problems.some((problem) => problem.code === 'SYNTAX_ERROR' && isNoticed(problem)) && isComplete(declaration)) {
        const mismatch = compareStatement(declaration.statement!, theorem.statement)
        if (mismatch) problems.push({ ...mismatch, range: nameRange! })
      }
      const change = changes.find((change) => change.range.from === range.from)
      const isKnown = (name: string) => entries.has(name) || accepted.some((entry) => entry.name === name)
      // 核心允許不同種類的宣告同名，但是玩家只用名稱指定要移除哪一個
      if (ok && problems.length === 0 && !change && isKnown(name!)) {
        problems.push({ code: 'DUPLICATE_NAME', message: `"${name}" is already declared`, range: nameRange! })
      }
      if (ok && problems.length === 0) {
        entries.set(name!, { name: name!, kind, source: text, given })
        ranges.set(name!, range)
        continue
      }

      let state: Verdict['state'] = { kind: broken ? 'forbidden' : 'failed' }
      if (change) return { refused: { verdict: { name, range: change.range, state }, diagnostics: problems.map(explain) } }
      const needs = given ? citesOf(theorem!).filter((cite) => map.theorems.has(cite) && !isKnown(cite)) : []
      if (needs.length !== 0) {
        locked.push({ name: name!, needs })
        state = { kind: 'locked', needs }
      } else if (empty && !problems.some(isNoticed)) {
        unwritten.push(name!)
        state = { kind: 'unwritten' }
      } else {
        problems.filter(isNoticed).forEach(report)
      }
      verdicts.push({ name, range, state })
      if (isUnfinished(name!)) quiet.push(...problems.map(explain))
      removed.push({ name, range })
    }

    // 由核心決定，所以不依賴的宣告也要看，萬一 usedNames 漏掉了什麼，也不會留下不成立的
    const isOld = (file: string) => file === ACCEPTED || sections.some(({ dependentsPath }) => dependentsPath === file)
    const failed = new Set(result.declarations.filter(({ file, ok }) => !ok && isOld(file)).map(({ name }) => name))
    if (removed.length === 0 && failed.size === 0) {
      return {
        entries: [...independent, ...sections.flatMap(({ path, dependents }) => [
          ...declarations.filter(({ file }) => file === path).map(({ name }) => entries.get(name!)!),
          ...dependents,
        ])],
        added: [...entries.keys()], ranges, waiting, unwritten, locked, verdicts, diagnostics: [...diagnostics.values()], quiet,
      }
    }
    waiting.push(...independent.filter(({ name }) => failed.has(name)))
    independent = independent.filter(({ name }) => !failed.has(name))
    for (const section of sections) {
      waiting.push(...section.dependents.filter(({ name }) => failed.has(name)))
      section.dependents = section.dependents.filter(({ name }) => !failed.has(name))
      section.source = removed.reduce((source, { range }) => blankRange(source, range), section.source)
    }
    for (const { name } of removed) if (name !== undefined && !entries.has(name) && !isUnfinished(name)) rejected.add(name)
  }
}

/** 不用看內容就能決定的規則。 */
function findViolation({ name, kind, derived }: Declaration, map: GameMap, given: boolean): Omit<Problem, 'range'> | undefined {
  if (kind === 'axiom') return { code: 'GAME_AXIOM', message: 'only the map can declare axioms' }
  if (name === undefined) return undefined      // 語法有錯，由核心回報
  if (derived && !given) return { code: 'GAME_DERIVE', message: 'only the map can use derive; write the proof yourself' }
  if (!name.startsWith(PLAYER_PREFIX) && !(kind === 'theorem' && map.theorems.has(name))) {
    const isBasic = map.basics.some((basic) => basic.name === name && basic.kind === kind)
    return {
      code: 'GAME_NAME',
      message: isBasic ? `"${name}" belongs to the map, so it cannot be changed`
        : `"${name}" is not a theorem of the map; your own names must start with "${PLAYER_PREFIX}"`,
    }
  }
  return undefined
}

/** 和地圖附的證明完全相同。 */
export function isGiven(theorem: MapTheorem | undefined, source: string): boolean {
  return theorem !== undefined && theorem.given && isSameSource(theorem.source, source)
}

function citesOf({ statement }: MapTheorem): string[] {
  return [...new Set(statement.proof.map(({ cite }) => cite!))]
}

/** 從空的 environment 依序重新加入所有的宣告。waiting 是不成立的，維持原本的順序。 */
export function rebuild(map: GameMap, entries: readonly Entry[]): { accepted: Entry[]; waiting: Entry[] } {
  const { accepted } = accept(map, [], ACCEPTED, joinSources(entries))
  const names = new Set(namesOf(accepted))
  return { accepted, waiting: entries.filter(({ name }) => !names.has(name)) }
}

export function namesOf(entries: readonly Entry[]): string[] {
  return entries.map(({ name }) => name)
}

function isComplete({ statement }: Declaration): boolean {
  return statement !== undefined && statement.concl !== undefined && statement.hyps.every((hyp) => hyp !== undefined)
}
