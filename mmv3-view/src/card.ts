import { codeBlocks, fileLinks, toJson, type Diagnostic, type FileLink, type JsonDeclaration, type JsonLine, type JsonStatement, type JsonTerm, type Range } from 'mmv3'
import { lineLocator, visibleRange, type Check } from './checker.ts'
import { html, type Html } from './html.ts'
import { messages, type Language, type Messages } from './messages.ts'
import { PROVABLE, tex } from './tex.ts'

// 把 mmv3 區塊變成卡片，每個宣告一張。只產生 HTML，展開和收合用 <details>，不需要 script

/** 一個區塊的所有卡片。 */
export interface Card {
  line: number                // 區塊從第幾行開始，從 0 開始
  content: string             // 檢查時的內容，用來確認和預覽顯示的是同一個區塊
  html: string
}

const MAX_NAMES = 8           // 找不到引用的 statement 時，最多列出幾個開頭相同的名稱

// 這些錯誤由 toLine 用公式說明，不列出訊息
const EXPLAINED = new Set(['UNKNOWN_STATEMENT', 'SUBST_MISSING', 'ARG_COUNT', 'ARG_UNKNOWN', 'ARG_MISMATCH', 'CONCLUSION_MISMATCH'])
// 這些是整個證明的問題，位置剛好在某一行而已
const WHOLE = new Set(['SYNTAX_ERROR', 'QED_MISSING'])

interface Context {
  check: Check
  path: string
  diagnostics: readonly Diagnostic[]      // 這個檔案的錯誤
  lineOf: (offset: number) => number
  ids: Set<string>                        // 這個檔案已經用過的 id
  say: Messages
}

export function toCards(check: Check, path: string, language: Language): Card[] {
  const source = check.sources.get(path)
  if (source === undefined) return []
  const locate = lineLocator(source)
  const { result } = check
  const context: Context = {
    check, path,
    diagnostics: result.diagnostics.filter(({ file }) => file === path),
    lineOf: (offset) => locate(offset).line,
    ids: new Set(),
    say: messages[language],
  }
  const declarations = toJson({ ...result, declarations: result.declarations.filter(({ file }) => file === path) }).declarations
  const links = fileLinks(path, source)
  return codeBlocks(path, source).map(({ range, content }) => ({
    line: context.lineOf(range.from),
    content: content.map(({ from, to }) => source.slice(from, to)).join(''),
    html: toBlock(
      context, range,
      links.filter((link) => isInside(link.range, range)),
      declarations.filter((declaration) => isInside(declaration.range, range)),
    ).text,
  }))
}

/** include 和 import 一張，每個宣告各一張，最後是不屬於任何宣告的錯誤。 */
function toBlock(context: Context, range: Range, links: FileLink[], declarations: JsonDeclaration[]): Html {
  const { say } = context
  const source = context.check.sources.get(context.path)!
  const errors = new Map<JsonDeclaration | undefined, Html[]>()
  for (const { code, message, range: position } of context.diagnostics) {
    if (!isInside(position, range)) continue
    // 少了分號時，原本的位置在下一個宣告的開頭
    const visible = visibleRange(source, position)
    const owner = declarations.find((declaration) => isInside(visible, declaration.range))
    // 已經顯示在某一行證明裡
    if (!WHOLE.has(code) && owner?.statement?.proof.some((line) => isInside(position, line.range))) continue
    const list = errors.get(owner) ?? []
    list.push(html`<div class="mmv3-error">${say.errorAt(context.lineOf(visible.from) + 1, message)}</div>`)
    errors.set(owner, list)
  }
  const rest = errors.get(undefined)
  return html`${links.length !== 0 && html`<div class="mmv3-card">${links.map((link) => toLink(context, link))}</div>`
  }${group(declarations).map((item) => (Array.isArray(item)
    ? html`<div class="mmv3-simple">${item.map((declaration) => toSimple(context, declaration, errors.get(declaration)))}</div>`
    : toStatement(context, item, errors.get(item))))
  }${rest && html`<div class="mmv3-card">${rest}</div>`
  }${links.length === 0 && declarations.length === 0 && !rest && html`<div class="mmv3-card mmv3-note">${say.emptyBlock}</div>`}`
}

/** 連續的 type 和 symbol 放在一起，欄位才能對齊。 */
function group(declarations: JsonDeclaration[]): (JsonDeclaration | JsonDeclaration[])[] {
  const result: (JsonDeclaration | JsonDeclaration[])[] = []
  for (const declaration of declarations) {
    const last = result.at(-1)
    if (declaration.statement) result.push(declaration)
    else if (Array.isArray(last)) last.push(declaration)
    else result.push([declaration])
  }
  return result
}

function toLink({ check, path, lineOf, say }: Context, { kind, path: target, range }: FileLink): Html {
  const text = check.sources.get(path)!.slice(range.from, range.to)
  const found = target !== undefined && check.sources.has(target)
  const errors = found ? countErrors(check, target) : 0
  const href = encodeURI(text)
  return html`<div class="code-line" data-line="${lineOf(range.from)}"><span class="mmv3-kind">${kind}</span> ${
    found ? html`<a href="${href}" data-href="${href}">${text}</a> ${outcome(errors === 0, say)}${errors !== 0 && html` <span class="mmv3-error">${say.errors(errors)}</span>`}`
    : html`<code>${text}</code> ${outcome(false, say)} <span class="mmv3-error">${target === undefined ? say.invalidPath : say.unreadable}</span>`
  }</div>`
}

/** 這個檔案的錯誤數量，章節檔要加上它包含的所有檔案。 */
function countErrors({ sources, result }: Check, path: string): number {
  const files = new Set([path])
  // Set 在走訪途中加入的元素也會被走訪到
  for (const file of files) {
    for (const link of fileLinks(file, sources.get(file) ?? '')) if (link.kind === 'include' && link.path !== undefined) files.add(link.path)
  }
  return result.diagnostics.filter(({ file }) => files.has(file)).length
}

function toSimple(context: Context, { kind, name, ok, range, type, symbol }: JsonDeclaration, errors: Html[] = []): Html {
  const params = symbol && symbol.params.length !== 0 && ` (${symbol.params.join(', ')})`
  return html`<div class="mmv3-card mmv3-row code-line" data-line="${context.lineOf(range.from)}"><span class="mmv3-kind">${symbol?.isVar ? 'var' : kind}</span><span class="mmv3-name">${name ?? '?'}</span><span>${
    type && html`<span class="mmv3-swatch" style="background: ${type.color}"></span> <code>${type.color}</code>`}${
    symbol && html`${tex(symbol.latex)} <span class="mmv3-note">${symbol.type}${params}</span>`
  }</span><span>${outcome(ok, context.say)}</span>${errors}</div>`
}

function toStatement(context: Context, { kind, name, ok, range, statement }: JsonDeclaration, errors: Html[] = []): Html {
  const { say } = context
  const { dvars, hyps, concl, proof } = statement!
  const distinct = toDistinct(dvars, say)
  const names = new Set<string>()
  const id = name === undefined ? undefined : uniqueId(context, statementId(name))
  return html`<div class="mmv3-card"><div${id !== undefined && html` id="${id}"`} class="code-line" data-line="${context.lineOf(range.from)}"><span class="mmv3-kind">${kind}</span> <span class="mmv3-name">${name ?? say.noName}</span> ${outcome(ok, say)}</div>${
    distinct && html`<div>${distinct}</div>`
  }<div class="mmv3-rows">${
    hyps.map((hyp, i) => html`<div class="mmv3-row"><span>!${i}</span><span></span><span>${toSentence(hyp, say)}</span></div>`)
  }<div class="mmv3-row mmv3-conclusion"><span title="${say.conclusion}">⇒</span><span></span><span>${toSentence(concl, say)}</span></div>${
    proof.map((line) => {
      // 有 id 時，在前面插入一行，展開的仍然是原本那一行。名稱重複時不能用
      const isNew = name !== undefined && line.name !== null && !names.has(line.name)
      if (line.name !== null) names.add(line.name)
      return toLine(context, line, statement!, range, isNew ? uniqueId(context, `${statementId(name)}:${line.name}`) : undefined)
    })
  }</div>${errors}</div>`
}

/** 連結用的 id。名稱裡可以有 "-" 但沒有 ":"，所以不會和某一行證明的 id 相同。 */
export function statementId(name: string): string {
  return `mmv3-${name}`
}

/** 沒有條件時是 undefined。 */
export function toDistinct(dvars: JsonStatement['dvars'], say: Messages): Html | undefined {
  const groups = dvars.filter((group) => group.length !== 0)
  if (groups.length === 0) return undefined
  return html`<span class="mmv3-note">${say.distinct}</span>${groups.map((group, i) => html`${i !== 0 && say.distinctSeparator}${group.map((variable, j) => html`${j !== 0 && ', '}${toTerm(variable)}`)}`)}`
}

function uniqueId({ ids }: Context, id: string): string | undefined {
  if (ids.has(id)) return undefined
  ids.add(id)
  return id
}

/** 一行證明。有結果時顯示結果，沒有時說明還缺什麼。點一下展開 substitution。 */
function toLine(context: Context, line: JsonLine, { concl }: JsonStatement, theorem: Range, id: string | undefined): Html {
  const { say } = context
  const { name, cite, args, subst, cited, result, range } = line
  const diagnostics = context.diagnostics.filter((diagnostic) => isInside(diagnostic.range, range) && !WHOLE.has(diagnostic.code))
  const cells = html`<span>${name ?? '?'}</span><span>${cite || '?'} ${args.join(' ')}</span><span>${
    cited ? toCited(line, cited, say)
    : cite && !result ? toUnknown(cite, citableNames(context, theorem, cite), say)
    : toSentence(result, say)
  }${
    diagnostics.some(({ code }) => code === 'CONCLUSION_MISMATCH') && html`<div><span class="mmv3-error">${say.expected}</span> ${toSentence(concl, say)}</div>`
  }${
    diagnostics.filter(({ code }) => !EXPLAINED.has(code)).map(({ message }) => html`<div class="mmv3-error">${message}</div>`)
  }</span>`
  const attributes = html`${id !== undefined && html` id="${id}"`} data-line="${context.lineOf(range.from)}"`
  if (subst.length === 0) return html`<div class="mmv3-row mmv3-line code-line"${attributes}>${cells}</div>`
  return html`<details class="mmv3-line code-line"${attributes}><summary class="mmv3-row">${cells}</summary><div class="mmv3-subst">${
    subst.map(({ variable, term }) => html`<span>${toTerm(variable)} := ${toTerm(term)}</span>`)
  }</div></details>`
}

/** 引用的 statement，還沒決定的變數是半透明的，以及每個 arg 是否符合它的 hypothesis。 */
function toCited({ args, checks }: JsonLine, { hyps, concl }: NonNullable<JsonLine['cited']>, say: Messages): Html {
  return html`<div class="mmv3-cited">${hyps.map((hyp, i) => {
    const check = checks.at(i)
    const isWrong = check?.status === 'mismatch' || check?.status === 'unknown'
    return html`<span${isWrong && html` class="mmv3-error"`}>${check ? args[i] : '?'}</span><div>${toSentence(hyp, say)}${
      check?.status === 'mismatch' && html`<div><span class="mmv3-error">${say.actual(args[i]!)}</span> ${toSentence(check.term, say)}</div>`}${
      check?.status === 'unknown' && html`<div class="mmv3-error">${say.unknownArg(args[i]!)}</div>`}${
      check?.status === 'unproved' && html`<div class="mmv3-note">${say.unprovedArg(args[i]!)}</div>`
    }</div>`
  })}<span title="${say.conclusion}">⇒</span><div>${toSentence(concl, say)}</div></div>${
    args.length > hyps.length && html`<div class="mmv3-error">${say.extraArgs(args.slice(hyps.length).join(' '))}</div>`}`
}

function toUnknown(cite: string, names: string[], say: Messages): Html {
  return html`<span class="mmv3-error">${say.unknownCite} <code>${cite}</code></span>${names.length !== 0 && html`<span class="mmv3-note">${say.similar}${
    names.slice(0, MAX_NAMES).map((name, i) => html`${i !== 0 && say.similarSeparator}<code>${name}</code>`)}${names.length > MAX_NAMES && ' …'}</span>`}`
}

/** 這個證明可以引用、名稱以 prefix 開頭的 statement，依名稱排序。 */
function citableNames({ check: { result }, path }: Context, theorem: Range, prefix: string): string[] {
  const visible = result.visibleFiles(path)
  const start = prefix.toLowerCase()
  const self = result.declarations.findIndex(({ file, range }) => file === path && range.from === theorem.from)
  return result.declarations.slice(0, self)
    .filter(({ file, ok, statement, name }) => ok && statement && name?.toLowerCase().startsWith(start) && visible?.has(file))
    .map(({ name }) => name!)
    .sort(new Intl.Collator('en', { numeric: true }).compare)
}

/** 變數和代入的內容。 */
export function toTerm({ text, latex }: JsonTerm): Html {
  return html`<span class="mmv3-tex" role="math" aria-label="${text}" title="${text}">${tex(latex)}</span>`
}

/** hypothesis、結論和證明的結果，前面有 ⊢。 */
export function toSentence(term: JsonTerm | null, say: Messages): Html {
  if (!term) return html`<span class="mmv3-error" title="${say.incomplete}">?</span>`
  return toTerm({ text: term.text, latex: PROVABLE + term.latex })
}

export function outcome(ok: boolean, say: Messages): Html {
  return ok ? html`<span class="mmv3-ok" title="${say.passed}">✓</span>` : html`<span class="mmv3-error" title="${say.failed}">✗</span>`
}

export function isInside(inner: Range, outer: Range): boolean {
  return outer.from <= inner.from && inner.to <= outer.to
}

