import { useSyncExternalStore } from 'react'

// 網址的 # 後面是目前的存檔，封面沒有。所以重新整理會留在遊戲裡，「上一頁」會回到封面

export function useRoute(): string {
  return useSyncExternalStore(subscribe, () => location.hash.slice(1))
}

/** id 是空的時候回到封面。 */
export function goTo(id: string): void {
  location.hash = id
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}
