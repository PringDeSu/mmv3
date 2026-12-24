import katex from 'katex'
import 'katex/dist/katex.min.css'
import { memo } from 'react'

/** 排版很花時間，所以 latex 沒變時不重做。latex 來自使用者的檔案，不能開啟 KaTeX 的 trust。 */
export default memo(function TeX({ latex }: { latex: string }) {
  const html = katex.renderToString(latex, { throwOnError: false })
    // 顏色改放在變數裡，由 index.css 依主題決定實際的顏色，切換時不用重新排版
    .replace(/(style="(?:[^"]*;)?)color:/g, '$1--color:')
  return <span className="tex" dangerouslySetInnerHTML={{ __html: html }} />
})
