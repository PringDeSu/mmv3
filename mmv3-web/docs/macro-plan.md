# Macro 實作計劃：mmv3-web

狀態：已經完成，第三方 macro 除外。整體設計、語法和設定檔的格式見 [mmv3 的計劃](../../mmv3/docs/macro-plan.md)，尋找設定檔的規則見 [mmv3-view 的計劃](../../mmv3-view/docs/macro-plan.md)，這裡只寫這個 repo 的修改。

第一版只支援內建的 macro。

對應[開發順序](../../mmv3/docs/macro-plan.md#開發順序)的第 8 步（第 1 節和第 3 節）和第 9 步（第 2 節和第 4 節）。

## 1. 讓設定檔成為專案的檔案

目前只認得 `.mmv3` 和 `.mmv3.md`，其他檔案會被略過或改名。`book.settings.json` 和其他檔案一樣存在 `files`，用核心的 `isBookSettings` 分辨。

| 檔案 | 修改 |
|---|---|
| `src/files.ts` | `toFilePath` 不要替 `book.settings.json` 加上 `.mmv3.md`，所以可以直接新增這個檔案 |
| `src/zip.ts` | 匯入時不能略過設定檔，否則匯出再匯入之後 `derive` 都會失敗。只有設定檔的 ZIP 也可以匯入 |
| `src/store.ts` | 範例的 `import.meta.glob` 加上設定檔 |
| `src/language.ts` | `languageFor` 目前把 Markdown 以外的檔案都當成 mmv3，設定檔要當成一般文字，不套用 mmv3 的上色和縮排 |
| `src/markdown.ts` | 預覽目前把 Markdown 以外的檔案都當成 mmv3 來顯示卡片，設定檔要另外處理，不顯示卡片 |

設定檔只能移動到其他資料夾，不能改檔名：改名後它不再是設定檔，匯出再匯入時還會消失。

設定檔的錯誤由 `check.result.diagnostics` 提供，`file` 是設定檔，現有的標示和檔案列表的錯誤數量可以直接使用。

## 2. 起點改存在設定檔

目前「設為起點」（⚑）存在瀏覽器的 `mmv3:start`，匯出後就不見了。改成寫入設定檔的 `entry`：

- 專案最外層沒有 `book.settings.json` 時建立一份，只有 `entry`，沒有啟用任何 macro。
- 已經有時只改 `entry`，其他內容保留。JSON 有錯時不修改，請使用者先修正。
- 寫入時用固定的縮排，所以原本的排版可能改變。
- 目前的起點再按一次 ⚑ 時打開設定檔。要取消起點就刪除設定檔。
- 改名或移動起點時，一起更新設定檔的 `entry`。移動設定檔自己時也要，因為路徑相對於它。
- 刪除起點時不修改設定檔，由核心回報 `FILE_NOT_FOUND`。

### 已經在使用的人

- 有 `mmv3:start` 但沒有設定檔時，行為和現在相同，不自動建立檔案。
- 有設定檔時以它為準。第一次用 ⚑ 寫入設定檔後，清除 `mmv3:start`。

**`mmv3:start` 這個 key 必須一直存在。** `store.ts` 用「沒有這個 key」判斷第一次開啟，然後放入範例，會蓋掉同名的檔案。

- 「清除」是寫入空字串，不是移除。
- 範例改用設定檔後，起點是 `undefined`，和初始值相同，`updateProject` 會以為沒有改變而不寫入。第一次開啟時要另外寫入空字串。

## 3. 編輯器和列表

- `src/language.ts`：`styleTags` 加入 `DeriveKeyword`、`DeriveDef/Name` 和 `Macro`；`DECLARATION` 加入 `derive`，否則縮排會從錯的宣告開始算。
- `src/DeclarationList.tsx`：產生的定理和一般的定理一樣可以搜尋和跳轉。失敗的 `derive` 可能沒有 `statement`，要確認不會出錯。
- `src/i18n.ts`：新的文字都要有英文和中文。
- 卡片和跳到定義由 mmv3-view 處理，這裡不用改。

## 4. 範例

`src/example/` 改成複製自核心的 `test/fixtures/valid/macro-book/`，它有設定檔，也使用 `derive`，讓第一次使用的人看得到。[開發文件](development.md)和[核心的開發文件](../../mmv3/docs/development.md#測試)裡的來源要跟著改。

已經有檔案的人不會看到新的範例，因為範例只在第一次開啟時放入。

## 測試

- `files.test.ts`：新增、移動設定檔和起點，`entry` 正確更新，設定檔不能改檔名。
- 第一次開啟之後再開啟一次，修改過的範例還在。
- ZIP：匯出再匯入後，內容和設定檔都相同。
- `language.test.ts`：`derive` 的上色和縮排。
- `check.test.ts`：有設定檔時從它開始；沒有時仍然使用原本的起點。

執行 `npm test`、`npm run build` 和 `npm run lint`，再用瀏覽器確認：第一次開啟、只有 `mmv3:start` 的舊資料、修改設定檔後立刻重新檢查。

## 第三方 macro

目前決定不做：網頁版用來試用和暫時寫一些東西，macro 固定是內建的。使用第三方 macro 的書，先在 VS Code [展開](../../mmv3-vscode/README.md#展開-derive)，就能在這裡打開。以下是考慮過的作法。

### Build 時加入

把 macro 裝成 npm 套件，加進傳給 mmv3-view 的 `macros`，再 build 一次。想用自己的 macro 的人可以 fork，或送 PR 到這個 repo。等核心開放第三方 macro 時再做。

### 執行時載入

讓使用者貼上網址或上傳 `.js` 在技術上可行，但不能直接在頁面裡執行：

- 它能讀寫 `localStorage` 裡的所有檔案，也能把內容傳到別的地方。
- 要隔離的話，要放進 sandboxed iframe，並用 CSP 禁止連線。頁面和它只能非同步溝通，而現在的檢查是同步的（`useCheck` 的 `useMemo`）。
- 所以要把整個檢查搬進去。結果裡有 `Term` 和函式（`notation`、`visibleFiles`），不能直接傳回來，mmv3-view 也要跟著改。
- 好處是無窮迴圈可以中止，介面也不會卡住。

如果以後因為效能要把檢查移到 worker，可以一起考慮。
