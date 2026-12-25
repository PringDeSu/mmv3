# mmv3-vscode

在 VS Code 裡寫 [mmv3](../mmv3) 證明。支援 `.mmv3`，以及在 Markdown 裡寫證明的 `.mmv3.md`（[規則](../mmv3/docs/markdown.md)）。

- 區塊上色，錯誤直接標在原檔上。還沒存檔的內容也會檢查。
- 行號前面的 ✓ 和 ✗ 表示每個宣告是否通過。axiom、symbol 和 type 的 ✓ 只代表寫法正確。
- 在 `.mmv3.md` 按 Ctrl+K V 打開預覽，每個區塊會變成一張有公式的卡片。點證明的某一行可以展開 substitution，寫到一半時會說明還缺什麼。
- 在說明文字裡用 `` `$imp ph ps` `` 寫 term，預覽時會變成公式；用 `` `@syl` `` 引用定理，會變成連結，滑鼠移上去顯示敘述。
- 按 F12 或 Ctrl+點擊跳到定義：定理、symbol、type、同一個證明的 `!0` 和 `@0`，以及 include 的檔案。說明文字裡的 term 和引用也可以。
- 自動從最外層的章節檔開始檢查，狀態列會顯示是哪一個。
- 在 Markdown 裡輸入 `mmv3`，從建議中選擇，會放入一個新的區塊。沒有出現建議時按 Ctrl+Space。

規劃和進度見 [docs/plan.md](docs/plan.md)。

## 安裝

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
npm install
npm run package
code --install-extension mmv3-vscode-0.0.1.vsix
```

## 設定

`mmv3.entry`：從哪個檔案開始檢查。通常不用設定，會自動尋找。一個檔案屬於很多本書時，寫在 `.vscode/settings.json` 指定要用哪一本：

```json
{ "mmv3.entry": "book.mmv3.md" }
```

路徑相對於打開的資料夾。規則見 [docs/plan.md](docs/plan.md#從哪個檔案開始檢查)。

## 開發

在 VS Code 按 F5，會用範例書打開一個新的視窗。

```bash
npm run check          # 型別檢查 + 所有測試
npm test               # 不需要 VS Code 的測試
npm run test:vscode    # 在背景的 VS Code 執行，不會出現視窗
```

- 不依賴 VS Code 的部分：`checker.ts` 檢查，`card.ts` 和 `inline.ts` 產生卡片、公式和連結，`markdown.ts` 把 Markdown 裡的內容換成它們，`definition.ts` 尋找定義。
- `media/preview.js` 在預覽裡執行，只負責點了引用之後，捲動到其他檔案的定理。
- `project.ts`、`preview.ts`、`extension.ts` 負責和 VS Code 連接。
- 語言的行為都在 `../mmv3`，不要在這裡重寫。
