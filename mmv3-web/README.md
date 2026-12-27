# mmv3-web

mmv3 的 playground：在瀏覽器裡寫定理、即時檢查，並用 KaTeX 顯示證明過程。純靜態網站，不需要 server。

它用來試用和暫時寫一些東西。正式寫定理請用 [mmv3-vscode](../mmv3-vscode)。

支援 `.mmv3`，以及在 Markdown 裡寫證明的 `.mmv3.md`（[規則](../mmv3/docs/markdown.md)）。檔案存在瀏覽器裡，清除瀏覽器資料就會消失，可以匯出和匯入 ZIP。

檔案旁邊的 ⚑ 指定從哪個檔案開始檢查，寫在 `book.settings.json`。可以使用的 macro 也寫在這個檔案，見 [macro.md](../mmv3/docs/macro.md)。

語言核心在 [mmv3](../mmv3)，和 mmv3-vscode 共用的程式在 [mmv3-view](../mmv3-view)，編輯器和預覽在 [mmv3-ui](../mmv3-ui)。程式怎麼組成和怎麼修改見[開發文件](docs/development.md)。

需要 Node 24.2 以上。

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
(cd ../mmv3-view && npm install)               # 這兩個不用 build，修改後直接生效
(cd ../mmv3-ui && npm install)
npm install
npm run dev
```

其他指令：`npm test`、`npm run build`（輸出到 `dist/`）、`npm run lint`。
