import type { CheckResult, Declaration } from 'mmv3'
import { Books, checkOpen, type Check } from 'mmv3-view'
import { useEffect, useMemo, useState } from 'react'
import { compareNames, type Files } from './files.ts'

const DELAY = 300             // 停止輸入多久後檢查

/**
 * 游標前面最近的宣告，都沒有時是檔案的第一個。
 * 不能只找範圍包含游標的：寫到一半時，範圍只到最後一個字，游標常常在它後面的空白。
 */
export function declarationAt({ declarations }: CheckResult, file: string, cursor: number): Declaration | undefined {
  const own = declarations.filter((declaration) => declaration.file === file)
  return own.findLast(({ range }) => range.from <= cursor) ?? own[0]
}

/**
 * file 看得到的宣告，最近的在最前面。
 * 章節檔自己沒有看得到的檔案，所以列出全部。沒有名稱的宣告不能引用，不列出。
 */
export function visibleDeclarations({ declarations, visibleFiles }: CheckResult, file: string): Declaration[] {
  const visible = visibleFiles(file)
  return declarations.filter(({ file, name }) => name !== undefined && (!visible || visible.has(file))).reverse()
}

/** 名稱以 prefix 開頭的宣告，不分大小寫，依名稱排序。沒有 prefix 時順序不變。 */
export function searchDeclarations(declarations: Declaration[], prefix: string): Declaration[] {
  if (prefix === '') return declarations
  const start = prefix.toLowerCase()
  return declarations
    .filter(({ name }) => name?.toLowerCase().startsWith(start))
    .sort((a, b) => compareNames(a.name!, b.name!))
}

/** declaration 的證明可以引用、名稱以 prefix 開頭的 statement，依名稱排序。 */
export function citableNames(result: CheckResult, declaration: Declaration, prefix: string): string[] {
  const declarations = result.declarations.slice(0, result.declarations.indexOf(declaration))
  return searchDeclarations(visibleDeclarations({ ...result, declarations }, declaration.file), prefix)
    .filter(({ kind, ok }) => ok && (kind === 'axiom' || kind === 'theorem'))
    .map(({ name }) => name!)
}

/** 檢查完之前是上一次的結果，否則每次輸入畫面都會閃一下。 */
export function useLastCheck(check: Check | undefined): Check | undefined {
  const [last, setLast] = useState(check)
  if (check && check !== last) setLast(check)
  return check ?? last
}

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
