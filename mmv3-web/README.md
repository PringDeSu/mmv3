# mmv3-web

mmv3 的 playground：在瀏覽器裡寫定理、即時檢查，並用 KaTeX 顯示證明過程。純靜態網站，不需要 server。

支援 `.mmv3`，以及在 Markdown 裡寫證明的 `.mmv3.md`（[規則](../mmv3/docs/markdown.md)）。

語言核心在 [mmv3](../mmv3)，和 mmv3-vscode 共用的程式在 [mmv3-view](../mmv3-view)，這裡只有介面。規劃見 [docs/plan.md](docs/plan.md)，預覽和跳到定義等功能見[從 mmv3-vscode 搬過來的功能](docs/from-vscode.md)。

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
(cd ../mmv3-view && npm install)               # 不用 build，修改後直接生效
npm install
npm run dev
```

介面的文字在 [src/i18n.ts](src/i18n.ts)，有英文和中文，預設是英文。卡片裡的文字在 `../mmv3-view/src/messages.ts`。

其他指令：`npm test`、`npm run build`、`npm run lint`。
