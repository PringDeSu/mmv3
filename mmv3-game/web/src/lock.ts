// 同一份存檔同時只有一個分頁可以修改，否則會互相覆蓋。
// 不是 https 或 localhost 的網頁沒有 Web Locks，這時不檢查

const nameOf = (id: string) => `mmv3-game:${id}`
const PATIENCE = 300          // 重新整理時，舊的網頁可能還沒放開

/**
 * 拿到之後執行 run，它結束或 signal 取消時放開。另一個分頁正在使用時先執行 onWait，之後輪到了仍然會執行 run。
 */
export async function holdSave(id: string, signal: AbortSignal, onWait: () => void, run: () => Promise<void>): Promise<void> {
  if (!navigator.locks) return run()
  const timer = setTimeout(() => !signal.aborted && onWait(), PATIENCE)
  try {
    await navigator.locks.request(nameOf(id), { signal }, () => {
      clearTimeout(timer)
      return run()
    })
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {
    clearTimeout(timer)
  }
}

/** 沒有分頁正在使用時才執行 run，回傳有沒有執行。 */
export async function whenUnused(id: string, run: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks) return run().then(() => true)
  return navigator.locks.request(nameOf(id), { ifAvailable: true }, (lock) => (lock ? run().then(() => true) : false))
}
