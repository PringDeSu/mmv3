# mmv3

以純文字撰寫、由小型 kernel 驗證的形式化證明系統。Kernel 的規則見 [docs/kernel.md](docs/kernel.md)，
語法範例見 [prop.mmv3](test/fixtures/valid/prop.mmv3)。

需要 Node 24.2 以上，不需要 build。

```bash
npm install
npm run check        # 型別檢查 + 測試
npm run grammar      # 修改 src/syntax/mmv3.grammar 之後重新產生 parser
```

## CLI

```bash
node src/cli.ts foo.mmv3 bar.mmv3
```

每個檔案各自驗證。Exit code：0 全部通過、1 有檔案沒通過、2 用法錯誤或讀不到檔案。

## Server

```bash
npm start            # http://127.0.0.1:3000，用 PORT=8080 npm start 換 port
curl http://127.0.0.1:3000/verify -d '{ "source": "type wff #0000ff;" }'
```

`POST /verify` 接受 `{ "source": string }`，回傳：

```json
{
  "ok": false,
  "declarations": [{ "kind": "theorem", "name": "t", "range": { "from": 0, "to": 58 }, "ok": false }],
  "diagnostics": [{ "code": "SUBST_MISSING", "message": "...", "range": { "from": 40, "to": 44 } }]
}
```

- 證明有錯也回 200，請看 `ok`。4xx 代表請求本身有問題；body 上限 1 MiB。
- `range` 是 UTF-16 offset，和 JavaScript 的字串 index 相同。
- 驗證沒有時間與記憶體上限，目前只適合在本機使用，不要對外開放。
