import type { Check } from 'mmv3-view'
import morphdom from 'morphdom'
import { use, useLayoutEffect, useMemo, useRef, type MouseEvent } from 'react'
import { useLastCheck } from './check.ts'
import { resolveLink, toHtml } from './markdown.ts'
import { LanguageContext, useText } from './text.ts'

// 上次打開連結的時間。按兩下連結時，第二下會點到打開之後的內容，不能當成「跳到那一行」
let followedAt = -Infinity

interface Props {
  check: Check | undefined      // undefined 代表還在檢查
  path: string
  line: number | undefined      // 編輯器的游標在第幾行，從 0 開始。還不知道時是 undefined
  dark: boolean
  onOpen: (path: string, anchor: string) => void
}

/** 整個檔案排版後的內容，跟著編輯器的游標捲動。換檔案時要用 key 重新建立，才會從最上面開始。 */
export default function Preview({ check, path, line, dark, onOpen }: Props) {
  const text = useText()
  const language = use(LanguageContext)
  const page = useRef<HTMLDivElement>(null)
  const last = useLastCheck(check)
  const html = useMemo(() => last && toHtml(last, path, language), [last, path, language])

  useLayoutEffect(() => {
    if (html !== undefined) update(page.current!, html)
  }, [html])

  useLayoutEffect(() => {
    // 檢查完之前，畫面和編輯器的行號對不上
    if (check && line !== undefined) follow(page.current!, line)
  }, [check, line])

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
    followedAt = event.timeStamp
    onOpen(found.path, found.anchor)
  }

  /** 按兩下時，編輯器的游標跳到那一行。 */
  const goToLine = ({ target, timeStamp }: MouseEvent) => {
    if (timeStamp - followedAt < 500) return
    const line = (target as Element).closest<HTMLElement>('[data-line]')?.dataset.line
    if (line !== undefined) onOpen(path, `L${Number(line) + 1}`)
  }

  return (
    <article className={`preview ${dark ? 'vscode-dark' : ''}`} aria-busy={!check} onClick={followLink} onDoubleClick={goToLine}>
      {html === undefined && <p className="text-body-secondary">{text.checking}</p>}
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

/** 標出原檔第 line 行的內容，看不到時捲動過去。 */
function follow(page: HTMLElement, line: number): void {
  const found = [...page.querySelectorAll<HTMLElement>('[data-line]')].findLast(({ dataset }) => Number(dataset.line) <= line)
  // 收合起來的看不到，改標出最外層的那一個
  let current = found
  for (let node = found?.parentElement; node && node !== page; node = node.parentElement) if (node instanceof HTMLDetailsElement && !node.open) current = node
  page.querySelector('.current')?.classList.remove('current')
  current?.classList.add('current')

  const pane = page.closest('.preview-pane')!
  if (!current) return pane.scrollTo(0, 0)
  const { top, bottom, height } = pane.getBoundingClientRect()
  const shown = current.getBoundingClientRect()
  // 比畫面還高的，例如很長的程式碼，看得到一部分就好
  const isTall = shown.height > height
  const isVisible = isTall ? shown.bottom > top && shown.top < bottom : shown.top >= top && shown.bottom <= bottom
  if (!isVisible) current.scrollIntoView({ block: isTall ? 'start' : 'center' })
}
