import type { CheckResult, Declaration } from 'mmv3'
import type { Check } from 'mmv3-view'
import { useState } from 'react'
import { compareNames } from './path.ts'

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

/** 檢查完之前是上一次的結果，否則每次輸入畫面都會閃一下。 */
export function useLastCheck(check: Check | undefined): Check | undefined {
  const [last, setLast] = useState(check)
  if (check && check !== last) setLast(check)
  return check ?? last
}
