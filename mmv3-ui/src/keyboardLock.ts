import { useEffect, useSyncExternalStore } from 'react'

// Ctrl+W 是瀏覽器保留的快捷鍵，只有網頁進入全螢幕時，才能請瀏覽器交給我們處理

// 只有 Chrome 和 Edge 有，TypeScript 沒有它的型別
const { keyboard } = navigator as Navigator & { keyboard?: { lock(codes: string[]): Promise<void> } }

/** 進入全螢幕並鎖定。要在點擊或按鍵的當下呼叫。瀏覽器不允許或不支援時回傳 false。 */
export async function lockKeyboard(): Promise<boolean> {
  let supported = keyboard !== undefined
  try {
    // Vim 常用 Esc，沒有一起鎖定的話，按一下就會離開全螢幕
    await keyboard?.lock(['KeyW', 'Escape'])
    await document.documentElement.requestFullscreen({
      // Firefox 和 Safari 的方式。不支援的瀏覽器不會讀取這個選項
      get keyboardLock() {
        supported = true
        return 'browser' as const
      },
    })
    if (!supported) await document.exitFullscreen()
    return supported
  } catch {
    return false
  }
}

/** 需要鎖定時不讓 Ctrl+W 關閉分頁，不需要時離開全螢幕。回傳目前是否在全螢幕，也就是鎖定有沒有作用。 */
export function useKeyboardLock(wanted: boolean): boolean {
  useEffect(() => {
    if (!wanted) return
    // 編輯器會先處理。這裡是為了游標在其他地方的時候
    const block = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.code === 'KeyW') event.preventDefault()
    }
    window.addEventListener('keydown', block)
    return () => {
      window.removeEventListener('keydown', block)
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [wanted])
  return useSyncExternalStore(subscribe, () => document.fullscreenElement !== null)
}

function subscribe(listener: () => void): () => void {
  document.addEventListener('fullscreenchange', listener)
  return () => document.removeEventListener('fullscreenchange', listener)
}
