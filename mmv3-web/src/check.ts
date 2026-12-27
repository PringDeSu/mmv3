import { Books, checkOpen, type Check } from 'mmv3-view'
import { useEffect, useMemo, useState } from 'react'
import type { Files } from './files.ts'

const DELAY = 300             // 停止輸入多久後檢查

/**
 * 從起點檢查；起點用不到目前的檔案時，改從它所屬的最外層章節檔開始。沒有打開檔案時檢查起點。
 * 檔案有任何改變時會先回傳 undefined，直到檢查完新的內容，所以不會拿到舊的結果。
 */
export function useCheck(files: Files, start: string | undefined, current: string | undefined): Check | undefined {
  const [settled, setSettled] = useState(files)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(files), DELAY)
    return () => clearTimeout(timer)
  }, [files])

  const checkFile = useMemo(() => {
    const read = (path: string) => settled.get(path)
    const books = new Books()
    books.update(settled.keys(), read)
    const checks = new Map<string, Check | undefined>()     // 切換檔案時不用重新檢查同一本書
    return (path: string) => checkOpen([path], books, read, () => start, checks).get(path)
  }, [settled, start])
  const shown = current ?? start
  const check = useMemo(() => (shown === undefined ? undefined : checkFile(shown)), [checkFile, shown])
  return settled === files ? check : undefined
}
