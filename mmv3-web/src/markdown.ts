import katexMath from '@vscode/markdown-it-katex'
import MarkdownIt from 'markdown-it'
import { normalizePath } from 'mmv3'
// 名稱是 use 開頭時，lint 會以為是 React Hook
import { toPage, useMmv3 as addMmv3, type Check, type Page } from 'mmv3-view'

// 把一個檔案排版成 HTML。內容可能來自別人的 ZIP，所以不能讓它執行任何程式

const md = createMarkdown()

/** Markdown 是排版後的內容，其他檔案只有卡片。使用檢查時的內容，卡片才會和文字相符。 */
export function toHtml(check: Check, path: string): string {
  const page = toPage(check, path)
  if (path.endsWith('.mmv3.md')) return md.render(check.sources.get(path) ?? '', { page })
  return page.cards.map(({ html }) => html).join('')
}

/** 選項和 VS Code 內建的預覽相同，除了不能使用 HTML。 */
function createMarkdown(): MarkdownIt {
  // html 不能設成 false：那樣會不認得註解，把藏在註解裡的區塊也顯示出來，但核心不會檢查它們
  const md = new MarkdownIt({ html: true, linkify: true })
  md.renderer.rules.html_block = md.renderer.rules.html_inline = (tokens, i) => {
    const { content } = tokens[i]
    return /^\s*<!--/.test(content) ? '' : md.utils.escapeHtml(content)
  }
  // 只有 https:// 開頭的才變成連結。.md 也是網域的結尾，否則 base.mmv3.md 會連到外面
  md.linkify.set({ fuzzyLink: false })

  // 它是 CommonJS，打包後和在 Node 裡都要自己取 .default
  const math = ((katexMath as { default?: unknown }).default ?? katexMath) as (md: MarkdownIt, options: object) => void
  // 用 \gdef 定義的巨集在同一個檔案裡都能使用，下一個檔案重新開始
  const options = { enableFencedBlocks: true, globalGroup: true, macros: {} }
  md.core.ruler.push('reset-macros', () => void (options.macros = {}))
  math(md, options)

  return addMmv3(md, (env) => (env as { page: Page }).page)
}

/** 檔案 from 裡的連結指到哪裡，沒有寫 # 時 anchor 是 ""。連到外部網站時是 undefined。 */
export function resolveLink(from: string, href: string): { path: string; anchor: string } | undefined {
  if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return undefined
  const [target, anchor = ''] = href.split('#', 2).map(decode)
  if (target === '') return { path: from, anchor }
  // 開頭是 / 時從最外層開始
  const folder = target.startsWith('/') ? '' : from.slice(0, from.lastIndexOf('/') + 1)
  return { path: normalizePath(folder + target).replace(/^\//, ''), anchor }
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text                 // 連結是使用者寫的，不一定是正確的編碼
  }
}
