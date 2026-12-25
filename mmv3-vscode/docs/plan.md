# mmv3-vscode 規劃

在 VS Code 裡寫 mmv3 證明。主要格式是 `.mmv3.md`：一般的 Markdown，其中語言是 `mmv3` 的程式碼區塊會被檢查，預覽時變成有公式的卡片。說明文字裡也可以寫 term 和引用定理。

## 分工

- **`../mmv3`（核心）**：找出 `.mmv3.md` 裡的區塊、檢查、include 和 import。CLI 和 server 因此也能檢查 `.mmv3.md`。
- **`../mmv3-view`**：尋找起點、卡片、公式、跳到定義，和 mmv3-web 共用。原本在這個 repo，做完階段 4 之後搬出去。
- **這個 repo**：VS Code 的介面，不重寫任何驗證邏輯。
- **`../mmv3-web`**：接下來會搬入這裡的功能，見 [from-vscode.md](../../mmv3-web/docs/from-vscode.md)。

## `.mmv3.md` 的規則

見 [markdown.md](../../mmv3/docs/markdown.md)。最重要的一條：**預覽看得到的 `mmv3` 區塊、term 和引用，就是有檢查的**。

範例書在 `../mmv3/test/fixtures/valid/markdown-book/`，後面的階段都可以拿它來試。

## 從哪個檔案開始檢查

章節裡的檔案通常不能單獨檢查，所以要先找到整本書的起點。狀態列會顯示目前的起點，按一下可以打開它。

### 自動尋找

從目前的檔案開始，找 `include` 它的章節檔，再找 `include` 那個章節檔的檔案，直到沒有人包含它。和檔名、資料夾的位置無關，還沒存檔的內容也算。

- 沒有章節檔包含它，或章節檔互相 `include`：從它自己開始。
- 屬於很多本書：選完整路徑按字母排序最前面的，只是為了讓結果固定。
- `import` 不算，因為被 import 的檔案單獨檢查時，證明的結果相同。
- 只找 workspace 裡的檔案，所以要用 VS Code 打開整本書的資料夾，不能只打開其中一章。

### 用 `mmv3.entry` 指定

自動選的不是想要的那本時，在打開的資料夾裡建立 `.vscode/settings.json`：

```json
{ "mmv3.entry": "book.mmv3.md" }
```

- 路徑相對於打開的資料夾，例如 `logic/book.mmv3.md`。不能寫絕對路徑。存檔後立刻生效。
- 指定的起點沒有用到目前的檔案時，那個檔案仍然自動尋找，所以草稿不受影響。
- 指定的檔案不存在時也會自動尋找，並在狀態列顯示警告。

## 已經確認的事

在 code-oss 1.138 查證或實測：

- 內建的 Markdown 預覽允許 extension 改變區塊的顯示方式（`markdown.markdownItPlugins`），也能加入 CSS。所以不用自己做預覽，`$…$` 公式、捲動同步等功能都能沿用。
- 顯示區塊時拿得到檔案的 URI（`env.currentDocument`），但只有在 renderer rule 裡，tokenize 時是 `undefined`。所以要改 `md.renderer.rules.fence`，不能用 core rule。
- 編輯目前的檔案時，預覽只更新內容，展開的 `<details>` 不會收回。因此展開和收合用 `<details>` 就好，不需要 script。
- 其他檔案改變時，預覽不會自己更新，要執行 `markdown.preview.refresh`。它會重新載入整頁，所以只在結果真的有變時執行。
- `@lezer/markdown` 和預覽使用的 `markdown-it`，對清單、引用、HTML 註解、`~~~`、沒有結尾的區塊，判斷結果都相同。
- 檢查 `.mmv3.md` 的時間：100 個定理約 5 ms，2 千個約 80 ms，2 萬個約 0.8 秒，和 `.mmv3` 差不多。

## 階段 1：核心支援 `.mmv3.md`（已完成）

在 `../mmv3` 完成，kernel 沒有修改。之後的階段會用到：

- `codeBlocks(path, source)`：每個區塊的範圍和內容的位置。預覽要用它確認區塊真的有檢查。
- `checkProject` 直接接受 `.mmv3.md`，回傳的 `range` 都是在 Markdown 原檔的位置。

## 階段 2：Extension 骨架、上色、錯誤標示（已完成）

使用方式見 [README](../README.md)。之後的階段會用到：

- `checkOpen`（mmv3-view 的 `checker.ts`）回傳每個打開的檔案的檢查結果，`Check.sources` 是檢查時的內容。不依賴 VS Code，以後太慢時可以移到 worker。目前 2 千個定理每次檢查約 0.1 秒，1 萬個約 0.45 秒，包含讀檔。
- 起點的規則見上面的「從哪個檔案開始檢查」，實作在 `Books` 和 `checkOpen`。
- 上色使用 TextMate grammar，測試會比對它和核心 parser 的結果。
- `npm run test:vscode` 在背景執行真正的 VS Code，預覽也可以這樣測試。

## 階段 3：預覽卡片（已完成）

`mmv3` 區塊在內建的預覽裡變成卡片，每個宣告一張。之後的階段會用到：

- `toCards(check, path)`（mmv3-view 的 `card.ts`）回傳一個檔案的所有卡片，是靜態的 HTML，不依賴 VS Code。之後匯出成網站可以直接使用。
- 每個定理和每一行證明有固定的 id，例如 `mmv3-syl` 和 `mmv3-syl:qed`，可以用來做連結。
- 核心新增 `fileLinks(path, source)`，列出 include 和 import 的檔案和位置，可以用來做檔案的跳轉。
- 公式會記住結果，不會每次重新排版。一個檔案有 100 個定理時，更新卡片約 10 ms，500 個約 50 ms。
- KaTeX 使用自己的 0.19 和 CSS。它的 class 名稱和內建的 0.16 不同，兩份同時載入沒有問題。

限制：其他檔案的修改影響到預覽時，會重新載入整頁，展開的行會收回。內建的預覽沒有提供只更新內容的方法。

## 階段 4：跳到定義、說明文字裡的 term 和引用（已完成）

- 說明文字裡的 `` `$imp ph ps` `` 顯示成公式，`` `@syl` `` 顯示成連結。規則見 [markdown.md](../../mmv3/docs/markdown.md#說明文字裡的-term-和引用)。
- 用行內程式碼，而不是新的分隔符號，所以兩個 Markdown parser 都不用修改。試過的其他寫法都有衝突：`$[…]$` 會被內建的數學式吃掉，`[[syl]]` 可能變成一般的連結。
- 核心新增 `CheckResult.inlines`、`syntaxTree(path, source)` 和 `Declaration.nameRange`，kernel 沒有修改。以後的 outline、找出所有引用、改名都可以使用 `syntaxTree`。
- `toPage(check, path)`（mmv3-view 的 `page.ts`）回傳預覽一個檔案需要的所有內容，包含 `toCards` 的卡片。
- 行號前面用 ✓ 和 ✗ 表示每個宣告是否通過（`src/gutter.ts`），`.mmv3` 沒有預覽時也看得出來。
- 內建的預覽打開其他檔案時，只能捲動到寫在 Markdown 裡的標題和 id，不認得卡片的 id。所以 `media/preview.js` 會記住點了哪個定理，載入後再捲動。

限制：

- 定理在 `.mmv3` 檔案時沒有預覽，連結會用編輯器打開它的那一行。
- 說明文字裡的 term 和引用，在編輯器裡的顏色和一般的行內程式碼相同。

## 之後再說

- hover、outline、找出所有引用、改名
- 自動完成，以及依目前的 hypotheses 建議可以引用的定理
- 匯出成靜態網站
- 在內建的所見即所得 Markdown 編輯器裡顯示卡片（`markdown.codeBlockEditorProviders`）

## 不做

- 自己的側邊面板：預覽會跟著編輯器捲動，寫到一半的提示也在卡片上，先看看夠不夠用
- LSP、瀏覽器版 VS Code、上架
