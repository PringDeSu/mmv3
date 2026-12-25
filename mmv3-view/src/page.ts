import { toCards, type Card } from './card.ts'
import type { Check } from './checker.ts'
import { toInlines } from './inline.ts'
import type { Language } from './messages.ts'

/** 預覽一個檔案時，要換掉的內容。 */
export interface Page {
  cards: readonly Card[]                  // 每個 mmv3 區塊的卡片
  inlines: ReadonlyMap<string, string>    // 說明文字裡的 term 和引用，見 toInlines
  language?: Language                     // 沒有寫時是中文
}

export function toPage(check: Check, path: string, language: Language = 'zh'): Page {
  return { cards: toCards(check, path, language), inlines: toInlines(check, path, language), language }
}

/** 內容相同的檔案，顯示的結果是否也相同。 */
export function isSamePage(a: Page, b: Page): boolean {
  return a.cards.every(({ html }, i) => html === b.cards[i]?.html) && [...a.inlines].every(([text, html]) => html === b.inlines.get(text))
}
