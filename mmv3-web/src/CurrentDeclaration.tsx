import { toJson, type JsonDeclaration, type JsonLine, type JsonStatement, type JsonTerm } from 'mmv3'
import { useMemo, useState } from 'react'
import { declarationAt, type Check } from './check.ts'
import TeX from './TeX.tsx'

interface Props {
  check: Check | undefined    // undefined 代表還在檢查
  file: string
  cursor: number
}

/** 游標所在的宣告。換檔案時要用 key 重新建立，否則會先看到前一個檔案的內容。 */
export default function CurrentDeclaration({ check, file, cursor }: Props) {
  const declaration = useMemo(() => check && declarationAt(check.result, file, cursor), [check, file, cursor])
  const latest = useMemo(
    () => check && declaration && toJson({ ...check.result, declarations: [declaration] }).declarations[0],
    [check, declaration],
  )
  // 檢查完之前保留上次的內容，否則每次輸入都會閃一下
  const [shown, setShown] = useState(latest)
  if (check && shown !== latest) setShown(latest)

  if (!shown) return <p className="m-0 text-secondary">{check ? '這個檔案裡沒有宣告' : '檢查中…'}</p>
  const { kind, name, ok, type, symbol, statement } = shown
  return (
    <article className={check ? '' : 'opacity-50'} aria-busy={!check}>
      <h2 className="h6 d-flex align-items-center gap-2">
        <span className="badge text-bg-secondary">{symbol?.isVar ? 'var' : kind}</span>
        <span className="font-monospace">{name ?? '（還沒有名稱）'}</span>
        {check && (ok ? <span className="text-success" title="通過">✓</span> : <span className="text-danger" title="沒有通過">✗</span>)}
      </h2>
      {type && <TypeColor color={type.color} />}
      {symbol && <SymbolDisplay name={name} symbol={symbol} />}
      {statement && <Statement key={name} statement={statement} />}
    </article>
  )
}

function TypeColor({ color }: { color: string }) {
  return (
    <p className="d-flex align-items-center gap-2 m-0 font-monospace">
      <span className="color-swatch" style={{ background: color }} />{color}
    </p>
  )
}

function SymbolDisplay({ name, symbol }: { name: string | undefined; symbol: NonNullable<JsonDeclaration['symbol']> }) {
  return (
    <>
      <p className="mb-2 font-monospace">{symbol.type} {name}({symbol.params.join(', ')})</p>
      <TeX latex={symbol.latex} />
    </>
  )
}

function Statement({ statement: { dvars, hyps, concl, proof } }: { statement: JsonStatement }) {
  const groups = dvars.filter((group) => group.length !== 0)
  // 用名稱當 key，在前面插入一行時，展開的才會是原本那一行。沒有名稱或名稱重複時用編號
  const keys = new Set<string>()
  for (const [i, { name }] of proof.entries()) keys.add(name === null || keys.has(name) ? `#${i}` : name)
  return (
    <>
      {groups.length !== 0 && (
        <p className="mb-2">
          <span className="text-secondary small">必須相異：</span>
          {groups.map((group, i) => (
            <span key={i} className="me-3">{group.map(({ latex }, j) => <span key={j}>{j !== 0 && ', '}<TeX latex={latex} /></span>)}</span>
          ))}
        </p>
      )}
      <table className="statement table table-sm">
        <tbody>
          {hyps.map((hyp, i) => <tr key={i}><th>!{i}</th><td /><td><Term term={hyp} /></td></tr>)}
          <tr><th title="結論">⇒</th><td /><td><Term term={concl} /></td></tr>
        </tbody>
        {proof.length !== 0 && (
          <tbody className="table-group-divider">{[...keys].map((key, i) => <Line key={key} line={proof[i]} />)}</tbody>
        )}
      </table>
    </>
  )
}

/** 點一下展開或收回 substitution。 */
function Line({ line: { name, cite, args, subst, result } }: { line: JsonLine }) {
  const [expanded, setExpanded] = useState(false)
  const label = name ?? '?'
  const expandable = subst.length !== 0
  return (
    <tr className={expandable ? 'expandable' : ''} onClick={expandable ? () => setExpanded(!expanded) : undefined}>
      {/* 按鈕讓鍵盤也能操作，按下時由整列的 onClick 處理 */}
      <th>{expandable ? <button aria-expanded={expanded} title="substitution">{label}</button> : label}</th>
      <td>{cite ?? '?'} {args.join(' ')}</td>
      <td>
        <Term term={result} />
        {expandable && expanded && (
          <div className="substitution">
            {subst.map(({ variable, term }) => (
              <span key={variable.text}><TeX latex={variable.latex} /> := <TeX latex={term.latex} /></span>
            ))}
          </div>
        )}
      </td>
    </tr>
  )
}

function Term({ term }: { term: JsonTerm | null }) {
  if (!term) return <span className="text-danger" title="還沒寫完或有錯，原因標在程式碼上">?</span>
  return <span title={term.text}><TeX latex={term.latex} /></span>
}
