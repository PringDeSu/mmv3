# 開發文件：mmv3-web

使用方式見 [README](../README.md)。四個 repo 的分工、版本和發布方式見 [mmv3 的開發文件](../../mmv3/docs/development.md)。

這裡只有介面：

- 語言的行為都在 [mmv3](../../mmv3/docs/api.md)。
- 卡片、檢查的起點、跳到定義都在 [mmv3-view](../../mmv3-view/docs/development.md)，和 mmv3-vscode 共用。需要修改顯示的內容時在那裡修改，兩邊會一起改變。

## 畫面

```text
┌────────────┬────────────────────────┬────────────────────────┐
│ 檔案        │ 編輯器                  │ 預覽                   │
│  book  ⚑   │   1 ## 推論形式         │ 推論形式                │
│  ch1/      │   3 由 `@ax-1` 得到：   │ 由 ax-1 得到：           │
│   a1i      │   5 ```mmv3            │ ┌ theorem a1i ✓ ─────┐ │
│  ch2/      │ ✓ 6 theorem a1i() …    │ │ !0         φ       │ │
│            │   7   0: ax-1[..];     │ │ 0   ax-1   φ→(ψ→φ) │ │
│            │   8   qed: ax-mp !0 @0;│ └────────────────────┘ │
│            │   9 }                  │ ────────────────────── │
│            │                        │ 搜尋：定理、symbol       │
└────────────┴────────────────────────┴────────────────────────┘
```

## 內容

| 檔案 | 用途 |
|---|---|
| `App.tsx` | 整體畫面，以及打開、跳轉和返回 |
| `store.ts` | 檔案和設定，存在 `localStorage` |
| `files.ts`、`zip.ts` | 路徑、改名、檔案樹、檢查的起點，匯出和匯入 |
| `check.ts` | `useCheck`：停止輸入 0.3 秒後檢查。列表看得到哪些宣告 |
| `Editor.tsx`、`language.ts` | CodeMirror，上色、縮排、新增區塊 |
| `outcomes.ts`、`navigation.ts`、`vim.ts` | 行號旁的 ✓ 和 ✗，跳到定義，Vim 的按鍵 |
| `Preview.tsx`、`markdown.ts` | 預覽：更新畫面和捲動，產生 HTML |
| `DeclarationList.tsx`、`display.tsx`、`TeX.tsx` | 下面的列表與搜尋 |
| `FileTree.tsx`、`Settings.tsx`、`MessageBox.tsx` | 檔案列表、設定、代替瀏覽器對話框的訊息 |
| `i18n.ts` | 介面的文字，英文和中文。卡片裡的文字在 mmv3-view 的 `messages.ts` |
| `theme.ts`、`keyboardLock.ts` | 深色模式，在全螢幕時鎖定 Ctrl+W |
| `example/` | 第一次開啟時的檔案，內容複製自核心的 `test/fixtures/valid/macro-book/`，測試會檢查兩邊相同 |

## 檔案

- 專案是路徑到內容的 `Map`，資料夾只是路徑的一部分，所以沒有空資料夾。
- `localStorage` 的 key：每個檔案是 `mmv3:file:<路徑>`，介面設定是 `mmv3:<名稱>`。每個檔案各存一個，兩個分頁編輯不同的檔案時才不會互相覆蓋。
- 修改檔案一律用 `updateProject`，它收到的是最新的內容，並立刻存檔。
- 存不進去時顯示警告，下次修改時再試一次。
- 新增檔案時沒有寫副檔名就是 `.mmv3.md`。改名時維持原本的副檔名，因為 `.mmv3` 變成 Markdown 的話，內容就不會檢查了。
- 改名不會修改其他檔案的 `include` 和 `import`，但是會修改設定檔的 `entry`。
- `book.settings.json` 也是專案的檔案，但不是 mmv3：沒有上色、卡片和 ⚑。它只能移動，不能改檔名，因為改了就不再是設定檔。
- 匯入時換行統一成 `\n`，和 CodeMirror 相同，否則錯誤的位置會對不上。

## 檢查的起點

⚑ 把起點寫進專案最外層的 `book.settings.json`，沒有這個檔案時會建立，所以匯出再匯入之後還在。

- 只改變 `entry`，其他設定保留，但是排版會變成固定的縮排。
- 設定檔不是合法的 JSON 時不修改它，請使用者先修正。
- 在目前的起點按 ⚑ 會打開設定檔。刪除設定檔就沒有起點。
- 刪除起點的檔案時不修改設定檔，核心會回報找不到檔案。

1.0 把起點存在瀏覽器的 `mmv3:start`。沒有設定檔時仍然使用它，有設定檔時忽略它，規則在 `files.ts` 的 `startOf`。用 ⚑ 寫入設定檔後就清除。

**`mmv3:start` 這個 key 一定要存在**，清除是寫入空字串。`store.ts` 用「沒有這個 key」判斷第一次開啟，然後放入範例，會蓋掉同名的檔案。

## 檢查

`startOf` 的結果就是 `checkOpen` 的 `preferred`，規則見 [mmv3-view 的開發文件](../../mmv3-view/docs/development.md#從哪個檔案開始檢查)。

- 檔案有任何改變時，`useCheck` 先回傳 `undefined`，直到檢查完新的內容，所以不會拿到舊的結果。
- 預覽和列表在這段時間保留上一次的內容（`useLastCheck`），否則每次輸入都會閃一下。
- 切換檔案時沿用同一份結果，不用重新檢查同一本書。
- 在 main thread 直接執行。真的變慢時再移到 Web Worker。

## 編輯器

**上色和縮排**

- Markdown 使用 `@codemirror/lang-markdown`，把 mmv3 的語言交給它，清單和引用裡的區塊也會上色。
- 縮排只看 mmv3 的部分，說明文字裡的 `(` 不影響。寫到一半時語法樹常常不完整，所以直接數括號，從最近的宣告開始算。
- 清單裡的區塊對齊開頭的 ` ``` `，否則按 Enter 會離開清單。

**行號旁的 ✓ 和 ✗**

- 每行只有一個，那一行的宣告全部通過才是 ✓。
- 輸入時跟著宣告的第一個字移動，檢查完再換成新的。編輯器的內容要和檢查時相同才能更新，否則位置可能不存在。

**跳到定義**

- Ctrl+點擊（Mac 是 Cmd），Vim 用 `gd` 或 Ctrl+]。不用 F12，瀏覽器會打開開發者工具。找不到定義時也要取消 CodeMirror 原本的動作，否則會新增游標。
- 說明文字裡的連結也用同樣的按鍵打開。外部網站只接受 `http:` 和 `https:`，因為檔案可能來自別人的 ZIP。
- 跳回來用「← 返回」按鈕，Vim 用 Ctrl+O。沒有可以回去的位置時，Ctrl+O 維持 Vim 原本的作用。
- 按鍵用到的函式放在 `WeakMap`，不放在 `extensions`。它們常常改變，而換 `extensions` 會重新設定整個編輯器。

**其他**

- 換檔案時編輯器會重新建立。每個檔案離開時的游標和復原紀錄存在 `Editor.tsx` 的 `states`，重新整理網頁後就沒有了。
- 新增區塊用 Alt+Enter 或編輯器下面的按鈕，位置由 `newBlock` 決定。沒有使用 `@codemirror/autocomplete` 的 `snippet`，因為它不會處理清單，也不會避開其他區塊。

## 預覽

`markdown.ts` 產生整頁的 HTML，`Preview.tsx` 放到畫面上。內容來自 `check.sources`，不是編輯器，卡片才會和文字相符。

**安全**：VS Code 的預覽有隔離，這裡沒有。匯入別人的 ZIP 時，裡面的 `<img onerror=…>` 可以讀取或刪除所有檔案，所以 HTML 一律顯示成純文字。

但不能用 `html: false`，它不是「隱藏 HTML」，而是「不認得 HTML」。用註解藏起來的證明會顯示出來，但核心沒有檢查它。所以用 `html: true` 判斷結構，再改寫 `html_block` 和 `html_inline`。

**更新**：每次檢查完都會產生整頁的 HTML，用 `morphdom` 只更新改變的部分，展開的 substitution 才不會收回。

**捲動**

- 每一段、每個宣告和每一行證明都有 `data-line`。游標換行或檢查完時，標出不超過游標行號的最後一個。
- 已經看得到就不捲動，否則畫面會一直跳。
- 還在檢查時不更新，因為畫面和編輯器的行號對不上。
- 在預覽按兩下，游標會跳到那一行。

**連結**：所有的點擊都在外層處理。專案裡的檔案用 `openLink` 移動編輯器的游標，預覽會跟著捲動，所以每個連結都可以返回。外部網站在新的分頁打開。

**Markdown 的選項**和 VS Code 內建的預覽相同。`fuzzyLink` 一定要是 `false`：`.md` 也是網域的結尾，否則 `base.mmv3.md` 會變成外部連結。

**樣式**：`mmv3-view/preview.css` 的顏色來自 `--vscode-*` 變數，在 `index.css` 的 `.preview` 對應到 Bootstrap。深色模式時外層要有 `vscode-dark`。

## 依賴

- `vite.config.ts` 的 `dedupe` 和 `alias` 不能拿掉。mmv3 和 mmv3-view 是連結的，有自己的 `node_modules`，沒有 `dedupe` 會載入兩份 Lezer 和 KaTeX。`@vscode/markdown-it-katex` 會載入另一種格式的 KaTeX，沒有 `alias` 會再多打包一份。
- Node 沒有 `dedupe`，所以 `test/language.test.ts` 自己讓核心使用同一份 Lezer。
- `overrides` 讓 `@vscode/markdown-it-katex` 使用我們的 KaTeX。它自帶的 0.16 版有漏洞，可以繞過 `trust` 的限制。
- KaTeX 的 `trust` 維持預設的 `false`，因為公式來自使用者的檔案。
- `markdown-it` 要用 14 版，理由見 [mmv3-view](../../mmv3-view/README.md#在其他-repo-使用)。

## 開發

```bash
npm test && npm run build && npm run lint
```

- 核心新增宣告的關鍵字時，修改 `language.ts` 的 `styleTags` 和 `DECLARATION`。
- 新的文字要同時加到 `i18n.ts` 的英文和中文，測試會檢查兩邊的參數相同。
- `index.html` 在畫面出現之前先決定主題，規則要和 `theme.ts` 相同。

### 確認畫面

可以用 Firefox 在背景截圖，不會出現視窗：

```bash
npm run dev -- --port 5199 --strictPort    # 在另一個 terminal 執行
firefox --headless --no-remote --profile "$(mktemp -d)" --window-size 1400,900 \
  --screenshot "$PWD/out.png" http://localhost:5199/
```

- 每次用新的 profile，才會從範例開始，也不會動到自己的瀏覽器資料。
- 截圖不能操作畫面。要確認點擊或輸入之後的結果時，暫時在 `main.tsx` 加上執行那些動作的程式，確認完再刪除。或是加上 `--remote-debugging-port`，用 WebDriver BiDi 操作。
- 要檢查的情況：第一次開啟、只有 `mmv3:start` 的舊資料、修改設定檔、深色和淺色、展開 substitution 後繼續輸入、同檔和跨檔的連結、匯入含有 HTML 的 Markdown。

## 限制

- 下載的大小是 JavaScript 壓縮後約 490 KB，主要是 CodeMirror、KaTeX 和 Markdown。
- 預覽和編輯器沒有依比例同步捲動。
- 引用的敘述需要較新的瀏覽器，見 [mmv3-view](../../mmv3-view/docs/development.md#卡片)。

## 之後再說

自動完成、分享連結、離線安裝。
