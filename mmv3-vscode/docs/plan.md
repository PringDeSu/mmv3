# mmv3-vscode 規劃

在 VS Code 裡寫 mmv3 證明。主要格式是 `.mmv3.md`：一般的 Markdown，其中語言是 `mmv3` 的程式碼區塊會被檢查，預覽時變成有公式的卡片。

## 分工

- **`../mmv3`（核心）**：找出 `.mmv3.md` 裡的區塊、檢查、include 和 import。CLI 和 server 因此也能檢查 `.mmv3.md`。
- **這個 repo**：VS Code 的介面，只呼叫核心的 API，不重寫任何驗證邏輯。
- **`../mmv3-web`**：維持現狀，暫時不支援 `.mmv3.md`。

## `.mmv3.md` 的規則

見 [markdown.md](../../mmv3/docs/markdown.md)。最重要的一條：**預覽看得到的 `mmv3` 區塊，就是有檢查的區塊**。

範例書在 `../mmv3/test/fixtures/valid/markdown-book/`，後面的階段都可以拿它來試。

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

- `src/checker.ts`：`checkOpen` 回傳每個打開的檔案的檢查結果，`Check.sources` 是檢查時的內容。不 import `vscode`，以後太慢時可以移到 worker。目前 2 千個定理每次檢查約 0.1 秒，1 萬個約 0.45 秒，包含讀檔。
- 起點是最外層的章節檔。屬於很多本書時選路徑排在最前面的，或用設定 `mmv3.entry` 指定。為此在核心加了 `includedFiles`。
- 「打開的檔案」是指 `workspace.textDocuments`。只開預覽、沒有開編輯器的檔案不一定在裡面，階段 3 要另外處理。
- 上色使用 TextMate grammar，測試會比對它和核心 parser 的結果。
- `npm run test:vscode` 在背景執行真正的 VS Code，預覽也可以這樣測試。

## 階段 3：預覽卡片

1. 改寫 `fence` 的 renderer：只處理 `.mmv3.md` 的 `mmv3` 區塊，用行號找到核心的區塊，再取出其中的宣告。對不上時照原樣顯示程式碼，並註明沒有檢查。
2. 卡片從 mmv3-web 的 `CurrentDeclaration.tsx`、`display.tsx`、`TeX.tsx` 改寫，輸出靜態 HTML。樣式改用 VS Code 的主題顏色。

   | 內容 | 顯示方式 |
   |---|---|
   | theorem | 名稱、✓ 或 ✗、hypotheses、結論、每一行證明的結果。點一下某一行展開 substitution |
   | 寫到一半或有錯的行 | 還缺什麼、哪個 arg 不符合，和 mmv3-web 相同 |
   | axiom | hypotheses 和結論 |
   | type、var、symbol | 每個一列，排成緊湊的表格 |
   | include、import | 檔案清單，附上連結和是否通過 |

3. 預覽更新時若結果還是舊的，先同步檢查完再顯示，不會出現和內容不符的卡片。
4. 其他檔案的修改影響到目前的預覽時，才執行 `markdown.preview.refresh`。

要留意：內建的公式功能使用 KaTeX 0.16，mmv3-web 使用 0.19，兩份 CSS 會同時載入，要確認不會互相干擾。KaTeX 的 `trust` 維持 `false`。

**完成條件**：把整本範例書用 `.mmv3.md` 寫一遍，過程中不需要打開 mmv3-web。

## 階段 4：寫作輔助

先實際使用一段時間，再決定順序：

- 跳到定義、hover、outline、找出所有引用、改名
- 自動完成，以及依目前的 hypotheses 建議可以引用的定理
- 在文字中引用定理，例如 `[[syl]]` 變成連結

## 之後再說

- 匯出成靜態網站
- 在內建的所見即所得 Markdown 編輯器裡顯示卡片（`markdown.codeBlockEditorProviders`）
- mmv3-web 支援 `.mmv3.md`

## 不做

- 自己的側邊面板：預覽會跟著編輯器捲動，寫到一半的提示也在卡片上，先看看夠不夠用
- LSP、瀏覽器版 VS Code、上架
