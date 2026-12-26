# 開發文件：mmv3-view

使用方式見 [README](../README.md)。四個 repo 的分工、版本和發布方式見 [mmv3 的開發文件](../../mmv3/docs/development.md)。

## 內容

| 檔案 | 用途 |
|---|---|
| `checker.ts` | 尋找起點（`Books`、`checkOpen`），每個檔案的錯誤（`diagnosticsByFile`），每個宣告是否通過（`outcomes`） |
| `page.ts` | `toPage`：預覽一個檔案需要的所有內容 |
| `card.ts`、`inline.ts` | 區塊的卡片（每個宣告一張），說明文字裡的 term 和引用 |
| `cite.ts`、`term.ts` | 連到定理的連結和它的敘述，公式。卡片和說明文字共用 |
| `markdown.ts` | `useMmv3`：讓 markdown-it 顯示上面的內容 |
| `definition.ts` | `findDefinition`：跳到定義 |
| `messages.ts` | 卡片裡的文字，有中文和英文 |
| `html.ts`、`tex.ts` | 組成 HTML 並跳脫文字，用 KaTeX 排版並記住結果 |
| `preview.css` | 卡片的樣式 |

對外的 API 都列在 `index.ts`。

## 不能破壞的規則

1. **不重寫語言的行為。** 語法、檢查、路徑都用核心的 API。需要新的資料時，在 `../mmv3` 加。
2. **不依賴 Node 或 DOM**，由 `tsconfig.browser.json` 檢查。卡片是靜態的 HTML，展開和收合用 `<details>`，不需要 script。
3. **看得到的卡片一定檢查過。** 核心和預覽使用不同的 Markdown parser，所以 `useMmv3` 會比對每個區塊的位置和內容，也會確認每個 term 和引用都有結果。對不上時顯示「沒有檢查」，不能猜。
4. **檔案的內容不可信任。** 所有文字都用 `html` 組合，它會自動跳脫，只有 `Html` 物件會原樣輸出。KaTeX 的 `trust` 不能開啟。
5. **文字要有中文和英文。** 核心的錯誤訊息只有英文，直接顯示。

## 從哪個檔案開始檢查

章節裡的檔案通常不能單獨檢查，所以要先找到整本書的起點。規則在 `checkOpen`，依序是：

1. **[設定檔](../../mmv3/docs/macro.md#設定檔)**，有兩種情況：
   - 沿著 `include` 往上走（包含檔案自己），遇到某份設定的 `entry`。有很多份時選資料夾最淺的，因為 `include` 別人的書時用自己的設定；一樣深時依路徑排序。
   - 沒有任何檔案 `include` 它時，它可能是被 `import` 的，所以由近到遠嘗試上層資料夾裡的設定。檢查時真的有讀到它才採用。
2. 使用者指定的起點（`preferred`），但是要真的用到目前的檔案。
3. 自動尋找：找 `include` 它的章節檔，再找 `include` 那個章節檔的檔案，直到沒有人包含它。

設定檔壞掉、不知道書從哪裡開始時，只能用第 2 和第 3 點，所有的 `derive` 都不能使用。這時把最近的上層資料夾裡那份設定檔的錯誤也放進 `Check`，否則看不出原因。代價是不屬於那本書的草稿也會看到。

自動尋找時：

- 和檔名、資料夾的位置無關。
- 沒有章節檔包含它，或章節檔互相 `include`：從它自己開始。
- 屬於很多本書：選完整路徑按字母排序最前面的，只是為了讓結果固定。
- `import` 不算，因為被 import 的檔案單獨檢查時，證明的結果相同。

每本書只檢查一次，結果是 `Check`。使用設定檔時 `Check.settings` 是它的路徑，`entry` 仍然是章節檔或普通檔。`Check.sources` 是檢查時讀到的內容，顯示時要用它，不能用編輯器裡的，否則位置會對不上。

## 卡片

- `toCards` 回傳每個 `mmv3` 區塊的 HTML。區塊裡的 include 和 import 合成一張，之後每個宣告一張，最後是不屬於任何宣告的錯誤。連續的 type 和 symbol 排在一起，欄位才能對齊。
- 同一個錯誤只顯示一次：屬於某一行證明的顯示在那一行，屬於宣告的顯示在那張卡片。`EXPLAINED` 裡的代號已經用公式說明，不列出訊息。
- 定理和每一行證明有固定的 id，所以前面插入新的一行時，展開的仍然是原本那一行。id 和 `data-line` 是對外的 API，格式見 [README](../README.md#卡片的-id-和屬性)。
- `derive` 的卡片和手寫的定理相同，也能展開每一行證明。那些行在原始碼裡沒有位置，所以沒有 `data-line`，由整張卡片代表。沒通過時沒有證明，可能連敘述都沒有，只顯示名稱和錯誤。
- `isSamePage` 用來判斷其他檔案的修改有沒有影響到這個預覽。

滑鼠移到引用上顯示敘述，以及展開 substitution 的樣式，需要 Chrome 和 Edge 131、Firefox 147、Safari 26 以上。

### 效能

公式會記住結果，不會每次重新排版。一個檔案有 100 個定理時，更新卡片約 5 ms，500 個約 20 ms（2026 年 12 月測量，每個定理有兩行證明）。

## 開發

```bash
npm run check    # 型別檢查 + 測試
```

這裡直接匯出 `.ts`，不用 build。修改之後，也要在 `../mmv3-vscode` 執行 `npm run check`，在 `../mmv3-web` 執行 `npm test`。

| 要修改 | 位置 |
|---|---|
| 核心新增一種宣告 | `definition.ts` 的 `USES` 和 `DECLARATIONS`，`card.ts` 的 `toBlock` |
| 核心新增錯誤代號 | 預設會直接顯示訊息。要用公式說明時，修改 `card.ts` 的 `toLine` 和 `EXPLAINED` |
| 卡片裡的文字 | `messages.ts` |
| 新的 CSS 變數 | `preview.css`，也要在 mmv3-web 的 `index.css` 定義 |

- KaTeX 的版本範圍要和 mmv3-web 相同，因為網頁打包時只用 mmv3-web 的那一份。
- `markdown-it` 只在測試使用，維持在 14 版。
