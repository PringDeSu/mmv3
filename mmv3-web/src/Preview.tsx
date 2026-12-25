import type { Check } from 'mmv3-view'
import morphdom from 'morphdom'
import { useLayoutEffect, useMemo, useRef, type MouseEvent } from 'react'
import { useLastCheck } from './check.ts'
import { resolveLink, toHtml } from './markdown.ts'

interface Props {
  check: Check | undefined      // undefined 代表還在檢查
  path: string
  anchor: string | undefined    // 打開之後捲動到哪裡
  dark: boolean
  onOpen: (path: string, anchor: string) => void
}

/** 整個檔案排版後的內容。換檔案時要用 key 重新建立，才會從 anchor 或最上面開始。 */
export default function Preview({ check, path, anchor, dark, onOpen }: Props) {
  const page = useRef<HTMLDivElement>(null)
  const target = useRef(anchor)         // 還沒捲動過去的位置
  const last = useLastCheck(check)
  const html = useMemo(() => last && toHtml(last, path), [last, path])

  useLayoutEffect(() => {
    if (html === undefined) return
    update(page.current!, html)
    if (target.current !== undefined) scrollTo(page.current!, target.current)
    target.current = undefined
  }, [html])

  const followLink = (event: MouseEvent) => {
    const link = (event.target as Element).closest('a')
    const href = link?.getAttribute('href')
    if (!link || typeof href !== 'string') return
    const found = resolveLink(path, href)
    if (!found) {
      link.target = '_blank'            // 外部網站，由瀏覽器打開
      return
    }
    event.preventDefault()
    if (found.path === path) scrollTo(page.current!, found.anchor)
    else onOpen(found.path, found.anchor)
  }

  return (
    <article className={`preview ${dark ? 'vscode-dark' : ''}`} aria-busy={!check} onClick={followLink}>
      {html === undefined && <p className="text-body-secondary">檢查中…</p>}
      {/* 內容由 morphdom 更新，React 不能在裡面放東西 */}
      <div ref={page} />
    </article>
  )
}

/** 只更新改變的部分。直接換掉整頁的話，展開的 substitution 會收回。 */
function update(page: HTMLElement, html: string): void {
  const next = document.createElement('div')
  next.innerHTML = html
  morphdom(page, next, {
    childrenOnly: true,
    onBeforeElUpdated: (from, to) => {
      if (from.isEqualNode(to)) return false
      if (from instanceof HTMLDetailsElement && from.open) to.setAttribute('open', '')
      return true
    },
  })
}

/** Markdown 的定理有 id；.mmv3 的是 L 加上行號，因為 VS Code 用編輯器打開它。找不到時不捲動。 */
function scrollTo(page: HTMLElement, anchor: string): void {
  if (anchor === '') return
  const [, line] = /^L(\d+)$/.exec(anchor) ?? []
  page.querySelector(line ? `[data-line="${Number(line) - 1}"]` : `#${CSS.escape(anchor)}`)?.scrollIntoView()
}
