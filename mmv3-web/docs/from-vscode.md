# 把 mmv3-vscode 的功能搬過來

右邊的顯示欄改成和 [mmv3-vscode](../../mmv3-vscode/README.md) 相同的預覽：打開 `.mmv3.md` 時顯示排版後的 Markdown，其中的證明是卡片；打開 `.mmv3` 時顯示整個檔案的卡片。

這份文件比較兩邊的功能，並寫出每個功能大概怎麼做。還沒有開始實作。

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
| `.mmv3.md` 檔案 | 有 | 沒有，新增 `a.mmv3.md` 會變成 `a.mmv3.md.mmv3` | [搬](#1-mmv3md-檔案) |
| Markdown 上色 | 有 | 沒有 | [搬](#2-編輯-markdown) |
| 尋找檢查的起點 | 自動找最外層的章節檔，可用設定指定 | 手動設定 ⚑，用不到時從目前的檔案開始 | [搬自動尋找](#3-檢查和起點) |
| 預覽整個檔案 | 內建的 Markdown 預覽加上卡片 | 只顯示游標所在的宣告 | [搬](#4-預覽) |
| Markdown 裡的 `$…$` 數學式 | 內建 | 沒有 | [搬](#4-預覽) |
| include 和 import 的連結、錯誤數量 | 在卡片上 | 只有檔案列表上的錯誤數量 | [搬](#4-預覽) |
| 說明文字裡的 term 和引用 | 有，滑鼠移上去顯示敘述 | 沒有 | [搬](#5-說明文字裡的-term-和引用) |
| 點連結跳到定理 | 有 | 沒有 | [搬](#6-連結) |
| 預覽和編輯器同步捲動 | 內建 | 沒有，但會顯示游標所在的宣告 | [自己做](#7-跟著游標捲動) |
| 行號前面的 ✓ 和 ✗ | 有 | 沒有 | [搬](#8-行號前面的符號) |
| 跳到定義 | F12、Ctrl+點擊 | 沒有 | [搬](#9-跳到定義) |
| 新增區塊的 snippet | 有 | 沒有 | [搬](#10-新增-mmv3-區塊)，最後再做 |
| 每行證明的結果、substitution、還缺什麼 | 在卡片上 | 在「目前的宣告」 | 內容相同，改用卡片 |
| 錯誤標示、上色、狀態列、深色模式 | 有 | 有 | 不用改 |
| 列表與搜尋、檔案管理、ZIP、Vim | 沒有，或由 VS Code 提供 | 有 | 保留 |

以下的 VS Code 功能是為了配合它的限制，不用搬：`preview.ts` 的重新整理、`media/preview.js`、`project.ts` 的檔案監看，以及同時檢查很多本書。

## 先決定：程式怎麼共用

卡片已經寫了兩次：這裡的 `CurrentDeclaration.tsx` 和 mmv3-vscode 的 `card.ts` 內容相同，每次修改都要改兩邊。搬更多功能之前，要先決定放在哪裡。

mmv3-vscode 裡有 8 個檔案（約 580 行）不依賴 VS Code，可以直接在瀏覽器執行：`checker`、`card`、`inline`、`html`、`tex`、`page`、`markdown`、`definition`。唯一要改的是 `inline.ts` 用了 `node:path` 計算相對路徑，要換成自己的幾行程式。

| 做法 | 優點 | 缺點 |
|---|---|---|
| **新的套件 `../mmv3-view`（建議）** | 兩邊的顯示永遠相同，測試也只要一份 | 多一個 repo，mmv3-vscode 要改 import |
| 複製到這裡 | 最快，互不影響 | 之後每次修改都要做兩次 |
| 用 React 重寫 | 和這裡其他程式的寫法一致 | 同上，而且 Markdown 排版的結果是 HTML 字串，要混用兩種方式 |

選擇 `mmv3-view` 時：

- 用 `file:` 連結，`package.json` 直接匯出 TypeScript：`"exports": { ".": "./src/index.ts" }`。試過 Node 的測試、esbuild 和 Vite 都能直接讀取，**不需要 build**。
- `card.test.ts`、`checker.test.ts`、`definition.test.ts` 和 `preview.css` 一起搬過去。
- 不要放進核心。核心只負責語言，也不依賴 KaTeX。

以下的作法用哪一種都適用。

## 每個功能的作法

### 1. `.mmv3.md` 檔案

核心依副檔名決定怎麼讀，所以檢查不用改，只要讓這裡接受這種檔案：

- `files.ts` 的 `toFilePath`：已經是 `.mmv3` 或 `.mmv3.md` 時不補副檔名，用 `checker.ts` 的 `isSource` 判斷。
- `zip.ts` 的 `fromZip`：也讀取 `.mmv3.md`。
- `FileTree.tsx`：隱藏副檔名的規則要包含 `.mmv3.md`。
- `store.ts` 的 `example`：`import.meta.glob` 加上 `.mmv3.md`，範例換成 `../mmv3/test/fixtures/valid/markdown-book/` 的內容。只影響第一次開啟的人。

### 2. 編輯 Markdown

使用 `@codemirror/lang-markdown`，把 mmv3 的語言交給它，清單和引用裡的區塊也會上色：

```ts
markdown({ codeLanguages: (info) => (info === 'mmv3' ? mmv3.language : null) })
```

- `Editor` 要知道檔案的路徑，才能決定用 Markdown 還是 mmv3。Markdown 另外開啟自動換行（`EditorView.lineWrapping`）。
- **縮排要改**：`language.ts` 的 `indentService` 會影響整份文件，說明文字裡有 `(` 時下一行也會縮排。在開頭加上 `if (!language.isActiveAt(context.state, pos)) return undefined`，只處理 mmv3 的部分。
- `vite.config.ts` 的 `dedupe` 要加上 `@lezer/markdown` 和 `@lezer/highlight`，否則可能載入兩份。

### 3. 檢查和起點

`checker.ts` 的 `checkOpen` 已經包含所有規則：先用指定的起點，用不到目前的檔案時，自動找最外層的章節檔。所以 `useCheck` 只要保留延遲 0.3 秒的部分，其餘換成：

```ts
const read = (path: string) => files.get(path)
books.update(files.keys(), read)
const check = checkOpen([current], books, read, () => start).get(current)
```

- 把同一個 `checks` Map 傳給 `checkOpen` 的最後一個參數，切換檔案時就不用重新檢查同一本書。檔案有改變時要換新的 Map。
- `Check.loaded` 改成 `Check.sources`，內容是檢查時的原始碼，預覽需要它。

### 4. 預覽

新的 `Preview.tsx`，完成後刪除 `CurrentDeclaration.tsx`。

**產生內容**：`toPage(check, path)` 回傳所有卡片，`useMmv3` 讓 markdown-it 把區塊換成卡片。

```ts
const md = useMmv3(new MarkdownIt({ html: true, linkify: true }), (env) => env.page)
const page = toPage(check, path)
const html = path.endsWith('.md') ? md.render(source, { page }) : `<div class="mmv3-card">${page.cards[0].html}</div>`
```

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

**Markdown 裡的 HTML 不能直接輸出**：VS Code 的預覽有隔離，這裡沒有。匯入別人的 ZIP 時，裡面的 `<img onerror=…>` 可以讀取或刪除所有檔案。但也不能設定 `html: false`，否則註解裡的區塊會跑出來，和檢查的結果不同。所以 `html: true` 只用來判斷結構，顯示時改成純文字：

```ts
rules.html_block = rules.html_inline = (tokens, i) =>
  /^\s*<!--/.test(tokens[i].content) ? '' : md.utils.escapeHtml(tokens[i].content)
```

**數學式**：使用 `@vscode/markdown-it-katex`。有兩個要注意的地方：

- 打包後要取 `.default`：`md.use(katexMath.default ?? katexMath)`。
- 它會另外帶入一份 KaTeX。除了 `dedupe` 加上 `katex`，還要設定 `alias: [{ find: /^katex$/, replacement: 'katex/dist/katex.mjs' }]`，才會只剩一份。

**樣式**：直接使用 `preview.css`。它的顏色來自 `--vscode-*` 變數，在預覽的外層把它們對應到 Bootstrap 的變數，例如 `--vscode-descriptionForeground: var(--bs-secondary-color)`。深色模式時在外層加上 `vscode-dark` class，公式的顏色就會調亮。

### 5. 說明文字裡的 term 和引用

`useMmv3` 已經會把 `` `$imp ph ps` `` 換成公式、`` `@syl` `` 換成連結，不用另外處理。規則見 [markdown.md](../../mmv3/docs/markdown.md#說明文字裡的-term-和引用)。

滑鼠移上去顯示的敘述只用 CSS 定位，需要 Chrome 和 Edge 131、Firefox 147、Safari 26 以上。在 Firefox 162 試過，位置正確。

### 6. 連結

在預覽的外層處理所有的點擊，分成三種：

- `#mmv3-syl`：同一個檔案，捲動到那個 id。
- `ch1/id.mmv3.md#mmv3-id`、`./base.mmv3`：其他檔案。以目前檔案的資料夾為準算出路徑，用 `setOpen` 打開，等預覽更新後再捲動。
- `https:` 等外部連結：在新的分頁打開。

`.mmv3` 的定理連結是 `#L2`（第幾行），因為 VS Code 不能預覽它。這裡可以，所以改成捲動到那一行的卡片，也就是 `data-line="1"` 的元素（從 0 開始）。

### 7. 跟著游標捲動

卡片裡的每個宣告和每一行證明已經有 `data-line`。Markdown 的段落要自己加：

```ts
md.core.ruler.push('line', ({ tokens }) => {
  for (const token of tokens) if (token.map && token.nesting !== -1) {
    token.attrSet('data-line', String(token.map[0]))
    token.attrJoin('class', 'code-line')
  }
})
```

- **編輯器 → 預覽**：游標移動時，找 `data-line` 不超過游標行號的最後一個元素。已經看得到就不捲動，否則畫面會一直跳。同時用 `declarationAt` 找出目前的宣告並標示。
- **預覽 → 編輯器**：按兩下某個地方，游標跳到那一行，和 VS Code 相同。
- 先不做依比例同步捲動，用起來不夠再說。

### 8. 行號前面的符號

`outcomes(check, path)` 回傳每個宣告在第幾行、是否通過。在 CodeMirror 用自訂的 gutter 顯示，可以直接用文字，不需要圖片：

```ts
const setOutcomes = StateEffect.define<RangeSet<GutterMarker>>()
const field = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  // 輸入時跟著文字移動，檢查完再換成新的
  update: (markers, { changes, effects }) => effects.find((effect) => effect.is(setOutcomes))?.value ?? markers.map(changes),
})
const outcomeGutter = [field, gutter({ class: 'outcomes', markers: (view) => view.state.field(field) })]
```

- 放在 `extensions` 裡的 `relativeLineNumbers` 前面，就會顯示在行號左邊。
- 和錯誤標示一起更新。也要先確認編輯器的內容和檢查時相同，否則位置可能不存在。

### 9. 跳到定義

`findDefinition(check, path, offset)` 回傳檔案和位置，介面要自己做：

- **按鍵**：Ctrl+點擊（Mac 是 Cmd），Vim 用 `gd`，和 `vim.ts` 裡的 Ctrl+W 一樣用 `defineAction` 加上。不用 F12，瀏覽器會打開開發者工具。
- Ctrl+點擊在 CodeMirror 原本是新增游標，所以要在 `mousedown` 處理並取消預設的動作。
- **換檔案**：`Editor` 換檔案時會重新建立，所以 `App` 要記住「打開之後游標放哪裡」，建立時再套用。
- **跳回來**：記住跳之前的檔案和位置，用一個「返回」按鈕，Vim 用 Ctrl+O。沒有這個功能，跳過去之後很難繼續寫。
- 目前切換檔案會清掉復原（undo）的紀錄。跳來跳去之後會更明顯，可以改成替每個檔案保留 `EditorState`。

做完之後，下面的列表也可以點名稱跳到宣告。

### 10. 新增 mmv3 區塊

自動完成目前是關閉的，不需要為了這個打開。加一個快捷鍵或按鈕，用 `@codemirror/autocomplete` 的 `snippet` 插入：

````ts
snippet('```mmv3\n${}\n```')
````

## 建議的順序

每個階段完成後都可以使用：

1. **基礎**：共用套件、`.mmv3.md` 檔案、編輯 Markdown、檢查和起點（1–3）。
2. **新的右欄**：預覽、term 和引用、連結（4–6），刪除「目前的宣告」。
3. **編輯器**：✓ 和 ✗、跳到定義（8、9）。
4. **使用起來更順**：跟著游標捲動、新增區塊（7、10）。

下載的大小會增加約三分之一：JavaScript 壓縮後從 361 KB 變成約 477 KB（壓縮前是 1,133 KB 和 1,420 KB）。主要是 Markdown 的編輯和排版。

## 要決定的事

1. **程式怎麼共用**：建議建立 `../mmv3-view`。
2. **「目前的宣告」要不要保留**：建議完全由預覽取代，因為卡片的內容相同。擔心檔案很長時不好找，可以先做第 7 項再刪除。
3. **新增檔案時的預設副檔名**：建議改成 `.mmv3.md`，因為它是之後的主要格式。要 `.mmv3` 時自己寫完整檔名。
