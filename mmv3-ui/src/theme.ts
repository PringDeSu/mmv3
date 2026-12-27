import { useLayoutEffect, useSyncExternalStore } from 'react'

const system = matchMedia('(prefers-color-scheme: dark)')

/** 套用主題，回傳實際上是不是深色。setting 是 "light"、"dark"，其他值都代表跟隨系統。 */
export function useDarkMode(setting: string): boolean {
  const systemDark = useSyncExternalStore(subscribe, () => system.matches)
  const dark = setting === 'dark' || (setting !== 'light' && systemDark)
  // 第一次由使用它的 index.html 設定，畫面才不會閃一下。這裡處理之後的改變
  useLayoutEffect(() => {
    document.documentElement.dataset.bsTheme = dark ? 'dark' : 'light'
  }, [dark])
  return dark
}

function subscribe(listener: () => void): () => void {
  system.addEventListener('change', listener)
  return () => system.removeEventListener('change', listener)
}
