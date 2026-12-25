// 點引用時，如果定理在其他檔案，捲動到它的卡片。
// 內建的預覽會打開那個檔案，但只認得寫在 Markdown 裡的標題和 id，不認得卡片的 id，所以會停在最上面。
// 同一個檔案裡的連結不用處理。這個檔案在一般的 Markdown 預覽也會載入，沒有點過引用時什麼都不做。

const KEY = 'mmv3.target'

window.addEventListener('click', (event) => {
  const link = event.target instanceof Element && event.target.closest('.mmv3-cite > a')
  const [file, id] = link ? link.getAttribute('data-href').split('#') : []
  if (!file || !id.startsWith('mmv3-')) return
  // 預覽換成其他檔案時會重新載入，但儲存的內容還在
  sessionStorage.setItem(KEY, id)
  setTimeout(() => sessionStorage.removeItem(KEY), 5000)      // 設定成用編輯器打開連結時，這個頁面不會重新載入
}, true)

const id = sessionStorage.getItem(KEY)
if (id !== null) {
  sessionStorage.removeItem(KEY)
  window.addEventListener('load', async () => {
    // 內建的預覽等圖片載入後會捲到最上面，要在它之後
    await Promise.all([...document.images].filter(({ complete }) => !complete).map((image) =>
      new Promise((resolve) => ['load', 'error'].forEach((type) => image.addEventListener(type, resolve)))))
    setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50)
  })
}
