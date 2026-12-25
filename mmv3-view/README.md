# mmv3-view

顯示 [mmv3](../mmv3) 的檢查結果：把 `.mmv3.md` 裡的證明變成有公式的卡片，以及尋找檢查的起點、跳到定義。[mmv3-vscode](../mmv3-vscode) 和 [mmv3-web](../mmv3-web) 共用這些程式，所以兩邊看到的內容相同。

輸入是檢查結果，輸出是 HTML 字串或位置。不依賴 Node、DOM、VS Code 或 React，怎麼放到畫面上由使用的 repo 決定。語言的行為都在 `../mmv3`，不要在這裡重寫。

## 在其他 repo 使用

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
(cd ../mmv3-view && npm install)               # 這裡不用 build，修改後直接生效
npm install ../mmv3-view                       # 在使用它的 repo，只需要一次
```

```ts
import MarkdownIt from 'markdown-it'
import { Books, checkOpen, toPage, useMmv3, type Page } from 'mmv3-view'

const read = (path: string) => files.get(path)
const books = new Books()
books.update(files.keys(), read)                                         // 找出每個檔案屬於哪本書
const check = checkOpen([path], books, read, () => undefined).get(path)! // 從最外層的章節檔開始檢查

const md = useMmv3(new MarkdownIt({ html: true }), (env) => (env as { page?: Page }).page)
const html = md.render(check.sources.get(path)!, { page: toPage(check, path) })
```

- `markdown-it` 由使用的 repo 自己安裝，**要用 14 版**，和 VS Code 內建的相同。15 版自帶的型別和這裡不相容。
- **`html` 要設成 `true`**，否則 HTML 註解裡的區塊會顯示出來，和核心的判斷不同。內容來自別人的檔案時，`html_block` 和 `html_inline` 要另外處理，不能直接放進網頁。
- 樣式是 `mmv3-view/preview.css`，已經包含 KaTeX 的 CSS。顏色來自 `--vscode-*` 變數，不在 VS Code 裡時要自己定義。深色模式時，外層要有 `vscode-dark` 這個 class。

## 內容

| 檔案 | 用途 |
|---|---|
| `checker.ts` | 尋找起點（`Books`、`checkOpen`），每個檔案的錯誤，每個宣告是否通過（`outcomes`） |
| `page.ts` | `toPage`：預覽一個檔案需要的所有內容 |
| `card.ts`、`inline.ts` | 區塊的卡片（每個宣告一張），說明文字裡的 term 和引用 |
| `markdown.ts` | `useMmv3`：讓 markdown-it 顯示上面的內容 |
| `definition.ts` | `findDefinition`：跳到定義 |
| `messages.ts` | 卡片裡的文字，有中文和英文。`toPage` 的第三個參數決定語言，預設是中文 |
| `html.ts`、`tex.ts` | 組成 HTML 並跳脫文字，用 KaTeX 排版並記住結果 |

卡片裡的 id 和屬性可以用來做連結和捲動：

- 定理是 `mmv3-<名稱>`，證明的某一行是 `mmv3-<定理>:<行名>`，例如 `mmv3-syl:qed`。
- 引用的連結是 `<相對路徑>#mmv3-<名稱>`。在 `.mmv3` 檔案裡的定理是 `<相對路徑>#L<行號>`，因為 VS Code 不能預覽它。
- `data-line` 是在原檔的第幾行，從 0 開始。每個宣告、每一行證明和每個連結都有。

## 開發

```bash
npm run check    # 型別檢查 + 測試
```

修改之後，也要在 `../mmv3-vscode` 執行 `npm run check`。
