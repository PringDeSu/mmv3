import { checkProject, type CheckResult, type Declaration } from 'mmv3'
import { useEffect, useMemo, useState } from 'react'
import type { Files } from './files.ts'

const DELAY = 300             // 停止輸入多久後檢查

export interface Check {
  entry: string               // 從哪個檔案開始檢查
  loaded: ReadonlySet<string> // 檢查時讀了哪些檔案
  result: CheckResult
}

export function checkFrom(files: Files, entry: string): Check {
  const loaded = new Set<string>()
  const result = checkProject(entry, (path) => {
    const source = files.get(path)
    if (source !== undefined) loaded.add(path)
    return source
  })
  return { entry, loaded, result }
}

/**
 * 游標前面最近的宣告，都沒有時是檔案的第一個。
 * 不能只找範圍包含游標的：寫到一半時，範圍只到最後一個字，游標常常在它後面的空白。
 */
export function declarationAt({ declarations }: CheckResult, file: string, cursor: number): Declaration | undefined {
  const own = declarations.filter((declaration) => declaration.file === file)
  return own.findLast(({ range }) => range.from <= cursor) ?? own[0]
}

/**
 * 從起點檢查；起點用不到目前的檔案時，改從目前的檔案開始。
 * 檔案有任何改變時會先回傳 undefined，直到檢查完新的內容，所以不會拿到舊的結果。
 */
export function useCheck(files: Files, start: string | undefined, current: string | undefined): Check | undefined {
  const [settled, setSettled] = useState(files)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(files), DELAY)
    return () => clearTimeout(timer)
  }, [files])

  const book = useMemo(
    () => (start !== undefined && settled.has(start) ? checkFrom(settled, start) : undefined),
    [settled, start],
  )
  const own = useMemo(
    () => (current !== undefined && settled.has(current) && !book?.loaded.has(current) ? checkFrom(settled, current) : undefined),
    [settled, current, book],
  )
  return settled === files ? own ?? book : undefined
}
