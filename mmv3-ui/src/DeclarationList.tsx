import { toJson, type JsonDeclaration } from 'mmv3'
import type { Check, Mark } from 'mmv3-view'
import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react'
import { searchDeclarations, useLastCheck, visibleDeclarations } from './check.ts'
import { DistinctVariables, Outcome, Sentence, TypeColor } from './display.tsx'
import TeX from './TeX.tsx'
import { useText } from './text.ts'

const STEP = 50               // 公式的排版很慢，所以一次只顯示一部分

interface Props {
  check: Check | undefined    // undefined 代表還在檢查
  file: string
  isOpen: boolean             // 收合時只剩下搜尋框
  onToggle: (isOpen: boolean) => void
  onOpen: (path: string, position: number) => void
  action?: (declaration: JsonDeclaration) => ReactNode      // 每一列最後面的按鈕，例如移除
}

/** 目前的檔案看得到的所有宣告。 */
export default function DeclarationList({ check, file, isOpen, onToggle, onOpen, action }: Props) {
  const text = useText()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(STEP)
  const scroller = useRef<HTMLDivElement>(null)

  const last = useLastCheck(check)
  const visible = useMemo(() => (last ? visibleDeclarations(last.result, file) : []), [last, file])
  const prefix = useDeferredValue(query.trim())     // 列表晚一點更新，輸入才不會卡住
  const found = useMemo(() => searchDeclarations(visible, prefix), [visible, prefix])
  const rows = useMemo(
    () => (last && isOpen ? toJson({ ...last.result, declarations: found.slice(0, limit) }).declarations : []),
    [last, isOpen, found, limit],
  )

  return (
    <section className={`declaration-list border-top d-flex flex-column ${isOpen ? '' : 'collapsed'}`} aria-label={text.declarations}>
      <div className="d-flex align-items-center gap-2 px-3 py-2">
        <input className="form-control form-control-sm" type="search" placeholder={text.search} aria-label={text.search}
          value={query} onChange={(event) => {
            setQuery(event.target.value)
            setLimit(STEP)
            onToggle(true)
            scroller.current?.scrollTo(0, 0)
          }} />
        <span className="text-body-secondary small text-nowrap" role="status">{text.found(found.length)}</span>
        <button className="list-toggle" title={isOpen ? text.collapse : text.expand} aria-label={text.declarations} aria-expanded={isOpen}
          onClick={() => onToggle(!isOpen)}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5.5l5 5 5-5" />
          </svg>
        </button>
      </div>
      <div ref={scroller} hidden={!isOpen} className={`overflow-auto px-3 ${check ? '' : 'opacity-50'}`} aria-busy={!check}>
        {rows.length === 0 && last && (
          <p className="text-body-secondary">{prefix === '' ? text.nothingVisible : text.noMatch(prefix)}</p>
        )}
        <table className="declarations table table-sm mb-2">
          <tbody>{rows.map((declaration, i) => <Row key={i} declaration={declaration} mark={last?.mark?.(declaration)} checked={check !== undefined} onOpen={onOpen} action={action} />)}</tbody>
        </table>
        {found.length > limit && (
          <button className="btn btn-sm btn-outline-secondary w-100 mb-2" onClick={() => setLimit(limit + STEP)}>
            {text.showMore(found.length - limit)}
          </button>
        )}
      </div>
    </section>
  )
}

function Row({ declaration, mark, checked, onOpen, action }: { declaration: JsonDeclaration; mark: Mark | undefined; checked: boolean } & Pick<Props, 'onOpen' | 'action'>) {
  const { file, kind, name, nameRange, ok, type, symbol, statement } = declaration
  return (
    <tr>
      <td className="text-body-secondary">{symbol?.isVar ? 'var' : kind}</td>
      <td className="font-monospace">
        <button className="declaration-name" title={file} onClick={() => onOpen(file, nameRange?.from ?? 0)}>{name}</button>
      </td>
      <td>
        {type && <TypeColor color={type.color} />}
        {symbol && (
          <>
            <TeX latex={symbol.latex} />
            <span className="ms-3 text-body-secondary small font-monospace">
              {symbol.type}{symbol.params.length !== 0 && ` (${symbol.params.join(', ')})`}
            </span>
          </>
        )}
        {statement && (
          <>
            {statement.hyps.map((hyp, i) => <span key={i}>{i !== 0 && <span className="me-2">,</span>}<Sentence term={hyp} /></span>)}
            {statement.hyps.length !== 0 && <span className="mx-2 text-body-secondary">⇒</span>}
            <Sentence term={statement.concl} />
            <DistinctVariables groups={statement.dvars} />
          </>
        )}
      </td>
      <td>{checked && <Outcome ok={ok} mark={mark} />}</td>
      {action && <td>{checked && action(declaration)}</td>}
    </tr>
  )
}
