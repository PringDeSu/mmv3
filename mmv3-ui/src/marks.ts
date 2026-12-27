import type { Mark, Tone } from 'mmv3-view'
import type { Text } from './text.ts'

// 卡片外面的符號：行號旁和列表。卡片裡的在 mmv3-view

/** 使用它的程式沒有決定符號時，依是否通過顯示 ✓ 或 ✗。 */
export function toMark(ok: boolean, mark: Mark | undefined, text: Text): Mark {
  return mark ?? (ok ? { symbol: '✓', title: text.passed, tone: 'ok' } : { symbol: '✗', title: text.failed, tone: 'error' })
}

/** Bootstrap 的 class。 */
export const TONE_CLASSES: Record<Tone, string> = { ok: 'text-success', info: 'text-primary', muted: 'text-body-secondary', error: 'text-danger' }
