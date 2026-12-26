# Macro 實作計劃：mmv3-view

狀態：已經完成（第 4 節除外，等開放第三方 macro 時再做）。整體設計、語法和設定檔的格式見 [mmv3 的計劃](../../mmv3/docs/macro-plan.md)，這裡只寫這個 repo 的修改。

對應[開發順序](../../mmv3/docs/macro-plan.md#開發順序)的第 5 步（`checkFrom`，以及第 2 到 4 節的顯示）和第 6 步（第 1 節其餘的部分）。

## 目標

- 有 `book.settings.json` 時，從它開始檢查，mmv3-vscode 和 mmv3-web 不用各自處理。
- `derive` 產生的定理有卡片，也能跳到定義。

## 1. 用設定檔尋找起點（`checker.ts`）

目前 `Books` 沿著 `include` 往上找最外層的章節檔。改成**先找設定檔，找不到才用原本的方式**。

一個檔案屬於哪份設定，依序判斷：

1. 沿著 `include` 往上走（包含檔案自己），遇到某份設定的 `entry` 就用那份。有很多份時，選資料夾最淺的，再依路徑排序，結果才會固定。
2. 只有被 `import`、沒有被 `include` 的檔案：由近到遠嘗試上層資料夾裡的設定，檢查時真的有讀到這個檔案才採用。
3. 都沒有時，和現在相同：先用使用者指定的起點（`preferred`），再用最外層的章節檔。

修改：

- `Books.update(paths, read)`：`paths` 可以包含設定檔，用核心的 `isBookSettings` 分辨，用 `bookEntry` 取得 `entry`。內容沒變時不重新解析，和章節檔相同。
- `checkFrom(entry, read)`：路徑是設定檔時改用 `checkBook`。
- `Check` 增加 `settings?: string`，是使用的設定檔。`entry` 仍然是章節檔，狀態列等顯示不受影響。
- `sources` 要包含設定檔的內容，因為它的錯誤也要換算成行和欄。
- `checkOpen`：打開的檔案是設定檔時，檢查那本書。

設定檔的 JSON 或 `entry` 有錯時，不知道書從哪裡開始。這時其他檔案用第 3 點的方式檢查，所以 `derive` 會是 `MACRO_DISABLED`。只顯示這些看不出原因，所以把最近的上層資料夾裡那份設定檔的錯誤，也放進它們的 `Check`（`sources` 和 `diagnostics`），下游不用修改就會顯示。代價是不屬於那本書的草稿，也會看到設定檔的錯誤。

`isSource` 不修改，設定檔不是 mmv3 原始碼。使用它的地方很多，例如決定要不要預覽。

## 2. 卡片（`card.ts`、`messages.ts`）

- 和定理的卡片相同，名稱旁邊註明「由 `deduction`、`con4` 產生」，來源連到它的定義。連結的寫法和說明文字裡的引用相同。
- 沒有證明的行，因為核心回傳的 `proof` 是空的。錯誤會顯示在整張卡片的下面，現有的判斷方式不用改。
- `derive` 失敗時可能沒有 `statement`，要確認仍然顯示名稱、✗ 和錯誤。目前會走 `toSimple`，它沒有卡片的 id，連結過來時找不到，要補上。
- 文字要有中文和英文。
- 說明文字裡的引用（`inline.ts` 的 `toCite`）目前假設一定有 `statement`。引用失敗的 `derive` 時沒有，會丟出例外，整個預覽都不能顯示。要改成仍然顯示連結和 ✗。

## 3. 跳到定義（`definition.ts`）

- `DECLARATIONS` 加入 `DeriveDef: 'statement'`。來源使用 `Cite`，已經支援。
- 引用 `con4d` 時跳到 `derive` 那一行。核心的 `nameRange` 是原始碼裡的名稱，不用另外處理。
- Macro 的名稱沒有定義可以跳。

## 4. 傳入其他 macro

`checkFrom` 和 `checkOpen` 多收一個可省略的 `macros`，原樣傳給 `checkBook`。第一版沒有人使用，等 mmv3-vscode 開放 `registerMacro` 時再加。

## 測試

- `checker.test.ts`：
  - 有設定檔時從它的 `entry` 開始，沒有時和現在相同。
  - 草稿不屬於那本書時，不使用它的設定。
  - 只有被 `import` 的檔案也能找到設定。
  - 有很多份設定、設定檔壞掉、`entry` 不存在。
  - 修改設定檔之後，結果會更新。
- `card.test.ts`：成功和失敗的 `derive`，以及同一個錯誤只出現一次。
- `inline.test.ts`：引用成功和失敗的 `derive`。
- `definition.test.ts`：從引用跳到 `derive`、從 `derive` 的來源跳到它的定理。

執行 `npm run check`，再到 mmv3-vscode 執行一次。README 的使用範例和[開發文件](development.md)要跟著更新。

## 完成的條件

用核心的範例書，從任何一章打開都能通過檢查，卡片看得出定理是由哪個 macro 產生的。
