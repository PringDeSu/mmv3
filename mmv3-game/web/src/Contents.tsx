import { useText } from './i18n.ts'
import type { OutlineItem } from './outline.ts'

interface Props {
  items: readonly OutlineItem[]
  current: string
  counts: ReadonlyMap<string, { added: number; total: number }>      // 沒有定理的檔案不在裡面
  onOpen: (path: string) => void
}

/** 書的所有檔案，依 include 的順序。章節檔是資料夾的標題。 */
export default function Contents(props: Props) {
  const { items, current, counts, onOpen } = props
  return (
    <ul className="contents">
      {items.map(({ path, title, items }) => {
        const row = (
          <button className={`contents-item ${path === current ? 'active' : ''}`} title={path} aria-current={path === current} onClick={(event) => {
            event.preventDefault()      // 點選標題只打開檔案，收合要按旁邊的三角形
            onOpen(path)
          }}>
            <span className="contents-title">{title}</span>
            <Count {...counts.get(path)} />
          </button>
        )
        return (
          <li key={path}>
            {items ? (
              <details open>
                <summary>{row}</summary>
                <Contents {...props} items={items} />
              </details>
            ) : row}
          </li>
        )
      })}
    </ul>
  )
}

function Count({ added = 0, total = 0 }: { added?: number; total?: number }) {
  const text = useText()
  if (total === 0) return null
  return (
    <span className={`small ${added === total ? 'text-success' : 'text-body-secondary'}`} title={text.added(added, total)}>
      {added === total ? '✓' : `${added}/${total}`}
    </span>
  )
}
