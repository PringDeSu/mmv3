import type { JsonStatement, JsonTerm } from 'mmv3'
import { html, type Html } from './html.ts'
import type { Messages } from './messages.ts'
import { PROVABLE, tex } from './tex.ts'

// 卡片和引用共用的部分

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

/** 沒有條件時是 undefined。 */
export function toDistinct(dvars: JsonStatement['dvars'], say: Messages): Html | undefined {
  const groups = dvars.filter((group) => group.length !== 0)
  if (groups.length === 0) return undefined
  return html`<span class="mmv3-note">${say.distinct}</span>${groups.map((group, i) => html`${i !== 0 && say.distinctSeparator}${group.map((variable, j) => html`${j !== 0 && ', '}${toTerm(variable)}`)}`)}`
}
