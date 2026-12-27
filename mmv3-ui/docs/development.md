# 開發文件：mmv3-ui

使用方式見 [README](../README.md)。所有 repo 的分工、版本和發布方式見 [mmv3 的開發文件](../../mmv3/docs/development.md)。

## 內容

| 檔案 | 用途 |
|---|---|
| `Editor.tsx`、`language.ts` | CodeMirror，上色、縮排、新增區塊 |
| `outcomes.ts`、`navigation.ts`、`vim.ts` | 行號旁的 ✓ 和 ✗，跳到定義，Vim 的按鍵 |
| `Preview.tsx`、`markdown.ts` | 預覽：更新畫面和捲動，產生 HTML |
| `DeclarationList.tsx`、`display.tsx`、`TeX.tsx` | 看得到的宣告的列表與搜尋 |
| `check.ts` | 列表的內容，以及檢查完之前保留上一次的結果 |
| `Settings.tsx`、`MessageBox.tsx` | 設定、代替瀏覽器對話框的訊息 |
| `text.ts` | 元件的文字，英文和中文，以及目前的語言 |
| `theme.ts`、`keyboardLock.ts` | 深色模式，在全螢幕時鎖定 Ctrl+W |
| `marks.ts` | 卡片外面的符號和顏色 |
| `path.ts` | 副檔名和名稱的順序 |
| `ui.css` | 元件的樣式，已經包含 Bootstrap、mmv3-view 和 KaTeX 的 |
| `vite.ts` | 給 `vite.config.ts` 用的 `shareModules` |

## 不能破壞的規則

1. **只顯示 mmv3-view 的 `Check`，不決定怎麼檢查。** mmv3-web 從檔案檢查，mmv3-game 用 environment 檢查，兩邊使用相同的元件。
2. **不讀寫瀏覽器儲存的內容，也不知道檔案存在哪裡。** 要記住的設定由使用它的程式傳入。
3. **檔案的內容不可信任**，見[預覽](#預覽)的「安全」。
4. **文字要有中文和英文**，測試會檢查兩邊的參數相同。語言由 `LanguageContext` 決定，使用它的程式也用它選擇自己的文字。

## 編輯器

**上色和縮排**

- Markdown 使用 `@codemirror/lang-markdown`，把 mmv3 的語言交給它，清單和引用裡的區塊也會上色。
- 縮排只看 mmv3 的部分，說明文字裡的 `(` 不影響。寫到一半時語法樹常常不完整，所以直接數括號，從最近的宣告開始算。
- 清單裡的區塊對齊開頭的 ` ``` `，否則按 Enter 會離開清單。

**行號旁的 ✓ 和 ✗**

- 每行只有一個，那一行的宣告全部通過才是 ✓。
- `Check` 有 `mark` 時，由使用它的程式決定符號，列表也相同。見 [mmv3-view](../../mmv3-view/README.md#自己決定符號)。
- 輸入時跟著宣告的第一個字移動，檢查完再換成新的。編輯器的內容要和檢查時相同才能更新，否則位置可能不存在。

**跳到定義**

- Ctrl+點擊（Mac 是 Cmd），Vim 用 `gd` 或 Ctrl+]。不用 F12，瀏覽器會打開開發者工具。找不到定義時也要取消 CodeMirror 原本的動作，否則會新增游標。
- 說明文字裡的連結也用同樣的按鍵打開。外部網站只接受 `http:` 和 `https:`，因為檔案可能來自別人的 ZIP。
- 跳回來用「← 返回」按鈕，Vim 用 Ctrl+O。沒有可以回去的位置時，Ctrl+O 維持 Vim 原本的作用。
- 按鍵用到的函式放在 `WeakMap`，不放在 `extensions`。它們常常改變，而換 `extensions` 會重新設定整個編輯器。

**其他**

- 換檔案時編輯器會重新建立。每個檔案離開時的游標和復原紀錄存在 `Editor.tsx` 的 `states`，以路徑區分，重新整理網頁後就沒有了。不同專案有相同的路徑時，要用 `project` 分辨，否則復原會變成另一個專案的內容。
- 新增區塊用 Alt+Enter 或編輯器下面的按鈕，位置由 `newBlock` 決定。沒有使用 `@codemirror/autocomplete` 的 `snippet`，因為它不會處理清單，也不會避開其他區塊。

## 預覽

`markdown.ts` 產生整頁的 HTML，`Preview.tsx` 放到畫面上。內容來自 `check.sources`，不是編輯器，卡片才會和文字相符。

**安全**：VS Code 的預覽有隔離，這裡沒有。匯入別人的 ZIP 時，裡面的 `<img onerror=…>` 可以讀取或刪除所有檔案，所以 HTML 都顯示成純文字，只有 `<details>` 和 `<summary>` 例外，用來收合提示：

- 不能有任何屬性，因為 `ontoggle` 之類的可以執行程式。
- 要成對，而且兩邊在同一層。不成對的顯示成文字，否則少了 `</details>` 時，後面的卡片會全部藏起來。
- 要自己一行。段落中間的仍然是文字。

但不能用 `html: false`，它不是「隱藏 HTML」，而是「不認得 HTML」。用註解藏起來的證明會顯示出來，但核心沒有檢查它。所以用 `html: true` 判斷結構，再改寫 `html_block` 和 `html_inline`。

**更新**：每次檢查完都會產生整頁的 HTML，用 `morphdom` 只更新改變的部分，展開的 substitution 才不會收回。

**捲動**

- 每一段、每個宣告和每一行證明都有 `data-line`。游標換行或檢查完時，標出不超過游標行號的最後一個。
- 已經看得到就不捲動，否則畫面會一直跳。
- 收合起來的內容不會自動展開，改成捲動到收合的那一行。
- 還在檢查時不更新，因為畫面和編輯器的行號對不上。
- 在預覽按兩下，游標會跳到那一行。

**連結**：所有的點擊都在外層處理。其他檔案由 `onOpen` 交給使用它的程式，它要移動編輯器的游標，預覽會跟著捲動，所以每個連結都可以返回。外部網站在新的分頁打開。

**Markdown 的選項**和 VS Code 內建的預覽相同。`fuzzyLink` 一定要是 `false`：`.md` 也是網域的結尾，否則 `base.mmv3.md` 會變成外部連結。

**樣式**：`mmv3-view/preview.css` 的顏色來自 `--vscode-*` 變數，在 `ui.css` 的 `.preview` 對應到 Bootstrap。深色模式時外層要有 `vscode-dark`。

## 依賴

- 直接匯出 `.ts` 和 `.tsx`，由使用的 repo 轉換和檢查型別，所以 `tsconfig.json` 用最嚴格的設定。
- 沒有 `index.ts`，因為 Node 不能執行 `.tsx`：全部放在一起的話，連只需要 `path.ts` 的測試也不能執行。
- `shareModules` 不能拿掉。mmv3、mmv3-view 和這裡都有自己的 `node_modules`，沒有它會載入很多份 React、Lezer 和 KaTeX。
- Node 沒有它，所以 `test/language.test.ts` 自己讓核心使用同一份 Lezer。
- `overrides` 讓 `@vscode/markdown-it-katex` 使用我們的 KaTeX。它自帶的 0.16 版有漏洞，可以繞過 `trust` 的限制。
- KaTeX 的 `trust` 維持預設的 `false`，因為公式來自使用者的檔案。
- `markdown-it` 要用 14 版，理由見 [mmv3-view](../../mmv3-view/README.md#在其他-repo-使用)。

## 開發

```bash
npm install
npm run check        # 型別檢查 + lint + 測試
```

- 核心新增宣告的關鍵字時，修改 `language.ts` 的 `styleTags` 和 `DECLARATION`。
- 新的文字要同時加到 `text.ts` 的英文和中文。
- 這裡沒有畫面，用 mmv3-web 確認，方法見[它的開發文件](../../mmv3-web/docs/development.md#確認畫面)。修改後直接生效，不用 build。

引用的敘述需要較新的瀏覽器，見 [mmv3-view](../../mmv3-view/docs/development.md#卡片)。
