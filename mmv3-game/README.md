# mmv3-game

用 [mmv3](../mmv3) 玩的單機證明遊戲。地圖是一本 mmv3 的書，它的定理就是目標：設計定理、證明它、加入 environment，再用它證明下一個，直到完成度 100%。

不用依照書的順序，也不用和書的證明相同。可以先證後面的定理，也可以自己寫 `my.` 開頭的輔助定理。

> 還在開發。遊戲的規則已經完成，但是還沒有 CLI 和畫面，不能直接玩。設計和開發順序見[實作計畫](docs/plan.md)。

## 開發

需要 Node 24.2 以上。

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
npm install
npm run check                                  # 型別檢查 + 測試
```
