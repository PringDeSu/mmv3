import { gutter, GutterMarker, MapMode, RangeSet, StateEffect, StateField, type EditorState } from '@uiw/react-codemirror'
import type { Mark, Outcome } from 'mmv3-view'
import { toMark, TONE_CLASSES } from './marks.ts'
import type { Text } from './text.ts'

// 行號前面的 ✓ 和 ✗，每個宣告一個

class OutcomeMarker extends GutterMarker {
  // 跟著宣告的第一個字：在前面插入一行時一起往下，刪掉宣告時一起消失
  override startSide = 1
  override endSide = 1
  override mapMode = MapMode.TrackAfter
  readonly mark: Mark
  constructor(mark: Mark) {
    super()
    this.mark = mark
  }
  override eq({ mark: { symbol, title, tone } }: OutcomeMarker): boolean {
    return this.mark.symbol === symbol && this.mark.title === title && this.mark.tone === tone
  }
  override toDOM(): Node {
    const { symbol, title, tone } = this.mark
    const shown = document.createElement('span')
    shown.className = TONE_CLASSES[tone]
    shown.title = title
    shown.textContent = symbol
    return shown
  }
}

const setMarkers = StateEffect.define<RangeSet<OutcomeMarker>>()

export const outcomeMarkers = StateField.define<RangeSet<OutcomeMarker>>({
  create: () => RangeSet.empty,
  // 輸入時跟著文字移動，檢查完再換成新的
  update: (markers, { changes, effects }) => effects.find((effect) => effect.is(setMarkers))?.value ?? markers.map(changes),
})

/** outcomes 必須是檢查目前這份內容的結果，否則那一行可能不存在。 */
export function showOutcomes({ doc }: EditorState, outcomes: readonly Pick<Outcome, 'line' | 'ok' | 'mark'>[], text: Text) {
  return setMarkers.of(RangeSet.of(outcomes.map(({ line, ok, mark }) => (
    new OutcomeMarker(toMark(ok, mark, text)).range(doc.line(line + 1).from)
  )), true))
}

export const outcomeGutter = [
  outcomeMarkers,
  // 沒有宣告時也保留寬度，畫面才不會左右移動
  gutter({ class: 'outcomes', markers: ({ state }) => state.field(outcomeMarkers), initialSpacer: () => new OutcomeMarker({ symbol: '✓', title: '', tone: 'ok' }) }),
]
