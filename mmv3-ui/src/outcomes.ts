import { gutter, GutterMarker, MapMode, RangeSet, StateEffect, StateField, type EditorState } from '@uiw/react-codemirror'
import type { Text } from './text.ts'

// 行號前面的 ✓ 和 ✗，每個宣告一個

interface Outcome {
  line: number                // 從 0 開始
  ok: boolean
}

class OutcomeMarker extends GutterMarker {
  // 跟著宣告的第一個字：在前面插入一行時一起往下，刪掉宣告時一起消失
  override startSide = 1
  override endSide = 1
  override mapMode = MapMode.TrackAfter
  readonly ok: boolean
  readonly title: string
  constructor(ok: boolean, title: string) {
    super()
    this.ok = ok
    this.title = title
  }
  override eq(other: OutcomeMarker): boolean {
    return this.ok === other.ok && this.title === other.title
  }
  override toDOM(): Node {
    const mark = document.createElement('span')
    mark.className = this.ok ? 'text-success' : 'text-danger'
    mark.title = this.title
    mark.textContent = this.ok ? '✓' : '✗'
    return mark
  }
}

const setMarkers = StateEffect.define<RangeSet<OutcomeMarker>>()

export const outcomeMarkers = StateField.define<RangeSet<OutcomeMarker>>({
  create: () => RangeSet.empty,
  // 輸入時跟著文字移動，檢查完再換成新的
  update: (markers, { changes, effects }) => effects.find((effect) => effect.is(setMarkers))?.value ?? markers.map(changes),
})

/** outcomes 必須是檢查目前這份內容的結果，否則那一行可能不存在。 */
export function showOutcomes({ doc }: EditorState, outcomes: readonly Outcome[], text: Text) {
  const passed = new OutcomeMarker(true, text.passed)
  const failed = new OutcomeMarker(false, text.failed)
  return setMarkers.of(RangeSet.of(outcomes.map(({ line, ok }) => (ok ? passed : failed).range(doc.line(line + 1).from)), true))
}

export const outcomeGutter = [
  outcomeMarkers,
  // 沒有宣告時也保留寬度，畫面才不會左右移動
  gutter({ class: 'outcomes', markers: ({ state }) => state.field(outcomeMarkers), initialSpacer: () => new OutcomeMarker(true, '') }),
]
