import { codeBlocks, type CheckResult, type Declaration, type Diagnostic, type Inline, type LineDetail } from 'mmv3'
import type { GameMap } from './map.ts'
import { submit, type Session, type SubmitResult } from './session.ts'
import { blank, blankRange, contains, findNamed, isSameSource, nameKind, toPlain, writeStatement } from './source.ts'
import { bookFiles, checkFiles, joinSources, type Entry, type Verdict } from './submit.ts'

// 現在提交的話會怎樣，規則見 docs/plan.md 的「預覽」

/** unproved 是地圖的定理，還沒證明，也不在草稿裡，只有說明文字能提到。 */
export type State = Verdict['state'] | { kind: 'unproved' }

/** 前三個和 mmv3-view 的 Check 相同，可以直接交給它顯示。 */
export interface Preview {
  entry: string
  /** 能打開的檔案，包含草稿自己。有宣告找不到檔案時，還有 ELSEWHERE。 */
  sources: ReadonlyMap<string, string>
  result: CheckResult
  /** 現在提交的結果。是否通過和錯誤都以它為準，result 只多了怎麼顯示。 */
  submission: SubmitResult
  /** result 裡每個宣告的狀態。 */
  stateOf(declaration: Pick<Declaration, 'file' | 'range'>): State | undefined
}

export interface PreviewOptions {
  /** 其他能打開的檔案，內容是打開時會看到的。用來找出每個宣告在哪裡。 */
  files?: ReadonlyMap<string, string>
  /** 地圖裡只能閱讀的檔案，不會提交，所以可以有 include 和 import。 */
  readOnly?: boolean
}

/** 找不到檔案的宣告放在這裡，例如玩家提交之後就刪掉了。以 / 開頭，才不會和地圖的檔案同名。 */
export const ELSEWHERE = '/environment.mmv3'

export function preview(session: Session, path: string, source: string, { files = new Map(), readOnly = false }: PreviewOptions = {}): Preview {
  const submission = submit(session, path, source)
  const errors = readOnly ? submission.diagnostics.filter(({ code }) => code !== 'GAME_IMPORT') : submission.diagnostics
  const parts = arrange(session.map, submission, path, source)
  // 只能檢查一次，因為公式的顯示方式只認得同一次檢查的 symbol
  const book = bookFiles(session.map, [], [...parts].map(([path, { source }]) => [path, source]))
  const checked = checkFiles(book)
  const kindOf = ({ file }: { file: string }) => parts.get(file)?.kind ?? 'known'
  const declared = (kind: PartKind) => checked.declarations.filter((declaration) => kindOf(declaration) === kind)
  const goals = declared('goals')
  const others = new Map([...declared('known'), ...goals].map((declaration) => [nameKey(declaration.kind, declaration.name), declaration]))

  // 虛擬的書裡的位置對玩家沒有意義，所以每個宣告都換成真正的位置
  const shown = new Map<Declaration, Shown>()
  const own = new Map<string, Shown>()
  for (const declaration of declared('draft')) {
    const { derived } = declaration
    const key = nameKey(declaration.kind, declaration.name)
    const verdict = submission.verdicts.find(({ range }) => range.from === declaration.range.from)
    if (!verdict) continue
    const { range, state } = verdict
    // 核心不提供重複的 type、symbol 和 derive 的內容，還不能使用的 derive 也是，所以用 environment 或地圖裡相同的那一個
    const same = ['basic', 'accepted', 'proved', 'locked'].includes(state.kind) ? others.get(key) : undefined
    const { type = same?.type, symbol = same?.symbol } = declaration
    const statement = derived && same ? { ...same.statement!, proof: same.statement!.proof.map((line) => ({ ...line, range })) } : declaration.statement
    // 這些都沒有要檢查的證明，所以只顯示敘述
    const isHidden = ['unwritten', 'proved', 'locked'].includes(state.kind)
    const found: Shown = {
      state,
      declaration: {
        ...declaration, file: path, range, ok: ['basic', 'accepted', 'ready'].includes(state.kind),
        ...(type && { type }), ...(symbol && { symbol }),
        ...(statement && { statement: { ...statement, proof: isHidden ? [] : statement.proof.map((line) => explainLine(line, errors)) } }),
      },
    }
    shown.set(declaration, found)
    if (!own.has(key) || found.declaration.ok) own.set(key, found)
  }

  const places = new Places(files, path)
  for (const [key, declaration] of others) {
    const { kind, name, statement, file, range, nameRange } = declaration
    const isGoal = kindOf(declaration) === 'goals'
    // 草稿裡的內容相同時，只顯示草稿的。否則兩個都要，因為能引用的仍然是原本的
    const mine = own.get(key)
    if (mine && (isGoal || mine.declaration.ok)) {
      shown.set(declaration, mine)
      continue
    }
    const text = isGoal ? `theorem ${writeStatement(name!, statement!)}: by {\n  qed: ;\n}` : book.get(file)!.slice(range.from, range.to)
    const place = places.find(kind, name!, text, isGoal ? 'theorem '.length : nameRange!.from - range.from)
    shown.set(declaration, isGoal
      ? { state: { kind: 'unproved' }, declaration: { ...declaration, ...place, kind: 'theorem', ok: false } }
      : { state: { kind: 'accepted' }, declaration: { ...declaration, ...place } })
  }

  // 列表從最後面開始顯示，所以還沒證明的放在最前面
  const declarations = [...goals, ...checked.declarations.filter((declaration) => kindOf(declaration) !== 'goals')].flatMap((from) => {
    const found = shown.get(from)?.declaration
    return found && (kindOf(from) === 'draft' || found.file !== path) ? [found] : []
  })
  const states = new Map([...shown.values()].map(({ declaration, state }) => [positionKey(declaration), state]))
  // 不再成立的宣告不是提交的錯誤，所以原因要從書裡找
  const waiting = submission.verdicts.filter(({ state }) => state.kind === 'waiting')
  const diagnostics = [
    ...errors.map(explainCite),
    ...checked.diagnostics.filter((error) => kindOf(error) === 'prose' || (kindOf(error) === 'draft' && waiting.some(({ range }) => contains(range, error.range)))),
  ].map((error) => ({ ...error, file: path })).sort((a, b) => a.range.from - b.range.from)
  const visible = new Set([path, ...declarations.map(({ file }) => file)])

  return {
    entry: path,
    sources: new Map([...places.files, [path, source]]),
    result: {
      ...checked,
      ok: diagnostics.length === 0,
      declarations,
      inlines: checked.inlines.map((inline): Inline => (inline.kind === 'cite'
        ? { ...inline, file: path, statement: inline.statement && shown.get(inline.statement)?.declaration }
        : { ...inline, file: path })),
      diagnostics,
      visibleFiles: (file) => (file === path ? visible : undefined),
    },
    submission,
    stateOf: (declaration) => states.get(positionKey(declaration)),
  }
}

/** 一個宣告給玩家看的樣子。 */
interface Shown {
  declaration: Declaration
  state: State
}

/**
 * 虛擬的書裡，一個檔案是什麼。known 是 environment，draft 是草稿的一段，位置和原檔相同，
 * goals 是還沒證明的定理，寫成 axiom，prose 是草稿的說明文字。
 */
type PartKind = 'known' | 'draft' | 'goals' | 'prose'

/** 檔名到內容，依順序。 */
type Parts = ReadonlyMap<string, { kind: PartKind; source: string }>

/**
 * 依提交之後的順序排列。草稿在每個新加入的宣告後面切開，接著放之後才成立的。
 * 還沒證明的定理放在草稿後面，所以證明不能引用，說明文字可以。
 */
function arrange(map: GameMap, { session, verdicts }: SubmitResult, path: string, source: string): Parts {
  const parts = new Map<string, { kind: PartKind; source: string }>()
  const add = (kind: PartKind, source: string) => {
    if (source.trim() !== '') parts.set(`${kind}-${parts.size}.mmv3${kind === 'prose' ? '.md' : ''}`, { kind, source })
  }
  const plain = toPlain(path, source)
  const empty = blank(plain)
  /** 不包含夾在裡面的其他宣告，和提交時看到的相同。 */
  const textOf = (verdict: Verdict) => verdicts.filter((inner) => inner !== verdict && contains(verdict.range, inner.range))
    .reduce((text, { range }) => blankRange(text, { from: range.from - verdict.range.from, to: range.to - verdict.range.from }), plain.slice(verdict.range.from, verdict.range.to))
  // 違反規則的不能放進書裡，否則引用它的也會通過
  const own = verdicts.filter(({ state }) => state.kind !== 'forbidden')
  let next = 0
  const addDraft = (end: number) => {
    let text = ''
    for (; next < end; next++) {
      const verdict = own[next]!
      const { range } = verdict
      // 語法有錯的可能影響後面的，所以分開
      if (range.from < text.length || own[next - 1]?.state.kind === 'failed') {
        add('draft', text)
        text = ''
      }
      text += empty.slice(text.length, range.from) + textOf(verdict)
    }
    add('draft', text)
  }

  const added = new Map(own.flatMap(({ name, state }, i) => (state.kind === 'ready' ? [[name, i] as const] : [])))
  let end = 0                 // 草稿要放到第幾個宣告，之後才放 known
  let known: Entry[] = []
  const addKnown = () => {
    add('known', joinSources(known))
    known = []
  }
  for (const entry of session.accepted) {
    const index = added.get(entry.name)
    if (index === undefined) {
      known.push(entry)
      continue
    }
    // 中間沒有別的宣告時，草稿不用切開
    if (known.length !== 0) {
      addDraft(end)
      addKnown()
    }
    end = index + 1
  }
  addDraft(end)
  addKnown()
  addDraft(own.length)

  const proved = new Set(session.accepted.map(({ name }) => name))
  add('goals', [...map.theorems.values()].filter(({ name }) => !proved.has(name)).map(({ name, statement }) => `axiom ${writeStatement(name, statement)};\n`).join(''))
  if (path.endsWith('.md')) add('prose', codeBlocks(path, source).flatMap(({ content }) => content).reduce(blankRange, source))
  return parts
}

/** 提交時不能引用的，在書裡可能找得到，例如敘述錯誤的定理。以提交的結果為準。 */
function explainLine(line: LineDetail, errors: readonly Diagnostic[]): LineDetail {
  const isUnknown = errors.some(({ code, range }) => code === 'UNKNOWN_STATEMENT' && contains(line.range, range))
  return isUnknown ? { ...line, subst: [], cited: undefined, checks: [], result: undefined } : line
}

/** 卡片只會說沒有這個定理，不列出訊息。有其他的原因時換一個代號，卡片才會列出來。 */
function explainCite(error: Diagnostic): Diagnostic {
  return error.code === 'UNKNOWN_STATEMENT' && !error.message.startsWith('unknown statement ') ? { ...error, code: 'GAME_CITE' } : error
}

type Place = Pick<Declaration, 'file' | 'range' | 'nameRange'>

/** 每個宣告在哪個檔案。 */
class Places {
  readonly files: Map<string, string>
  readonly #found = new Map<string, { place: Place; text: string }[]>()

  /** except 是草稿，它的內容正在改變，另外處理。 */
  constructor(files: ReadonlyMap<string, string>, except: string) {
    this.files = new Map([...files].filter(([file]) => file !== except))
    for (const [file, source] of this.files) {
      const plain = toPlain(file, source)
      for (const { kind, name, range, nameRange } of findNamed(plain)) {
        const key = `${kind} ${name}`
        const found = { place: { file, range, nameRange }, text: plain.slice(range.from, range.to) }
        const list = this.#found.get(key)
        if (list) list.push(found)
        else this.#found.set(key, [found])
      }
    }
  }

  /** 有很多個時選內容和 text 相同的，例如玩家在自己的檔案裡證明，地圖的檔案還是空的。nameFrom 是名稱在 text 裡的位置。 */
  find(kind: Declaration['kind'], name: string, text: string, nameFrom: number): Place {
    const found = this.#found.get(nameKey(kind, name)) ?? []
    const same = found.length > 1 ? found.find((place) => isSameSource(place.text, text)) : undefined
    return (same ?? found[0])?.place ?? this.#append(name, text, nameFrom)
  }

  #append(name: string, text: string, nameFrom: number): Place {
    const before = this.files.get(ELSEWHERE) ?? ''
    const from = before.length + (before === '' ? 0 : 1)
    this.files.set(ELSEWHERE, `${before}${before === '' ? '' : '\n'}${text}\n`)
    return { file: ELSEWHERE, range: { from, to: from + text.length }, nameRange: { from: from + nameFrom, to: from + nameFrom + name.length } }
  }
}

function nameKey(kind: Declaration['kind'], name: string | undefined): string {
  return `${nameKind(kind)} ${name}`
}

function positionKey({ file, range }: Pick<Declaration, 'file' | 'range'>): string {
  return `${range.from} ${file}`
}
