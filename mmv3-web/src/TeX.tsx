import katex from 'katex'
import 'katex/dist/katex.min.css'
import { memo } from 'react'

/** 排版很花時間，所以 latex 沒變時不重做。latex 來自使用者的檔案，不能開啟 KaTeX 的 trust。 */
export default memo(function TeX({ latex }: { latex: string }) {
  return <span dangerouslySetInnerHTML={{ __html: katex.renderToString(latex, { throwOnError: false }) }} />
})
