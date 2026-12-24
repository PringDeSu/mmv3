# mmv3

以純文字撰寫、由小型 kernel 驗證的形式化證明系統。Kernel 的規則見 [docs/kernel.md](docs/kernel.md)，
語法範例見 [prop.mmv3](test/fixtures/valid/prop.mmv3)。

需要 Node 24.2 以上，不需要 build。

```bash
npm install
npm run check        # 型別檢查 + 測試
npm run grammar      # 修改 src/syntax/mmv3.grammar 之後重新產生 parser
```

## 多個檔案

用章節檔依序列出檔案，後面的看得到前面的，不用寫 import。範例見 [book.mmv3](test/fixtures/valid/book/book.mmv3)：

```text
include "./base.mmv3";
include "./ch1/chapter.mmv3", "./ch2/chapter.mmv3";
```

可以獨立使用的檔案也可以用 `import "./base.mmv3";` 指明它需要什麼。完整規則見 [docs/import.md](docs/import.md)。

## CLI

```bash
node src/cli.ts foo.mmv3 bar.mmv3
```

每個檔案連同它用到的檔案各自驗證，也可以直接給章節檔。Exit code：0 全部通過、1 有檔案沒通過、2 用法錯誤或讀不到檔案。

## Server

```bash
npm start            # http://127.0.0.1:3000，用 PORT=8080 npm start 換 port
curl http://127.0.0.1:3000/verify -d '{ "source": "type wff #0000ff;" }'
```

`POST /verify` 接受單一檔案，或一起送出的多個檔案。其他檔案只會從 `files` 裡找，不會讀硬碟：

```json
{ "source": "..." }
{ "entry": "main.mmv3", "files": { "main.mmv3": "...", "lib/base.mmv3": "..." } }
```

回傳：

```text
{
  "ok": false,
  "declarations": [{
    "file": "main.mmv3", "kind": "theorem", "name": "t", "range": { "from": 0, "to": 90 }, "ok": false,
    "statement": {
      "dvars": [], "hyps": [TERM], "concl": TERM,
      "proof": [
        { "range": { "from": 40, "to": 65 }, "name": "0", "cite": "ax-1", "args": [],
          "subst": [{ "variable": TERM, "term": TERM }, { "variable": TERM, "term": TERM }],
          "result": TERM },
        { "range": { "from": 68, "to": 88 }, "name": "qed", "cite": "ax-mp", "args": ["!0"], "subst": [], "result": null }
      ]
    }
  }],
  "diagnostics": [{ "file": "main.mmv3", "code": "ARG_COUNT", "message": "...", "range": { "from": 73, "to": 78 } }]
}
```

- `TERM` 是 `{ "text": "imp ps ph", "latex": "( \\textcolor{#0000ff}{\\psi} \\rightarrow \\textcolor{#0000ff}{\\varphi} )" }`，
  分別是原始碼的寫法和 LaTeX。太長時會截斷，以 `…` 和 `\cdots` 表示。LaTeX 的規則見 [docs/display.md](docs/display.md)。
- 依 `kind` 會有 `type`（`{ color }`）、`symbol`（`{ type, params, isVar, latex }`）或 `statement`。`proof` 是每一行引用的 statement、完整的 substitution（包含自動補上的）和得到的結果。
- 看不懂或有錯的部分是 `null`。有 `result` 不代表證明正確，要看 `ok`。

- 證明有錯也回 200，請看 `ok`。4xx 代表請求本身有問題；body 上限 1 MiB。
- `range` 是 UTF-16 offset，和 JavaScript 的字串 index 相同。
- 驗證沒有時間與記憶體上限，目前只適合在本機使用，不要對外開放。
