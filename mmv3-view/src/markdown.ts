import type MarkdownIt from 'markdown-it'
import { html, Html } from './html.ts'
import { messages } from './messages.ts'
import type { Page } from './page.ts'

/**
 * 顯示 Markdown 時，把 mmv3 區塊換成卡片，說明文字裡的 term 和引用換成公式和連結。
 * pageOf 回傳目前這個檔案的內容，不是 .mmv3.md 時回傳 undefined。env 是排版時的環境，裡面有檔案的 URI。
 *
 * 排版和檢查使用不同的 Markdown parser。兩者的判斷不同時，要註明沒有檢查，不能讓人以為檢查過。
 */
export function useMmv3(md: MarkdownIt, pageOf: (env: unknown) => Page | undefined): MarkdownIt {
  const { rules } = md.renderer
  const fence = rules.fence!
  rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index]!
    const code = () => fence(tokens, index, options, env, self)
    if (!/^mmv3(?!\S)/.test(token.info.trim())) return code()
    const page = pageOf(env)
    if (!page) return code()
    const card = page.cards.find(({ line }) => line === token.map?.[0])
    if (!card || normalize(card.content) !== normalize(token.content)) return `${html`<div class="mmv3-error">${sayIn(page).uncheckedBlock}</div>`.text}${code()}`
    // 屬性裡有行號，預覽才能跟著編輯器捲動。token 會重複使用，不能修改
    return html`<div${new Html(self.renderAttrs(token))}>${new Html(card.html)}</div>\n`.text
  }

  const inline = rules.code_inline!
  rules.code_inline = (tokens, index, options, env, self) => {
    const { content } = tokens[index]!
    const code = () => inline(tokens, index, options, env, self)
    if (!/^[$@]\s*\S/.test(content)) return code()
    const page = pageOf(env)
    if (!page) return code()
    return page.inlines.get(normalize(content)) ?? `${code()}${html` <span class="mmv3-error">${sayIn(page).unchecked}</span>`.text}`
  }
  return md
}

const sayIn = ({ language = 'zh' }: Page) => messages[language]

/** 空白不影響內容，而且兩個 parser 對縮排的處理可能不同。 */
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}
