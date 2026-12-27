import { toJson, type Declaration } from 'mmv3'
import { lineLocator, type Check } from './checker.ts'
import { html, type Html } from './html.ts'
import type { Messages } from './messages.ts'
import { outcome, toDistinct, toSentence } from './term.ts'

// 連到定理的連結

/** 連結用的 id。名稱裡可以有 "-" 但沒有 ":"，所以不會和某一行證明的 id 相同。 */
export function statementId(name: string): string {
  return `mmv3-${name}`
}

/** 連到定理的連結，滑鼠移到上面時顯示敘述。放在段落裡，所以只能使用 span。 */
export function toCite(check: Check, path: string, declaration: Declaration, say: Messages): Html {
  const { kind, name, ok, statement } = declaration
  const mark = check.mark?.(declaration)
  const summary = { ...declaration, statement: statement && { ...statement, proof: [] } }     // 不顯示證明，不用轉換
  // 沒通過的 derive 可能沒有敘述
  const shown = toJson({ ...check.result, declarations: [summary] }).declarations[0]!.statement
  const distinct = shown && toDistinct(shown.dvars, say)
  const href = toHref(check, path, declaration)
  return html`<span class="mmv3-cite mmv3-inline"><a href="${href}" data-href="${href}">${name}</a>${!ok && html` ${outcome(ok, say, mark)}`}<span class="mmv3-popup" role="tooltip"><span><span class="mmv3-kind">${kind}</span> <span class="mmv3-name">${name}</span> ${outcome(ok, say, mark)}</span>${
    distinct && html`<span>${distinct}</span>`}${
    shown?.hyps.map((hyp, i) => html`<span class="mmv3-label">!${i}</span>${toSentence(hyp, say)}`)
  }${shown && html`<span class="mmv3-label">⇒</span>${toSentence(shown.concl, say)}`}</span></span>`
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
