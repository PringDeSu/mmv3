import { useSyncExternalStore } from 'react'

// 網址的 # 後面是目前的存檔，封面沒有。所以重新整理會留在遊戲裡，「上一頁」會回到封面

export function useRoute(): string {
  return useSyncExternalStore(subscribe, () => decode(location.hash.slice(1)))
}

/** 下載版的 id 是資料夾的名稱，可能有空格和中文。 */
export function linkTo(id: string): string {
  return `#${encodeURIComponent(id)}`
}

/** id 是空的時候回到封面。 */
export function goTo(id: string): void {
  location.hash = linkTo(id)
}

function decode(hash: string): string {
  try {
    return decodeURIComponent(hash)
  } catch {
    return hash         // 自己輸入的網址，會說沒有這份存檔
  }
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}
