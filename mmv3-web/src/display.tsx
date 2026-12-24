import type { JsonTerm } from 'mmv3'
import TeX from './TeX.tsx'

// 「目前的宣告」和列表共用的顯示方式

export function Term({ term }: { term: JsonTerm | null }) {
  if (!term) return <span className="text-danger" title="還沒寫完或有錯，原因標在程式碼上">?</span>
  return <span title={term.text}><TeX latex={term.latex} /></span>
}

export function DistinctVariables({ groups }: { groups: JsonTerm[][] }) {
  const shown = groups.filter((group) => group.length !== 0)
  if (shown.length === 0) return null
  return (
    <div>
      <span className="text-body-secondary small">必須相異：</span>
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

export function Outcome({ ok }: { ok: boolean }) {
  return ok ? <span className="text-success" title="通過">✓</span> : <span className="text-danger" title="沒有通過">✗</span>
}
