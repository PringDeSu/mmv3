# mmv3-vscode

在 VS Code 裡寫 [mmv3](../mmv3) 證明。支援 `.mmv3`，以及在 Markdown 裡寫證明的 `.mmv3.md`（[規則](../mmv3/docs/markdown.md)）。

- 區塊上色，錯誤直接標在原檔上。還沒存檔的內容也會檢查。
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

`mmv3.entry`：從哪個檔案開始檢查，相對於 workspace 資料夾。一個檔案屬於很多本書時才需要，留空時選路徑排在最前面的。

## 開發

在 VS Code 按 F5，會用範例書打開一個新的視窗。

```bash
npm run check          # 型別檢查 + 所有測試
npm test               # 不需要 VS Code 的測試
npm run test:vscode    # 在背景的 VS Code 執行，不會出現視窗
```

檢查的邏輯在 `src/checker.ts`，不依賴 VS Code。語言的行為都在 `../mmv3`，不要在這裡重寫。
