import { show, toJson, type Declaration, type Inline } from 'mmv3'
import { isInside, outcome, statementId, toDistinct, toSentence, toTerm } from './card.ts'
import { lineLocator, type Check } from './checker.ts'
import { html, type Html } from './html.ts'
import { messages, type Language, type Messages } from './messages.ts'

const MAX_SYMBOLS = 200       // 和卡片裡的 term 相同，太長時會截斷

/**
 * 一個檔案的說明文字裡，每個 term 和引用的 HTML。
 * key 是排版後的內容，例如 "$imp ph ps"。內容相同的結果一定相同，所以不需要位置。
 */
export function toInlines(check: Check, path: string, language: Language): Map<string, string> {
  const result = new Map<string, string>()
  for (const inline of check.result.inlines) {
    if (inline.file === path && !result.has(inline.text)) result.set(inline.text, toInline(check, inline, messages[language]).text)
  }
  return result
}

function toInline(check: Check, inline: Inline, say: Messages): Html {
  if (inline.kind === 'term' && inline.term) {
    const { term } = inline
    return html`<span class="mmv3-inline">${toTerm({ text: show(term, MAX_SYMBOLS), latex: check.result.notation.term(term, MAX_SYMBOLS) })}</span>`
  }
  if (inline.kind === 'cite' && inline.statement) return toCite(check, inline.file, inline.statement, say)
  const messages = check.result.diagnostics.filter(({ file, range }) => file === inline.file && isInside(range, inline.range)).map(({ message }) => message)
  return html`<code class="mmv3-error mmv3-wrong" title="${messages.join('\n')}">${inline.text}</code>`
}

/** 連到定理的連結，滑鼠移到上面時顯示敘述。放在段落裡，所以只能使用 span。 */
function toCite(check: Check, path: string, declaration: Declaration, say: Messages): Html {
  const { kind, name, ok } = declaration
  const summary = { ...declaration, statement: { ...declaration.statement!, proof: [] } }     // 不顯示證明，不用轉換
  const { dvars, hyps, concl } = toJson({ ...check.result, declarations: [summary] }).declarations[0]!.statement!
  const distinct = toDistinct(dvars, say)
  const href = toHref(check, path, declaration)
  return html`<span class="mmv3-cite mmv3-inline"><a href="${href}" data-href="${href}">${name}</a>${!ok && html` ${outcome(ok, say)}`}<span class="mmv3-popup" role="tooltip"><span><span class="mmv3-kind">${kind}</span> <span class="mmv3-name">${name}</span> ${outcome(ok, say)}</span>${
    distinct && html`<span>${distinct}</span>`}${
    hyps.map((hyp, i) => html`<span class="mmv3-label">!${i}</span>${toSentence(hyp, say)}`)
  }<span class="mmv3-label">⇒</span>${toSentence(concl, say)}</span></span>`
}

/** Markdown 檔案連到卡片。其他檔案在 VS Code 沒有預覽，連到那一行，會用編輯器打開。 */
function toHref({ sources }: Check, from: string, { file, name, range }: Declaration): string {
  const relative = file === from ? '' : relativePath(from, file).split('/').map(encodeURIComponent).join('/')
  const fragment = file.endsWith('.md') ? statementId(name!) : `L${lineLocator(sources.get(file)!)(range.from).line + 1}`
  return `${relative}#${fragment}`
}

/** 從 from 所在的資料夾到 to 的路徑。兩個都是核心整理過的路徑，以 "/" 分隔，沒有 "." 和 ".."。 */
export function relativePath(from: string, to: string): string {
  const folders = from.split('/').slice(0, -1)
  const target = to.split('/')
  let same = 0
  while (same < folders.length && same < target.length - 1 && folders[same] === target[same]) same++
  return [...folders.slice(same).map(() => '..'), ...target.slice(same)].join('/')
}
