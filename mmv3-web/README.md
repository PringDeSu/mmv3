# mmv3-web

mmv3 的 playground：在瀏覽器裡寫定理、即時檢查，並用 KaTeX 顯示證明過程。純靜態網站，不需要 server。

語言核心在 [mmv3](../mmv3)，這裡只有介面。要做的內容見 [docs/plan.md](docs/plan.md)。

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
npm install
npm run dev
```

其他指令：`npm test`、`npm run build`、`npm run lint`。
