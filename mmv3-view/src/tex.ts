import katex from 'katex'
import { Html } from './html.ts'

const MAX = 20_000            // 記住多少個公式。超過時全部重來，避免無限增加

// 每次輸入都會重新產生整頁的卡片，但大部分的公式沒有改變，而排版很花時間
const cache = new Map<string, Html>()

/** 放在 sentence 前面的 ⊢，代表它成立。用 {} 包住，換行時才不會和 sentence 分開。 */
export const PROVABLE = '{\\vdash}\\;'

/** latex 來自使用者的檔案，不能開啟 KaTeX 的 trust。 */
export function tex(latex: string): Html {
  let result = cache.get(latex)
  if (!result) {
    const text = katex.renderToString(latex, { throwOnError: false, output: 'html' })
      // 顏色改放在變數裡，由 preview.css 依主題決定實際的顏色
      .replace(/(style="(?:[^"]*;)?)color:/g, '$1--color:')
    result = new Html(text)
    if (cache.size >= MAX) cache.clear()
    cache.set(latex, result)
  }
  return result
}
