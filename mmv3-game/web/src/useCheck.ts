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
    work: Files               // 蓋過 pages 的，以及自己的檔案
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

  const isSettled = settled === work
  const files = useMemo(() => new Map([...[...pages].map(([path, { content }]) => [path, content] as const), ...settled]), [pages, settled])
  // 還在等待時不能檢查：剛建立的檔案還不在 files 裡
  return useMemo(() => {
    if (!isSettled) return undefined
    const readOnly = path === ELSEWHERE || pages.get(path)?.readOnly === true
    const found = preview(session, path, path === ELSEWHERE ? elsewhere : files.get(path)!, { files, readOnly })
    return {
      ...found,
      mark: (declaration: Parameters<Preview['stateOf']>[0]) => {
        const state = found.stateOf(declaration)
        return state && toMark(state, text)
      },
    }
  }, [isSettled, session, path, elsewhere, files, pages, text])
}
