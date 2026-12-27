import type { JsonTerm } from 'mmv3'
import { PROVABLE, type Mark } from 'mmv3-view'
import { toMark, TONE_CLASSES } from './marks.ts'
import { useText } from './text.ts'
import TeX from './TeX.tsx'

// 列表裡每一種內容的顯示方式

/** hypothesis 或結論，前面有 ⊢，和卡片相同。 */
export function Sentence({ term }: { term: JsonTerm | null }) {
  const text = useText()
  if (!term) return <span className="text-danger" title={text.incomplete}>?</span>
  return <span title={term.text}><TeX latex={PROVABLE + term.latex} /></span>
}

export function DistinctVariables({ groups }: { groups: JsonTerm[][] }) {
  const text = useText()
  const shown = groups.filter((group) => group.length !== 0)
  if (shown.length === 0) return null
  return (
    <div>
      <span className="text-body-secondary small">{text.distinct}</span>
      {shown.map((group, i) => (
        <span key={i} className="me-3">{group.map(({ latex }, j) => <span key={j}>{j !== 0 && ', '}<TeX latex={latex} /></span>)}</span>
      ))}
    </div>
  )
}

export function TypeColor({ color }: { color: string }) {
  return (
    <span className="d-inline-flex align-items-center gap-2 font-monospace">
      <span className="color-swatch" style={{ background: color }} />{color}
    </span>
  )
}

export function Outcome({ ok, mark }: { ok: boolean; mark?: Mark }) {
  const { symbol, title, tone } = toMark(ok, mark, useText())
  return <span className={TONE_CLASSES[tone]} title={title}>{symbol}</span>
}
