# Macro 實作計劃：mmv3-vscode

狀態：階段 A 已經完成。整體設計、語法和設定檔的格式見 [mmv3 的計劃](../../mmv3/docs/macro-plan.md)，尋找設定檔的規則見 [mmv3-view 的計劃](../../mmv3-view/docs/macro-plan.md)，這裡只寫這個 repo 的修改。

對應[開發順序](../../mmv3/docs/macro-plan.md#開發順序)的第 4 步（上色）和第 7 步（其餘的部分）。

## 階段 A：內建的 macro

### 1. 讀取設定檔（`src/project.ts`）

- `SOURCES` 目前只有 `.mmv3` 和 `.mmv3.md`，要加上 `book.settings.json`。修改、新增或刪除它時，重新檢查。
- `findSources` 和 `openDocuments` 用 `isFile` 過濾，會把設定檔排除，要另外允許它。還沒存檔的設定也要有效，和其他檔案相同。
- `isFile` 本身不修改，因為預覽和行號前的 ✓ 也使用它，而設定檔不需要這些。
- `#isUsed` 的規則不變：只打開設定檔時，也算使用了 mmv3。Extension 目前不會因為打開 JSON 而啟動，所以 `activationEvents` 要加上 `workspaceContains:**/book.settings.json`。

### 2. 顯示錯誤（`src/extension.ts`）

- 設定檔的錯誤標在設定檔上。`showDiagnostics` 從 `Check.sources` 找內容，所以 mmv3-view 要把設定檔放進去。
- 狀態列的提示加上使用的是哪一份設定檔。

### 3. 和 `mmv3.entry` 的關係

兩者都能指定起點。有設定檔的書以設定檔為準，`mmv3.entry` 只用在沒有設定檔的書，行為和現在相同。

- 更新 `package.json` 裡的說明、README 的「設定」和[開發文件](development.md#從哪個檔案開始檢查)，建議改用設定檔。
- 先不移除 `mmv3.entry`。

### 4. 上色（`syntaxes/mmv3.tmLanguage.json`）

- 新增 `derive`：關鍵字和 `axiom`、`theorem` 同色，名稱和定理同色。Macro 名稱和來源也要有各自的顏色。
- 還沒寫完的證明，用「下一個宣告的關鍵字」判斷結尾。`proof` 和 `substitution` 的 `end` 都有這份清單，兩處都要加上 `derive`。
- 測試會比對上色和核心 parser 的結果，範例來自核心 `test/fixtures/valid/` 裡所有的 `.mmv3`。核心加入使用 `derive` 的範例書時，上色要一起完成，否則這個測試會失敗。

### 測試

- `test/grammar.test.ts`：`derive` 的上色，以及寫到一半的證明後面接 `derive`。
- `test/vscode/run.ts` 目前只複製 `markdown-book`，要加上 `macro-book`。
- `test/vscode/suite.ts`：
  - 打開使用 `derive` 的書，沒有錯誤。
  - 修改設定檔但還沒存檔，錯誤會更新。
  - 從引用跳到 `derive`。
  - 預覽有產生的定理的卡片。

執行 `npm run check`。

## 階段 B：讓其他 extension 提供 macro

等有第二種真實的 macro 驗證過核心的介面之後再做。

`activate` 目前回傳 `{ extendMarkdownIt }`，加上：

```ts
registerMacro(macro: Macro): vscode.Disposable
```

別的 extension 在自己的 `package.json` 寫 `"extensionDependencies": ["mmv3.mmv3-vscode"]`，然後：

```ts
export async function activate(context: vscode.ExtensionContext) {
  const mmv3 = vscode.extensions.getExtension('mmv3.mmv3-vscode')
  const api = await mmv3?.activate()
  context.subscriptions.push(api.registerMacro(myMacro))
}
```

- 註冊或移除後，重新檢查所有打開的書。
- 名稱重複，或沒有使用 `作者.名稱` 的格式時，直接 throw。
- 對方的 extension 要自己設定 `activationEvents`。它啟動之前，設定檔會短暫出現 `MACRO_UNKNOWN`，註冊後消失。
- 對方只需要核心的型別，不需要打包核心，因為建立 term 的工具由核心傳入。
- 這些程式沒有隔離，權限和一般的 extension 相同，由使用者決定要不要安裝。無窮迴圈會卡住整個 extension host。README 要說明。

## 展開（已經完成）

把 `derive` 換成一般的定理，使用方式見 [README](../README.md#展開-derive)。網頁版的 macro 固定是內建的，所以沒有這個功能。階段 B 之後，展開是把使用第三方 macro 的書交給別人的方式。

## 之後再說

- 設定檔的 JSON schema（`contributes.jsonValidation`），編輯時有自動完成和提示。
- 在 `derive` 上 hover 時，顯示產生的定理。
