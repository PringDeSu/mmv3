# mmv3

以純文字撰寫、由小型 kernel 驗證的形式化證明系統，以及使用它的編輯器和遊戲。

```text
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

| 想做什麼 | 專案 |
|---|---|
| 了解語言，或用命令列檢查證明 | [mmv3](mmv3) |
| 用 VS Code 寫證明 | [mmv3-vscode](mmv3-vscode) |
| 在瀏覽器裡試用 | [mmv3-web](mmv3-web) |
| 把一本書當作地圖，玩證明遊戲 | [mmv3-game](mmv3-game) |

[mmv3-view](mmv3-view) 和 [mmv3-ui](mmv3-ui) 是它們共用的程式。

需要 Node 24.2 以上。每個專案的 README 都有安裝的步驟。要修改程式，或想知道它們怎麼分工，見[開發文件](mmv3/docs/development.md)。

使用 [MIT 授權](LICENSE)。
