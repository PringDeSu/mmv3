# mmv3-vscode

在 VS Code 裡寫 [mmv3](../mmv3) 證明。支援 `.mmv3`，以及在 Markdown 裡寫證明的 `.mmv3.md`（[規則](../mmv3/docs/markdown.md)）。

- 區塊上色，錯誤直接標在原檔上。還沒存檔的內容也會檢查。
- 行號前面的 ✓ 和 ✗ 表示每個宣告是否通過。axiom、symbol 和 type 的 ✓ 只代表寫法正確。
- 在 `.mmv3.md` 按 Ctrl+K V 打開預覽，區塊裡的每個宣告會變成一張有公式的卡片。點證明的某一行可以展開 substitution，寫到一半時會說明還缺什麼。
- 在說明文字裡用 `` `$imp ph ps` `` 寫 term，預覽時會變成公式；用 `` `@syl` `` 引用定理，會變成連結，滑鼠移上去顯示敘述。
- 按 F12 或 Ctrl+點擊跳到定義：定理、symbol、type、同一個證明的 `!0` 和 `@0`，以及 include 的檔案。說明文字裡的 term 和引用也可以。
- 自動從設定檔 `book.settings.json` 或最外層的章節檔開始檢查，狀態列會顯示是哪一個。
- 支援用 `derive` [產生定理](../mmv3/docs/macro.md)，也能[展開](#展開-derive)成一般的寫法。只能使用內建的 macro。
- 在 Markdown 裡輸入 `mmv3`，從建議中選擇，會放入一個新的區塊。沒有出現建議時按 Ctrl+Space。

程式怎麼組成和怎麼修改見[開發文件](docs/development.md)。

## 安裝

需要 VS Code 1.138 以上，以及 Node 24.2 以上。

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
(cd ../mmv3-view && npm install)               # 不用 build
npm install
npm run package
code --install-extension mmv3-vscode-1.1.0.vsix
```

## 展開 derive

把 `derive` 換成一般的定理，之後就不需要 macro。按 Ctrl+Shift+P，選擇：

| 指令 | 展開哪些 |
|---|---|
| mmv3：展開 derive | 游標所在的那一行，或選取範圍裡的 |
| mmv3：展開整本書的 derive | 目前的檔案所屬的整本書，包括 `import` 和 `include` 的其他檔案 |

- 修改後不會自動存檔，可以復原。
- 沒有通過的 `derive` 維持原樣，並顯示它們的名稱。
- 要在網頁版打開時，展開整本書，再刪掉 `book.settings.json` 裡網頁版沒有的 macro。

## 設定

從哪個檔案開始檢查，建議寫在書的資料夾裡的 [`book.settings.json`](../mmv3/docs/macro.md#設定檔)，使用 `derive` 時一定要有：

```json
{ "entry": "./book.mmv3.md" }
```

它和其他檔案一樣，修改後不用存檔就會重新檢查，錯誤也直接標在上面。

### `mmv3.entry`

只用在沒有 `book.settings.json` 的書。通常不用設定，會自動尋找最外層的章節檔。一個檔案屬於很多本書時，寫在 `.vscode/settings.json` 指定要用哪一本：

```json
{ "mmv3.entry": "book.mmv3.md" }
```

- 路徑相對於打開的資料夾，例如 `logic/book.mmv3.md`。不能寫絕對路徑。存檔後立刻生效。
- 指定的起點沒有用到目前的檔案時，那個檔案仍然自動尋找，所以草稿不受影響。
- 指定的檔案不存在時也會自動尋找，並在狀態列顯示警告。

### 要打開哪個資料夾

只會尋找 workspace 裡的檔案，所以要用 VS Code 打開整本書的資料夾，不能只打開其中一章。
