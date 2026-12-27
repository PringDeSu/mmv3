import type { Check } from 'mmv3-view'
import { useEffect, useMemo, useState } from 'react'
import { ELSEWHERE, preview, type Preview, type Session } from '../../src/index.ts'
import type { Page } from './game.ts'
import type { Text } from './i18n.ts'
import type { Files } from './import.ts'
import { toMark } from './marks.ts'

const DELAY = 300             // 停止輸入多久後檢查

export type GameCheck = Preview & Check

/** 現在提交 path 的話會怎樣。修改之後會先回傳 undefined，直到檢查完新的內容，所以不會拿到舊的結果。 */
export function useCheck(
  { session, work, pages, path, elsewhere, text }: {
    session: Session
    work: Files
    pages: ReadonlyMap<string, Page>
    path: string
    elsewhere: string         // path 是 ELSEWHERE 時的內容
    text: Text
  },
): GameCheck | undefined {
  const [settled, setSettled] = useState(work)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(work), DELAY)
    return () => clearTimeout(timer)
  }, [work])

  const files = useMemo(() => new Map([...pages].map(([path, { content }]) => [path, settled.get(path) ?? content])), [pages, settled])
  const found = useMemo(
    () => preview(session, path, path === ELSEWHERE ? elsewhere : files.get(path)!, { files, readOnly: pages.get(path)?.readOnly ?? true }),
    [session, path, elsewhere, files, pages],
  )
  const check = useMemo(() => ({
    ...found,
    mark: (declaration: Parameters<Preview['stateOf']>[0]) => {
      const state = found.stateOf(declaration)
      return state && toMark(state, text)
    },
  }), [found, text])
  return settled === work ? check : undefined
}
