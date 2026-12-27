import { useEffect, useState } from 'react'

// 介面的設定，所有的存檔共用。名稱的開頭不能和 mmv3-web 的相同，因為可能放在同一個網域

const PREFIX = 'mmv3-game:'

export function useSetting(name: string, initial: string) {
  const [value, setValue] = useState(() => read(name) ?? initial)
  useEffect(() => write(name, value), [name, value])
  return [value, setValue] as const
}

// 瀏覽器設定成不能存資料時，使用 localStorage 就會 throw

function read(name: string): string | undefined {
  try {
    return localStorage.getItem(PREFIX + name) ?? undefined
  } catch {
    return undefined
  }
}

function write(name: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + name, value)
  } catch {
    // 只是下次打開時要重新設定
  }
}
