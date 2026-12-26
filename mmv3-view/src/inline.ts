import { show, type Inline } from 'mmv3'
import { isInside } from './card.ts'
import type { Check } from './checker.ts'
import { toCite } from './cite.ts'
import { html, type Html } from './html.ts'
import { messages, type Language, type Messages } from './messages.ts'
import { toTerm } from './term.ts'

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
