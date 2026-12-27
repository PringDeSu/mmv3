import type { ReactNode } from 'react'
import Contents from './Contents.tsx'
import { useText } from './i18n.ts'
import type { OutlineItem } from './outline.ts'
import { ownName } from './ownFiles.ts'

interface Props {
  outline: readonly OutlineItem[]
  counts: ReadonlyMap<string, { added: number; total: number }>
  own: readonly string[]                // 自己的檔案，路徑
  pending: readonly string[]            // 不再成立的宣告，名稱
  current: string
  canEdit: boolean
  onOpen: (path: string) => void
  onCreate: () => void
  onRename: (path: string) => void
  onDelete: (path: string) => void
  onPending: (name: string) => void
  onDropPending: (name: string) => void
}

/** 地圖的檔案、自己的檔案，以及不再成立的宣告。 */
export default function Sidebar(props: Props) {
  const { outline, counts, own, pending, current, canEdit, onOpen, onCreate, onRename, onDelete, onPending, onDropPending } = props
  const text = useText()
  return (
    <nav className="sidebar border-end overflow-auto p-2" aria-label={text.files}>
      <Contents items={outline} current={current} counts={counts} onOpen={onOpen} />
      <Section title={text.ownFiles} button={canEdit && <Action icon="+" label={text.newFile} onClick={onCreate} />}>
        {own.map((path) => (
          <Row key={path} name={ownName(path)} isCurrent={path === current} onClick={() => onOpen(path)}>
            {canEdit && <Action icon="✎" label={text.rename} onClick={() => onRename(path)} />}
            {canEdit && <Action icon="×" label={text.remove} onClick={() => onDelete(path)} />}
          </Row>
        ))}
      </Section>
      {pending.length !== 0 && (
        <Section title={text.pending} help={text.pendingHelp}>
          {pending.map((name) => (
            <Row key={name} name={<><span className="text-danger">✗</span> {name}</>} onClick={() => onPending(name)}>
              {canEdit && <Action icon="×" label={text.dropPending(name)} onClick={() => onDropPending(name)} />}
            </Row>
          ))}
        </Section>
      )}
    </nav>
  )
}

function Section({ title, help, button, children }: { title: string; help?: string; button?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-3 pt-2 border-top">
      <div className="d-flex align-items-center ps-2">
        <h2 className="h6 mb-1 me-auto" title={help}>{title}</h2>
        {button}
      </div>
      <ul className="contents">{children}</ul>
    </section>
  )
}

function Row({ name, isCurrent = false, onClick, children }: { name: ReactNode; isCurrent?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <li className={`own-row ${isCurrent ? 'active' : ''}`}>
      <button className="contents-item" aria-current={isCurrent} onClick={onClick}><span className="contents-title">{name}</span></button>
      {children}
    </li>
  )
}

export function Action({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return <button className="game-action" title={label} aria-label={label} onClick={onClick}>{icon}</button>
}
