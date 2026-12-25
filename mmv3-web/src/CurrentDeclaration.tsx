import { toJson, type CheckResult, type Declaration, type Diagnostic, type JsonDeclaration, type JsonLine, type JsonStatement, type JsonTerm } from 'mmv3'
import type { Check } from 'mmv3-view'
import { useMemo, useState } from 'react'
import { citableNames, declarationAt } from './check.ts'
import { DistinctVariables, Outcome, Term, TypeColor } from './display.tsx'
import TeX from './TeX.tsx'

const MAX_NAMES = 8           // 找不到引用的 statement 時，最多列出幾個開頭相同的名稱

// 這些錯誤不列出訊息：前兩個不是某一行造成的，其餘的由 Line 用公式說明
const EXPLAINED = new Set([
  'SYNTAX_ERROR', 'QED_MISSING',
  'UNKNOWN_STATEMENT', 'SUBST_MISSING', 'ARG_COUNT', 'ARG_UNKNOWN', 'ARG_MISMATCH', 'CONCLUSION_MISMATCH',
])

interface Props {
  check: Check | undefined    // undefined 代表還在檢查
  file: string
  cursor: number
}

/** 游標所在的宣告。換檔案時要用 key 重新建立，否則會先看到前一個檔案的內容。 */
export default function CurrentDeclaration({ check, file, cursor }: Props) {
  const declaration = useMemo(() => check && declarationAt(check.result, file, cursor), [check, file, cursor])
  const latest = useMemo(
    () => check && declaration && {
      result: check.result,
      declaration,
      json: toJson({ ...check.result, declarations: [declaration] }).declarations[0],
    },
    [check, declaration],
  )
  // 檢查完之前保留上次的內容，否則每次輸入都會閃一下
  const [shown, setShown] = useState(latest)
  if (check && shown !== latest) setShown(latest)

  if (!shown) return <p className="m-0 text-body-secondary">{check ? '這個檔案裡沒有宣告' : '檢查中…'}</p>
  const { kind, name, ok, type, symbol, statement } = shown.json
  return (
    <article className={check ? '' : 'opacity-50'} aria-busy={!check}>
      <h2 className="h6 d-flex align-items-center gap-2">
        <span className="badge text-bg-secondary">{symbol?.isVar ? 'var' : kind}</span>
        <span className="font-monospace">{name ?? '（還沒有名稱）'}</span>
        {check && <Outcome ok={ok} />}
      </h2>
      {type && <TypeColor color={type.color} />}
      {symbol && <SymbolDisplay name={name} symbol={symbol} />}
      {statement && <Statement key={name} statement={statement} result={shown.result} declaration={shown.declaration} />}
    </article>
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

interface StatementProps {
  statement: JsonStatement
  result: CheckResult
  declaration: Declaration
}

function Statement({ statement: { dvars, hyps, concl, proof }, result, declaration }: StatementProps) {
  // 用名稱當 key，在前面插入一行時，展開的才會是原本那一行。沒有名稱或名稱重複時用編號
  const keys = new Set<string>()
  for (const [i, { name }] of proof.entries()) keys.add(name === null || keys.has(name) ? `#${i}` : name)
  const isInside = ({ from, to }: Diagnostic['range'], outer: Diagnostic['range']) => outer.from <= from && to <= outer.to
  const diagnostics = result.diagnostics.filter(({ file, range }) => file === declaration.file && isInside(range, declaration.range))
  const toLine = (key: string, line: JsonLine) => (
    <Line
      key={key}
      line={line}
      concl={concl}
      diagnostics={diagnostics.filter(({ range }) => isInside(range, line.range))}
      names={line.cite && !line.cited && !line.result ? citableNames(result, declaration, line.cite) : []}
    />
  )
  return (
    <>
      <DistinctVariables groups={dvars} />
      <table className="statement table table-sm mt-2">
        <tbody>
          {hyps.map((hyp, i) => <tr key={i}><th>!{i}</th><td /><td><Term term={hyp} /></td></tr>)}
          <tr><th title="結論">⇒</th><td /><td><Term term={concl} /></td></tr>
        </tbody>
        {proof.length !== 0 && (
          <tbody className="table-group-divider">{[...keys].map((key, i) => toLine(key, proof[i]))}</tbody>
        )}
      </table>
    </>
  )
}

interface LineProps {
  line: JsonLine
  concl: JsonTerm | null      // 定理的結論
  diagnostics: Diagnostic[]   // 這一行的錯誤
  names: string[]             // 找不到引用的 statement 時，開頭相同的名稱
}

/** 點一下展開或收回 substitution。沒有結果時說明還缺什麼。 */
function Line({ line, concl, diagnostics, names }: LineProps) {
  const { name, cite, args, subst, cited, result } = line
  const [expanded, setExpanded] = useState(false)
  const label = name ?? '?'
  const expandable = subst.length !== 0
  return (
    <tr className={expandable ? 'expandable' : ''} onClick={expandable ? () => setExpanded(!expanded) : undefined}>
      {/* 按鈕讓鍵盤也能操作，按下時由整列的 onClick 處理 */}
      <th>{expandable ? <button aria-expanded={expanded} title="substitution">{label}</button> : label}</th>
      <td>{cite || '?'} {args.join(' ')}</td>
      <td>
        {cited ? <Cited line={line} cited={cited} />
          : cite && !result ? <UnknownStatement cite={cite} names={names} />
          : <Term term={result} />}
        {diagnostics.some(({ code }) => code === 'CONCLUSION_MISMATCH') && (
          <div><span className="text-danger small">結論應該是</span> <Term term={concl} /></div>
        )}
        {diagnostics.filter(({ code }) => !EXPLAINED.has(code)).map(({ message }, i) => (
          <div key={i} className="text-danger small">{message}</div>
        ))}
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

/** 引用的 statement，還沒決定的變數是半透明的，以及每個 arg 是否符合它的 hypothesis。 */
function Cited({ line: { args, checks }, cited: { hyps, concl } }: { line: JsonLine; cited: NonNullable<JsonLine['cited']> }) {
  return (
    <>
      <div className="cited">
        {hyps.map((hyp, i) => {
          const check = checks.at(i)
          const isWrong = check?.status === 'mismatch' || check?.status === 'unknown'
          return (
            <div key={i}>
              <span className={isWrong ? 'text-danger' : ''} title={check ? undefined : '還沒寫'}>{check ? args[i] : '?'}</span>
              <div>
                <Term term={hyp} />
                {check?.status === 'mismatch' && <div><span className="text-danger small">但 {args[i]} 是</span> <Term term={check.term} /></div>}
                {check?.status === 'unknown' && <div className="text-danger small">沒有 {args[i]}</div>}
                {check?.status === 'unproved' && <div className="text-body-secondary small">{args[i]} 還沒有結果</div>}
              </div>
            </div>
          )
        })}
        <div><span title="結論">⇒</span><Term term={concl} /></div>
      </div>
      {args.length > hyps.length && <div className="text-danger small">多了 {args.slice(hyps.length).join(' ')}</div>}
    </>
  )
}

function UnknownStatement({ cite, names }: { cite: string; names: string[] }) {
  return (
    <span className="small">
      <span className="text-danger">沒有可以引用的 <span className="font-monospace">{cite}</span></span>
      {names.length !== 0 && (
        <span className="text-body-secondary">
          ，開頭相同的有 {names.slice(0, MAX_NAMES).map((name, i) => <span key={name}>{i !== 0 && '、'}<span className="font-monospace">{name}</span></span>)}
          {names.length > MAX_NAMES && ' …'}
        </span>
      )}
    </span>
  )
}
