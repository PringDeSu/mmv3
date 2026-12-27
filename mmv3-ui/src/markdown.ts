import katexMath from '@vscode/markdown-it-katex'
import MarkdownIt, { type Token } from 'markdown-it'
import { normalizePath, syntaxTree } from 'mmv3'
// 名稱是 use 開頭時，lint 會以為是 React Hook
import { isSource, toPage, useMmv3 as addMmv3, type Check, type Language, type Page } from 'mmv3-view'
import { isMarkdown } from './path.ts'

// 把一個檔案排版成 HTML。內容可能來自別人的 ZIP，所以不能讓它執行任何程式

const md = createMarkdown()

/** Markdown 是排版後的內容，.mmv3 只有卡片，設定檔維持原樣。使用檢查時的內容，卡片才會和文字相符。 */
export function toHtml(check: Check, path: string, language: Language): string {
  if (!isSource(path)) return `<pre><code>${md.utils.escapeHtml(check.sources.get(path) ?? '')}</code></pre>`
  const page = toPage(check, path, language)
  if (isMarkdown(path)) return md.render(check.sources.get(path) ?? '', { page })
  return page.cards.map(({ html }) => html).join('')
}

/** 不會顯示，和一般的 Markdown 相同。 */
const isComment = (html: string) => /^\s*<!--/.test(html)

/** 可以使用的 HTML 標籤。不能有屬性，否則 ontoggle 之類的可以執行程式。 */
const TAG = /<(\/?)(details|summary)>/gi

/**
 * 每個 html_block 裡，哪些標籤有成對。沒有成對的顯示成文字，否則少了 </details> 時，後面的卡片會全部藏起來。
 * 一對的兩邊要在同一層，例如不能一個在清單裡、一個在外面。
 */
function findPairs(tokens: readonly Token[]): Map<Token, Set<number>> {
  const pairs = new Map<Token, Set<number>>()
  let open: { token: Token; index: number; tag: string }[] = []
  for (const token of tokens) {
    // 離開清單或引用時，裡面沒有關閉的就不會有另一半了
    if (token.nesting === -1) open = open.filter((start) => start.token.level <= token.level)
    if (token.type !== 'html_block' || isComment(token.content)) continue
    const found = new Set<number>()
    pairs.set(token, found)
    for (const { index, 1: close, 2: name } of token.content.matchAll(TAG)) {
      const tag = name!.toLowerCase()
      if (!close) {
        open.push({ token, index, tag })
        continue
      }
      const start = open.findLastIndex((start) => start.tag === tag && start.token.level === token.level)
      if (start === -1) continue
      pairs.get(open[start]!.token)!.add(open[start]!.index)
      found.add(index)
      open.length = start
    }
  }
  return pairs
}

/** 選項和 VS Code 內建的預覽相同，除了只能使用 <details> 和 <summary>。 */
function createMarkdown(): MarkdownIt {
  // html 不能設成 false：那樣會不認得註解，把藏在註解裡的區塊也顯示出來，但核心不會檢查它們
  const md = new MarkdownIt({ html: true, linkify: true })
  // 每一段在原檔的第幾行，和卡片裡的相同
  md.core.ruler.push('line', ({ tokens }) => {
    for (const token of tokens) if (token.map && token.nesting !== -1) token.attrSet('data-line', String(token.map[0]))
  })
  const { escapeHtml } = md.utils
  md.renderer.rules.html_inline = (tokens, i) => (isComment(tokens[i]!.content) ? '' : escapeHtml(tokens[i]!.content))
  md.core.ruler.push('details', ({ tokens }) => {
    for (const [token, pairs] of findPairs(tokens)) token.meta = { pairs }
  })
  md.renderer.rules.html_block = (tokens, i) => {
    const { content, meta } = tokens[i]!
    if (isComment(content)) return ''
    const { pairs } = meta as { pairs: ReadonlySet<number> }
    let html = ''
    let end = 0
    for (const { 0: tag, 1: close, 2: name, index } of content.matchAll(TAG)) {
      if (!pairs.has(index)) continue
      html += `${escapeHtml(content.slice(end, index))}<${close}${name!.toLowerCase()}>`
      end = index + tag.length
    }
    return html + escapeHtml(content.slice(end))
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
  const [target = '', anchor = ''] = href.split('#', 2).map(decode)
  if (target === '') return { path: from, anchor }
  // 開頭是 / 時從最外層開始
  const folder = target.startsWith('/') ? '' : from.slice(0, from.lastIndexOf('/') + 1)
  return { path: normalizePath(folder + target).replace(/^\//, ''), anchor }
}

/**
 * anchor 在檔案的哪個位置，寫法和預覽的相同：mmv3-名稱，或 L 加上行號。找不到時是 undefined。
 * 直接看內容，不用檢查結果，因為連結可以指到書外面的檔案。
 */
export function anchorPosition(path: string, source: string, anchor: string): number | undefined {
  const [, line] = /^L(\d+)$/.exec(anchor) ?? []
  if (line) return source.split('\n').slice(0, Number(line) - 1).reduce((position, text) => position + text.length + 1, 0)
  let found: number | undefined
  syntaxTree(path, source).iterate({
    enter: ({ name, from, to, node }) => {
      if (name !== 'Name' || !node.parent?.name.endsWith('Def') || `mmv3-${source.slice(from, to)}` !== anchor) return
      found ??= from
    },
  })
  return found
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text                 // 連結是使用者寫的，不一定是正確的編碼
  }
}
