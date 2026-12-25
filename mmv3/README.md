# mmv3

以純文字撰寫、由小型 kernel 驗證的形式化證明系統。Kernel 的規則見 [docs/kernel.md](docs/kernel.md)，
證明的寫法見 [docs/proof.md](docs/proof.md)，語法範例見 [prop.mmv3](test/fixtures/valid/prop.mmv3)。

需要 Node 24.2 以上。在這個 repo 裡開發不需要 build，Node 會直接執行 `.ts`。

```bash
npm install
npm run check        # 型別檢查 + 測試 + build
npm run build        # 輸出 dist/，給其他 repo 使用
npm run grammar      # 修改 src/syntax/mmv3.grammar 之後重新產生 parser
```

## 在其他 repo 使用

這個 repo 只包含語言核心，網頁、遊戲、編輯器 extension 都放在各自的 repo。核心不依賴 Node 或 DOM，可以在瀏覽器執行。

```bash
npm run build                 # 在這裡，每次修改後都要重新執行
npm install ../mmv3           # 在使用它的 repo，只需要一次
```

```ts
import { check, checkProject, fileLinks, toJson } from "mmv3";

const result = check(source);                                   // 單一檔案
const book = checkProject("book.mmv3", (path) => files[path]);  // 多個檔案，由你提供讀檔方式
const data = toJson(result);                                    // 可以傳給 UI 或存成 JSON
const links = fileLinks("book.mmv3", source);                   // include 和 import 了哪些檔案
```

- 對外的 API 都列在 [src/index.ts](src/index.ts)。結果裡的 `Term` 可能非常大，不要直接 `JSON.stringify`，請用 `toJson`。
- `parser` 是 Lezer parser，可以給 CodeMirror 上色。用 `npm install ../mmv3` 連結時，要避免打包進兩份 Lezer，在 Vite 設定：

  ```ts
  resolve: { dedupe: ["@lezer/common", "@lezer/lr"] }
  ```

## 多個檔案

用章節檔依序列出檔案，後面的看得到前面的，不用寫 import。範例見 [book.mmv3](test/fixtures/valid/book/book.mmv3)：

```text
include "./base.mmv3";
include "./ch1/chapter.mmv3", "./ch2/chapter.mmv3";
```

可以獨立使用的檔案也可以用 `import "./base.mmv3";` 指明它需要什麼。完整規則見 [docs/import.md](docs/import.md)。

## Markdown

副檔名是 `.mmv3.md` 時，可以在 Markdown 裡寫證明，只有語言是 `mmv3` 的區塊會檢查。可以和 `.mmv3` 互相 include 和 import。
說明文字裡可以用 `` `$imp ph ps` `` 寫 term、用 `` `@syl` `` 引用定理，也會檢查。
規則見 [docs/markdown.md](docs/markdown.md)，範例見 [book.mmv3.md](test/fixtures/valid/markdown-book/book.mmv3.md)。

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
    "file": "main.mmv3", "kind": "theorem", "name": "t", "ok": false,
    "range": { "from": 0, "to": 90 }, "nameRange": { "from": 8, "to": 9 },
    "statement": {
      "dvars": [], "hyps": [TERM], "concl": TERM,
      "proof": [
        { "range": { "from": 40, "to": 65 }, "name": "0", "cite": "ax-1", "args": [],
          "subst": [{ "variable": TERM, "term": TERM }, { "variable": TERM, "term": TERM }],
          "cited": null, "checks": [], "result": TERM },
        { "range": { "from": 68, "to": 88 }, "name": "qed", "cite": "ax-mp", "args": ["!0"],
          "subst": [{ "variable": TERM, "term": TERM }],
          "cited": { "hyps": [TERM, TERM], "concl": TERM }, "checks": [{ "status": "ok", "term": TERM }], "result": null }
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
- `result` 是 `null` 的行會說明還缺什麼，還沒打分號時也有：
  - `cited` 是引用的 statement 代入 `subst` 後的樣子。還沒有代入內容的變數，在 `text` 中前面加上 `?`，在 `latex` 中是半透明的。找不到引用的 statement 時是 `null`。
  - `checks` 依序是每個 arg 的內容，以及它是否符合對應的 hypothesis：`ok`、`mismatch`（不符合）、`unknown`（沒有這個 arg）、`unproved`（它本身有錯）、`extra`（多出來的）。

- 證明有錯也回 200，請看 `ok`。4xx 代表請求本身有問題；body 上限 1 MiB。
- `range` 是 UTF-16 offset，和 JavaScript 的字串 index 相同。
- 驗證沒有時間與記憶體上限，目前只適合在本機使用，不要對外開放。
