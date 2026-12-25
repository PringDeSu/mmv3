# 把 mmv3-vscode 的功能搬過來

右邊的顯示欄改成和 [mmv3-vscode](../../mmv3-vscode/README.md) 相同的預覽：打開 `.mmv3.md` 時顯示排版後的 Markdown，其中的證明是卡片；打開 `.mmv3` 時顯示整個檔案的卡片。每個宣告一張卡片。

這份文件比較兩邊的功能，並寫出每個功能怎麼做。共用的程式已經搬到 [mmv3-view](../../mmv3-view/README.md)。[四個階段](#建議的順序)都已經完成。

已經決定的事：

- 兩邊共用 `../mmv3-view`，不要在這裡重寫卡片、檢查的起點或跳到定義。
- 「目前的宣告」完全由預覽取代，已經刪除。
- 新增檔案時的預設副檔名改成 `.mmv3.md`，因為它是之後的主要格式。要 `.mmv3` 時自己寫完整檔名。

## 新的畫面

```text
┌────────────┬────────────────────────┬────────────────────────┐
│ 檔案       │ 編輯器                 │ 預覽                   │
│  book  ⚑   │   1 ## 推論形式        │ 推論形式               │
│  ch1/      │   3 由 `@ax-1` 得到：  │ 由 ax-1 得到：         │
│   a1i      │   5 ```mmv3            │ ┌ theorem a1i ✓ ─────┐ │
│  ch2/      │ ✓ 6 theorem a1i() …    │ │ !0         φ       │ │
│            │   7   0: ax-1[..];     │ │ 0   ax-1   φ→(ψ→φ) │ │
│            │   8   qed: ax-mp !0 @0;│ └────────────────────┘ │
│            │   9 }                  │ ────────────────────── │
│            │                        │ 搜尋：定理、symbol     │
└────────────┴────────────────────────┴────────────────────────┘
```

- **上半部**：預覽整個檔案，取代「目前的宣告」。它會跟著游標捲動，並標出游標所在的宣告。
- **下半部**：列表與搜尋，維持現狀。VS Code 沒有這個功能。

## 功能比較

| 功能 | mmv3-vscode | mmv3-web 目前 | 要做的事 |
|---|---|---|---|
| `.mmv3.md` 檔案 | 有 | 有 | [完成](#1-mmv3md-檔案) |
| Markdown 上色 | 有 | 有 | [完成](#2-編輯-markdown) |
| 尋找檢查的起點 | 自動找最外層的章節檔，可用設定指定 | 相同，用 ⚑ 指定 | [完成](#3-檢查和起點) |
| 預覽整個檔案 | 內建的 Markdown 預覽加上卡片 | 相同 | [完成](#4-預覽) |
| Markdown 裡的 `$…$` 數學式 | 內建 | 有 | [完成](#4-預覽) |
| include 和 import 的連結、錯誤數量 | 在卡片上 | 在卡片和檔案列表上 | [完成](#4-預覽) |
| 說明文字裡的 term 和引用 | 有，滑鼠移上去顯示敘述 | 有 | [完成](#5-說明文字裡的-term-和引用) |
| 點連結跳到定理 | 有 | 有 | [完成](#6-連結) |
| 預覽和編輯器同步捲動 | 內建 | 跟著游標，不依比例 | [完成](#7-跟著游標捲動) |
| 行號前面的 ✓ 和 ✗ | 有 | 有 | [完成](#8-行號前面的符號) |
| 跳到定義 | F12、Ctrl+點擊 | Ctrl+點擊、Vim 的 `gd` 和 Ctrl+] | [完成](#9-跳到定義) |
| 新增區塊 | 輸入 `mmv3` 的 snippet | Alt+Enter 或按鈕 | [完成](#10-新增-mmv3-區塊) |
| 每行證明的結果、substitution、還缺什麼 | 在卡片上 | 在卡片上 | [完成](#4-預覽) |
| 錯誤標示、上色、狀態列、深色模式 | 有 | 有 | 不用改 |
| 列表與搜尋、檔案管理、ZIP、Vim | 沒有，或由 VS Code 提供 | 有 | 保留 |

以下的 VS Code 功能是為了配合它的限制，不用搬：`preview.ts` 的重新整理、`media/preview.js`、`project.ts` 的檔案監看，以及同時檢查很多本書。

## 共用的程式：mmv3-view

輸入是檢查結果，輸出是 HTML 字串或位置，放到畫面上由這裡負責。每個檔案的用途見它的 [README](../../mmv3-view/README.md#內容)。需要修改顯示的內容時，在 `../mmv3-view` 修改，兩邊會一起改變。

**安裝**（已經完成）：

```bash
(cd ../mmv3-view && npm install)    # 不用 build，修改後直接生效
npm install ../mmv3-view markdown-it@14 @vscode/markdown-it-katex morphdom @codemirror/lang-markdown
npm install -D @types/markdown-it
```

`markdown-it` 要用 14 版，和 VS Code 內建的相同。最新的 15 版自帶的型別和 mmv3-view 不相容。

`package.json` 的 `overrides` 讓 `@vscode/markdown-it-katex` 使用我們的 KaTeX。它自帶的 0.16 版有漏洞，可以繞過 `trust` 的限制。

**`vite.config.ts`**：

```ts
resolve: {
  dedupe: ['@lezer/common', '@lezer/lr', '@lezer/highlight', '@lezer/markdown', 'katex'],
  alias: [{ find: /^katex$/, replacement: 'katex/dist/katex.mjs' }],
}
```

少了 `alias` 時會打包兩份 KaTeX（壓縮後多 75 KB），因為 `@vscode/markdown-it-katex` 會載入另一種格式的檔案。

## 每個功能的作法

### 1. `.mmv3.md` 檔案

核心依副檔名決定怎麼讀，所以檢查不用改，只要讓這裡接受這種檔案：

- `files.ts` 的 `toFilePath`：已經是 `.mmv3` 或 `.mmv3.md` 時不補副檔名，用 mmv3-view 的 `isSource` 判斷。只寫 `ch1/a1i` 時補上 `.mmv3.md`。改名時則維持原本的副檔名，否則 `.mmv3` 會變成 Markdown，內容就不會檢查。
- `zip.ts` 的 `fromZip`：也讀取 `.mmv3.md`。
- `FileTree.tsx`：隱藏副檔名的規則要包含 `.mmv3.md`。
- `store.ts` 的 `example`：`import.meta.glob` 加上 `.mmv3.md`，範例換成 `../mmv3/test/fixtures/valid/markdown-book/` 的內容。只影響第一次開啟的人。

### 2. 編輯 Markdown

使用 `@codemirror/lang-markdown`，把 mmv3 的語言交給它，清單和引用裡的區塊也會上色：

```ts
markdown({ codeLanguages: (info) => (info === 'mmv3' ? mmv3.language : null) })
```

- `Editor` 要知道檔案的路徑，才能決定用 Markdown 還是 mmv3。Markdown 另外開啟自動換行（`EditorView.lineWrapping`）。
- **縮排要改**：`language.ts` 的 `indentService` 會影響整份文件，說明文字裡有 `(` 時下一行也會縮排。先用語法樹找出游標所在的區塊，不在區塊裡就不處理。往回找宣告時不超過區塊的開頭，清單裡的區塊則對齊開頭的 ` ``` `，否則按 Enter 會離開清單。
- **測試**：Node 沒有 `dedupe`，`test/language.test.ts` 要自己讓核心使用同一份 Lezer。

### 3. 檢查和起點

mmv3-view 的 `checkOpen` 已經包含所有規則：先用指定的起點，用不到目前的檔案時，自動找最外層的章節檔。所以 `useCheck` 只要保留延遲 0.3 秒的部分，其餘換成：

```ts
const read = (path: string) => files.get(path)
books.update(files.keys(), read)
const check = checkOpen([current], books, read, () => start).get(current)
```

- 把同一個 `checks` Map 傳給 `checkOpen` 的最後一個參數，切換檔案時就不用重新檢查同一本書。檔案有改變時要換新的 Map。
- `check.ts` 的 `Check` 和 `checkFrom` 換成 mmv3-view 的，`Check.loaded` 變成 `Check.sources`，內容是檢查時的原始碼，預覽需要它。列表用到的 `visibleDeclarations` 留在這裡。`citableNames` 和 `declarationAt` 只有「目前的宣告」用到，已經刪除。

### 4. 預覽

`markdown.ts` 產生 HTML，`Preview.tsx` 放到畫面上，並處理連結和捲動。

**產生內容**：`toPage(check, path)` 回傳所有卡片，`useMmv3` 讓 markdown-it 把區塊換成卡片。

```ts
const md = useMmv3(new MarkdownIt({ html: true, linkify: true }), (env) => env.page)
const page = toPage(check, path)
const html = path.endsWith('.md') ? md.render(source, { page }) : page.cards.map(({ html }) => html).join('')
```

- 其他選項也和 VS Code 內建的預覽相同。其中 `fuzzyLink: false` 一定要設定：`.md` 也是網域的結尾，否則 `base.mmv3.md` 會變成外部連結。
- `source` 要用 `check.sources` 裡的，不是編輯器裡的，卡片才會和文字相符。檢查完之前保留上一次的內容。
- include 和 import 的連結、每一行的結果、還缺什麼，都已經在卡片裡。

**更新畫面**：每次檢查完都會產生整頁的 HTML。直接換掉的話，展開的 substitution 會收回，所以用 `morphdom` 只更新改變的部分，和 VS Code 內建的預覽相同。每一行證明都有固定的 id，在前面插入新的一行也不會弄錯。

```ts
morphdom(container, next, {
  childrenOnly: true,
  onBeforeElUpdated: (from, to) => {
    if (from.isEqualNode(to)) return false
    if (from instanceof HTMLDetailsElement && from.open) to.setAttribute('open', '')
    return true
  },
})
```

**Markdown 裡的 HTML 不能直接輸出**：VS Code 的預覽有隔離，這裡沒有。匯入別人的 ZIP 時，裡面的 `<img onerror=…>` 可以讀取或刪除所有檔案。

但也不能設定 `html: false`，因為它不是「隱藏 HTML」，而是「不認得 HTML」。例如用註解藏起來的證明：

````markdown
<!--
```mmv3
axiom old() {} = ph;
```
-->
````

核心知道這是註解，不會檢查。設成 `html: false` 時，markdown-it 把 `<!--` 當成一般文字，下面的區塊就會顯示出來，和檢查的結果不同。所以 `html: true` 用來判斷結構，顯示時再改成純文字：

```ts
md.renderer.rules.html_block = md.renderer.rules.html_inline = (tokens, i) =>
  /^\s*<!--/.test(tokens[i].content) ? '' : md.utils.escapeHtml(tokens[i].content)
```

**數學式**：使用 `@vscode/markdown-it-katex`。它是 CommonJS，要自己取 `.default`，型別也要自己轉換。`\gdef` 定義的巨集只在同一個檔案裡有效。

**樣式**：`import 'mmv3-view/preview.css'`，已經包含 KaTeX 的 CSS，所以 `TeX.tsx` 裡的可以拿掉。它的顏色來自 `--vscode-*` 變數，在預覽的外層對應到 Bootstrap。深色模式時外層要加上 `vscode-dark` class，公式的顏色才會調亮。

```css
.preview {
  --vscode-descriptionForeground: var(--bs-secondary-color);
  --vscode-errorForeground: var(--bs-danger);             /* 深色時是 --bs-danger-text-emphasis */
  --vscode-testing-iconPassed: var(--bs-success);         /* 深色時是 --bs-success-text-emphasis */
  --vscode-widget-border: var(--bs-border-color);
  --vscode-textBlockQuote-background: var(--bs-tertiary-bg);
  --vscode-list-hoverBackground: var(--bs-secondary-bg);
  --vscode-editor-font-family: var(--bs-font-monospace);
  --vscode-editorHoverWidget-background: var(--bs-body-bg);
  --vscode-editorHoverWidget-foreground: var(--bs-body-color);
  --vscode-editorHoverWidget-border: var(--bs-border-color);
}
```

### 5. 說明文字裡的 term 和引用

`useMmv3` 已經會把 `` `$imp ph ps` `` 換成公式、`` `@syl` `` 換成連結，不用另外處理。規則見 [markdown.md](../../mmv3/docs/markdown.md#說明文字裡的-term-和引用)。

滑鼠移上去顯示的敘述只用 CSS 定位，需要 Chrome 和 Edge 131、Firefox 147、Safari 26 以上。在 Firefox 162 試過，位置正確。

### 6. 連結

在預覽的外層處理所有的點擊，分成兩種：

- `#mmv3-syl`、`ch1/id.mmv3.md#mmv3-id`、`./base.mmv3`：以目前檔案的資料夾為準算出路徑，用 `openLink` 打開。它只移動編輯器的游標，預覽會[跟著捲動](#7-跟著游標捲動)，所以每個連結都可以用「返回」跳回來。
- `https:` 等外部連結：在新的分頁打開。

`.mmv3` 的定理連結是 `#L2`（第幾行），因為 VS Code 不能預覽它。這裡也支援這種寫法。

### 7. 跟著游標捲動

卡片裡的每個宣告和每一行證明都有 `data-line`，也就是在原檔的第幾行。type、var 和 symbol 的是在這個階段加到 mmv3-view 的。Markdown 的段落在 `markdown.ts` 加上：

```ts
md.core.ruler.push('line', ({ tokens }) => {
  for (const token of tokens) if (token.map && token.nesting !== -1) token.attrSet('data-line', String(token.map[0]))
})
```

- **編輯器 → 預覽**：游標換行或檢查完時，找 `data-line` 不超過游標行號的最後一個元素，加上 `current` class。游標所在的宣告有藍色的外框，證明的那一行有底色，說明文字不標示。
- 已經看得到就不捲動，否則畫面會一直跳。看不到時捲動到中間。自己捲動預覽之後，移動游標才會捲回來。
- 還在檢查時不更新，因為畫面和編輯器的行號對不上。
- **預覽 → 編輯器**：按兩下某個地方，游標跳到那一行，和 VS Code 相同。
- 沒有依比例同步捲動，用起來不夠再說。

### 8. 行號前面的符號

`outcomes(check, path)` 回傳每個宣告在第幾行、是否通過。`outcomes.ts` 用 CodeMirror 的 gutter 顯示，直接用文字，不需要圖片。

- 放在 `extensions` 裡的 `relativeLineNumbers` 前面，就會顯示在行號左邊。
- 和錯誤標示一起更新。要先確認編輯器的內容和檢查時相同，否則位置可能不存在。
- 每行只有一個符號，那一行的宣告全部通過才是 ✓。所以 `axiom a() {} = ph; x` 的行號旁是 ✗，但是列表和卡片裡的 `a` 是 ✓：錯的是後面的 `x`。
- **輸入時跟著宣告移動**，檢查完再換成新的。符號預設跟著「行」，在宣告前面插入一行時會留在新的那一行，刪掉宣告時也不會消失。所以 `OutcomeMarker` 設成跟著宣告的第一個字：

```ts
startSide = 1
endSide = 1
mapMode = MapMode.TrackAfter
```

### 9. 跳到定義

`findDefinition(check, path, offset)` 回傳檔案和位置。按鍵在 `navigation.ts` 和 `vim.ts`，換檔案和返回在 `App.tsx`。

- **按鍵**：Ctrl+點擊（Mac 是 Cmd），Vim 用 `gd` 或 Ctrl+]。不用 F12，瀏覽器會打開開發者工具。
- **Markdown 連結**：同樣的按鍵也會打開說明文字裡的 `[文字](ch1/id.mmv3.md#mmv3-id)`，在 VS Code 這是內建的功能。網站在新的分頁打開，只接受 `http:` 和 `https:`，因為檔案可能來自別人的 ZIP。
- `#` 後面的位置由 `anchorPosition` 從檔案的內容尋找，不用檢查結果，因為連結可以指到書外面的檔案。
- Ctrl+點擊在 CodeMirror 原本是新增游標，所以找不到定義時也要取消預設的動作。
- **跳回來**：「← 返回」按鈕，Vim 用 Ctrl+O。沒有可以回去的位置時不顯示按鈕，Ctrl+O 則維持 Vim 原本的作用：回到同一個檔案裡的上一個位置。
- 點預覽裡其他檔案的連結，或下面列表的名稱，也可以跳回來。從檔案列表打開的不算。
- **換檔案**：`Editor` 換檔案時會重新建立，所以 `App` 的 `target` 記住打開之後游標放哪裡。
- **復原（undo）**：每個檔案離開時的游標和紀錄存在 `Editor.tsx` 的 `states`，再打開時還原。重新整理網頁後就沒有了。
- 按鍵用到的函式放在 `WeakMap` 裡，不放在 `extensions`。它們常常改變，而換 `extensions` 會重新設定整個編輯器。

### 10. 新增 mmv3 區塊

只有 Markdown 需要。按 Alt+Enter，或編輯器下面的「+ mmv3 區塊」按鈕，之後可以直接在區塊裡輸入，Vim 也會進入 insert mode。

`language.ts` 的 `newBlock` 決定放在哪裡：

- 游標在空的一行時，直接使用那一行；有文字時放在它下面，中間空一行。
- 在清單裡時對齊清單的文字，區塊才會是清單的一部分。
- 已經在區塊裡時，放在那個區塊下面。

沒有使用 `@codemirror/autocomplete` 的 `snippet`，因為它只會插入文字，不會處理這些情況。

## 建議的順序

每個階段完成後都可以使用：

1. **基礎**（完成）：安裝 mmv3-view、`.mmv3.md` 檔案、編輯 Markdown、檢查和起點（1–3）。
2. **新的右欄**（完成）：預覽、term 和引用、連結（4–6），刪除「目前的宣告」。
3. **編輯器**（完成）：✓ 和 ✗、跳到定義（8、9）。
4. **使用起來更順**（完成）：跟著游標捲動、新增區塊（7、10）。

下載的大小增加約三分之一：JavaScript 壓縮後從 361 KB 變成 483 KB（壓縮前是 1,133 KB 和 1,426 KB）。主要是 Markdown 的編輯和排版。

## 怎麼確認結果

```bash
npm test && npm run build && npm run lint
```

畫面可以用 Firefox 在背景截圖，不會出現視窗：

```bash
npm run dev -- --port 5199 --strictPort    # 在另一個 terminal 執行
firefox --headless --no-remote --profile "$(mktemp -d)" --window-size 1400,900 \
  --screenshot "$PWD/out.png" http://localhost:5199/
```

- 每次用新的 profile，才會從範例開始，也不會動到自己的瀏覽器資料。
- 截圖不能操作畫面。要確認點擊或輸入之後的結果時，暫時在 `main.tsx` 加上執行那些動作的程式，確認完再刪除。
- 要檢查的情況：深色和淺色、展開 substitution 後繼續輸入、同檔和跨檔的連結、匯入含有 HTML 的 Markdown。

修改 `../mmv3-view` 之後，也要在那裡和 `../mmv3-vscode` 執行 `npm run check`。
