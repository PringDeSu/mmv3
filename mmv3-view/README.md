# mmv3-view

顯示 [mmv3](../mmv3) 的檢查結果：把 `.mmv3.md` 裡的證明變成有公式的卡片，以及尋找檢查的起點、跳到定義。[mmv3-vscode](../mmv3-vscode) 和 [mmv3-web](../mmv3-web) 共用這些程式，所以兩邊看到的內容相同。

輸入是檢查結果，輸出是 HTML 字串或位置。不依賴 Node、DOM、VS Code 或 React，怎麼放到畫面上由使用的 repo 決定。

程式的內容、規則和怎麼修改見[開發文件](docs/development.md)。

## 在其他 repo 使用

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
(cd ../mmv3-view && npm install)               # 這裡不用 build，修改後直接生效
npm install ../mmv3 ../mmv3-view               # 在使用它的 repo，只需要一次
```

需要的版本另外寫在 `engines`，見[版本和依賴](../mmv3/docs/development.md#版本和依賴)。

```ts
import MarkdownIt from 'markdown-it'
import { Books, checkOpen, toPage, useMmv3, type Page } from 'mmv3-view'

const read = (path: string) => files.get(path)
const books = new Books()
books.update(files.keys(), read)                                         // 找出每個檔案屬於哪本書，要包含 book.settings.json
const check = checkOpen([path], books, read, () => undefined).get(path)! // 從設定檔或最外層的章節檔開始檢查

const md = useMmv3(new MarkdownIt({ html: true }), (env) => (env as { page?: Page }).page)
const html = md.render(check.sources.get(path)!, { page: toPage(check, path) })
```

- `markdown-it` 由使用的 repo 自己安裝，**要用 14 版**，和 VS Code 內建的相同。15 版自帶的型別和這裡不相容。
- **`html` 要設成 `true`**，否則 HTML 註解裡的區塊會顯示出來，和核心的判斷不同。內容來自別人的檔案時，`html_block` 和 `html_inline` 要另外處理，不能直接放進網頁。
- `toPage` 的第三個參數是語言，`'zh'` 或 `'en'`，預設是中文。
- 樣式是 `mmv3-view/preview.css`，已經包含 KaTeX 的 CSS。顏色來自 `--vscode-*` 變數，不在 VS Code 裡時要自己定義。深色模式時，外層要有 `vscode-dark` 這個 class。

### 自己決定符號

宣告預設顯示 ✓ 或 ✗。`Check` 有 `mark` 時由它決定，例如還沒寫的證明不想顯示成有錯：

```ts
const marked = { ...check, mark: ({ name }) => (isEmpty(name) ? { symbol: '○', title: '還沒寫', tone: 'muted' } : undefined) }
```

`tone` 是顏色：`ok`、`info`、`muted` 或 `error`。卡片、引用和 `outcomes` 都會使用它。回傳 `undefined` 時和沒有 `mark` 相同。

### 卡片的 id 和屬性

可以用來做連結和捲動：

- 定理是 `mmv3-<名稱>`，證明的某一行是 `mmv3-<定理>:<行名>`，例如 `mmv3-syl:qed`。
- 引用的連結是 `<相對路徑>#mmv3-<名稱>`。在 `.mmv3` 檔案裡的定理是 `<相對路徑>#L<行號>`，因為 VS Code 不能預覽它。
- `data-line` 是在原檔的第幾行，從 0 開始。每個宣告、每一行證明，以及 include 和 import 的連結都有。`derive` 產生的證明沒有，由整張卡片代表。
