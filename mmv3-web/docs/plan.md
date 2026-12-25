# Playground 第一版規劃

## 和核心的分工

- 語言的行為（語法、驗證、LaTeX、多檔案）都在 `../mmv3`，這裡**不重寫任何驗證邏輯**，只呼叫它的 API。
- 對外的 API 列在 `../mmv3/src/index.ts`。會用到的：
  - `checkProject(entry, read)`：檢查一個檔案和它用到的所有檔案。`read(path)` 從 playground 的檔案裡找，路徑例如 `ch1/a1i.mmv3`，找不到時回傳 `undefined`。讀不到 `entry` 時會 throw。
  - `toJson(result)`：轉成畫面需要的資料，term 同時有 `text` 和 `latex`。不要直接使用很大的 `Term` 物件。
  - `parser`：Lezer parser，給 CodeMirror 上色。註解的節點是 `Comment`，關鍵字是 `TypeKeyword`、`TheoremKeyword` 等，完整清單見 `../mmv3/src/syntax/mmv3.grammar`。
- 規則文件：`../mmv3/docs/kernel.md`、`import.md`（章節檔）、`display.md`（LaTeX）。
- 需要改核心時，在 `../mmv3` 修改、跑 `npm run check`，不要在這裡繞過。
- 定理是否成立只看 `ok`。有 `result` 只代表那一行算得出結果。

## 畫面

```text
┌────────────┬──────────────────────┬──────────────────────┐
│  - book    │ theorem syl() { … }  │ syl  ✓               │
│  base      │   0: a1i[ps: ph] !1; │ φ→ψ , ψ→χ ⇒ φ→χ      │
│  ch1/      │   1: a2i @0;         │ 0   a1i !1   φ→(ψ→χ) │
│  ch2/      │   qed: ax-mp !0 @1;  │ 1   a2i @0   …       │
│   syl      │                      │ ──────────────────── │
│            │                      │ 搜尋：定理、symbol     │
└────────────┴──────────────────────┴──────────────────────┘
```

## 功能

1. **檔案**
   - 支援資料夾，新增、改名、刪除。
   - 存在瀏覽器裡。清除瀏覽器資料就會消失，所以要能匯出、匯入 ZIP。
   - 第一次開啟時放入範例，內容可取自 `../mmv3/test/fixtures/valid/book/`。
2. **編輯器**（CodeMirror）
   - 上色、縮排、相對行號、Vim mode。
   - 停止輸入約 0.3 秒後檢查。
   - 錯誤依 `range` 直接標在程式碼上。`range` 是 UTF-16 offset，和 CodeMirror 的位置相同。
   - 標示要對應到檢查時的內容，文字已經改變時不能顯示舊的結果。
3. **目前的定理**（右上，最重要的功能）。已經由整個檔案的預覽取代，見 [from-vscode.md](from-vscode.md)。
   - 游標在哪個宣告，就顯示它的內容，寫到一半也會更新。
   - 定理顯示 hypotheses、結論、dvar，以及每一行的引用、substitution 和結果。
   - 沒有結果的行改為顯示引用的 statement：還沒決定的變數是半透明的，並標出缺少或不符合的 args。這些資料由核心附在每一行，不從錯誤代號推導，所以還沒打分號時也看得到。
4. **列表與搜尋**（右下）
   - 列出所有看得到的 type、symbol、statement，可依名稱前綴搜尋，並顯示是否通過。
5. **深色模式**

## 從哪個檔案開始檢查

章節裡的檔案通常不能單獨檢查，所以要知道整本書是哪個檔案：

- 使用者可以把一個檔案設為**起點**，例如 `book.mmv3`。之後打開任何檔案，都從起點開始檢查。
- 起點用不到目前的檔案，或沒有設定起點時，自動從它所屬的最外層章節檔開始檢查。不屬於任何一本書時從它自己開始，方便做實驗。規則在 mmv3-view 的 `checkOpen`。
- 結果中的每個宣告和錯誤都有 `file`，用來分辨屬於哪個檔案。

## 第一版不做

Markdown 頁面、自動完成、跳到定義、分享連結、離線安裝。

## 技術

- React、Vite、KaTeX（已安裝），樣式沿用 Bootstrap。
- CodeMirror 使用 `@uiw/react-codemirror`，Vim mode 使用 npm 上的 `@replit/codemirror-vim`。舊版從 GitHub 安裝後者，npm 12 預設會擋。
- ZIP 使用 `fflate`。
- `vite.config.ts` 的 `dedupe` 不能拿掉，否則會載入兩份 Lezer。
- KaTeX 的 `trust` 維持預設的 `false`，因為公式來自使用者的檔案。
- 核心目前直接在 main thread 執行。一般檔案只要幾毫秒，2 萬個檔案約 0.4 秒；真的變慢時再移到 Web Worker。

## 參考舊版

`../mmv3-old/mmv2/src/` 是上一版的 playground，可以參考畫面和操作，但不要搬它的 parser 和驗證程式：

- `App.tsx`：整體畫面、檔案列表、搜尋、卡片。
- `parser/lang.ts`：CodeMirror 的上色與縮排設定。
- `index.css`：樣式。

`../mmv3-old/src/components/` 有較新的 `Card.tsx` 和 `InfoCard.tsx`。
