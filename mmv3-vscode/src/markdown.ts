import type MarkdownIt from 'markdown-it'
import type { Card } from './card.ts'
import { html, Html } from './html.ts'

/**
 * 顯示 Markdown 時，把 mmv3 區塊換成卡片。
 * cardsOf 回傳目前這個檔案的卡片，不是 .mmv3.md 時回傳 undefined。env 是排版時的環境，裡面有檔案的 URI。
 */
export function useCards(md: MarkdownIt, cardsOf: (env: unknown) => readonly Card[] | undefined): MarkdownIt {
  const original = md.renderer.rules.fence!
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    const token = tokens[index]!
    const code = () => original(tokens, index, options, env, self)
    if (!/^mmv3(?!\S)/.test(token.info.trim())) return code()
    const cards = cardsOf(env)
    if (!cards) return code()
    // 排版和檢查使用不同的 Markdown parser。兩者的判斷不同時，不能讓人以為這個區塊檢查過
    const card = cards.find(({ line }) => line === token.map?.[0])
    if (!card || !isSame(card.content, token.content)) return `${html`<div class="mmv3-error">這個區塊沒有檢查</div>`.text}${code()}`
    // 屬性裡有行號，預覽才能跟著編輯器捲動。token 會重複使用，不能修改
    return html`<div${new Html(self.renderAttrs(token))}><div class="mmv3-card">${new Html(card.html)}</div></div>\n`.text
  }
  return md
}

/** 空白不影響內容，而且兩個 parser 對縮排的處理可能不同。 */
function isSame(a: string, b: string): boolean {
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim()
  return normalize(a) === normalize(b)
}
