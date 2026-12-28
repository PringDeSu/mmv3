# 開發文件：mmv3-vscode

使用方式見 [README](../README.md)。所有 repo 的分工、版本和發布方式見 [mmv3 的開發文件](../../mmv3/docs/development.md)。

這個 repo 只負責和 VS Code 連接：

- 語言的行為都在 [mmv3](../../mmv3)。
- 尋找起點、卡片、公式、連結、跳到定義都在 [mmv3-view](../../mmv3-view/docs/development.md)，和 mmv3-web 共用。

## 內容

| 檔案 | 用途 |
|---|---|
| `src/extension.ts` | 啟動，把檢查結果送到錯誤標示、狀態列、行號旁的符號和預覽 |
| `src/project.ts` | `Project`：workspace 裡的檔案、設定檔和檢查結果，檔案改變時重新檢查 |
| `src/preview.ts` | 內建 Markdown 預覽裡的卡片，以及什麼時候要重新整理 |
| `src/gutter.ts` | 行號前面的 ✓ 和 ✗ |
| `src/expand.ts` | 展開 `derive` 的指令 |
| `media/preview.js` | 在預覽裡執行，只負責點了引用之後，捲動到其他檔案的定理 |
| `syntaxes/` | 上色。`markdown.tmLanguage.json` 處理 Markdown 裡的區塊 |
| `snippets/`、`language-configuration.json` | 新增區塊的 snippet，括號和註解 |
| `build.ts` | 用 esbuild 打包到 `dist/`，包含核心和 mmv3-view |

## 什麼時候檢查

`Project` 監看 workspace 裡的檔案、`book.settings.json`、還沒存檔的內容和設定。設定檔不是 mmv3 原始碼，所以沒有預覽和行號旁的符號。

- 停止輸入 0.3 秒後檢查，打開或關閉檔案、修改設定時立刻檢查。
- 只檢查打開的檔案所屬的書，還沒存檔的內容優先於硬碟。
- 一般的 Markdown 也會啟動 extension，所以用到 mmv3 之前什麼都不做。打開設定檔也算用到。
- 預覽和跳到定義可能在檢查之前就需要結果，這時 `check(path)` 會先檢查完再回傳。

檢查在 extension host 裡直接執行。`checkOpen` 不依賴 VS Code，以後太慢時可以移到 worker。

## 從哪個檔案開始檢查

自動尋找的規則見 [mmv3-view 的開發文件](../../mmv3-view/docs/development.md#從哪個檔案開始檢查)，`mmv3.entry` 的規則見 [README](../README.md#設定)。

- `mmv3.entry` 就是 `checkOpen` 的 `preferred`，有設定檔的書不會用到。路徑相對於檔案所在的 workspace folder，由 `configuredEntry` 轉成完整路徑。
- 狀態列顯示目前的起點，按一下可以打開它。

## 內建的 Markdown 預覽

卡片放在內建的預覽裡，所以數學式、捲動同步等功能都能沿用。以下在 code-oss 1.138 查證或實測：

- Extension 可以改變區塊的顯示方式（`markdown.markdownItPlugins`），也能加入 CSS 和 script。
- 只有在 renderer rule 裡拿得到檔案的 URI（`env.currentDocument`），tokenize 時是 `undefined`。所以要改 `md.renderer.rules.fence`，不能用 core rule。
- 編輯目前的檔案時，預覽只更新改變的部分，展開的 `<details>` 不會收回。
- 其他檔案改變時，預覽不會自己更新，要執行 `markdown.preview.refresh`。它會重新載入整頁，所以只在結果真的有變時執行。
- 打開其他檔案時，只能捲動到寫在 Markdown 裡的標題和 id，不認得卡片的 id。所以 `media/preview.js` 會記住點了哪個定理，載入後再捲動。
- 內建的 KaTeX 是 0.16 版，我們使用自己的 0.19 和 CSS。它們的 class 名稱不同，同時載入沒有問題。

用行內程式碼寫 term 和引用，而不是新的分隔符號，也是為了配合它：`$[…]$` 會被內建的數學式吃掉，`[[syl]]` 可能變成一般的連結。

## 展開 derive

`src/expand.ts` 決定要換哪些 `derive`，換成什麼由核心的 `expandDerive` 決定。

- 展開整本書時，有些檔案沒有打開。先用 `openTextDocument` 打開它們再檢查一次，檢查的內容才會和要修改的相同。
- 所有修改放在同一個 `WorkspaceEdit`，所以可以一次復原。不自動存檔，使用者可以先看過。

## 上色

TextMate grammar 不能使用核心的 parser，要自己維護。`test/grammar.test.ts` 會比對兩者對範例檔的結果。

- 核心新增宣告的關鍵字時，`proof` 和 `substitution` 的 `end` 也要加上。寫到一半的證明靠它們判斷結尾。
- 說明文字裡的 term 和引用，在編輯器裡的顏色和一般的行內程式碼相同。

## 開發

在 VS Code 按 F5，會用核心的範例書打開一個新的視窗。

```bash
npm run check          # 型別檢查 + 所有測試
npm test               # 不需要 VS Code 的測試
npm run test:vscode    # 在背景的 VS Code 執行，不會出現視窗
npm run package        # 產生 .vsix
```

- `test:vscode` 使用暫時的設定和範例書的複本，不影響平常使用的 VS Code。用 `CODE=/path/to/code` 指定要用哪一個。
- 所有程式都打包在 `dist/`，所以 `.vsix` 不包含 `node_modules`。發布什麼由 `.vscodeignore` 決定。
- 版本改變時，README 裡 `.vsix` 的檔名也要改。

## 限制

- 其他檔案的修改影響到預覽時，會重新載入整頁，展開的行會收回。內建的預覽沒有提供只更新內容的方法。
- `.mmv3` 檔案沒有預覽，連到裡面的定理時會用編輯器打開它的那一行。

## 之後再說

- hover、outline、找出所有引用、改名。核心的 `syntaxTree` 已經有需要的資料。
- 自動完成，以及依目前的 hypotheses 建議可以引用的定理。
- 匯出成靜態網站。卡片是靜態的 HTML，可以直接使用。
- 在內建的所見即所得 Markdown 編輯器裡顯示卡片（`markdown.codeBlockEditorProviders`）。

不做：自己的側邊面板、LSP、瀏覽器版 VS Code、上架。
