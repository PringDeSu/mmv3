import type { Mark } from 'mmv3-view'
import type { State } from '../../src/index.ts'
import type { Text } from './i18n.ts'

/** 行號旁、卡片和列表的符號。每一種的意思見 docs/plan.md 的「預覽」。 */
export function toMark(state: State, text: Text): Mark {
  switch (state.kind) {
    case 'basic': return { symbol: '✓', title: text.basic, tone: 'ok' }
    case 'accepted': return { symbol: '✓', title: text.accepted, tone: 'ok' }
    case 'ready': return { symbol: '✓', title: state.replaces ? text.readyToReplace : text.readyToAdd, tone: 'info' }
    case 'unwritten': return { symbol: '○', title: text.notWritten, tone: 'muted' }
    case 'proved': return { symbol: '○', title: text.provedElsewhere, tone: 'muted' }
    case 'unproved': return { symbol: '○', title: text.notProved, tone: 'muted' }
    case 'locked': return { symbol: '🔒', title: text.locked(state.needs.join(', ')), tone: 'muted' }
    case 'waiting': return { symbol: '✗', title: text.waiting, tone: 'error' }
    case 'failed': case 'forbidden': return { symbol: '✗', title: text.failed, tone: 'error' }
  }
}
