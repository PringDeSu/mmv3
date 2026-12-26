# 在其他程式使用

對外的 API 都列在 [src/index.ts](../src/index.ts)，沒有匯出的都是內部細節。核心不依賴 Node 或 DOM，可以在瀏覽器執行。

安裝方式見 [development.md](development.md#版本和依賴)。

## 檢查

```ts
import { check, checkBook, checkProject, toJson } from "mmv3";

const result = check(source);                                   // 單一檔案，視為 main.mmv3，不能使用其他檔案
const book = checkProject("book.mmv3", (path) => files[path]);  // 多個檔案，由你提供讀檔方式
const same = checkBook("book.settings.json", (path) => files[path]);  // 從設定檔開始，可以使用 macro
const data = toJson(result);                                    // 可以傳給 UI 或存成 JSON
```

- `entry` 可以是普通檔或章節檔。讀不到 `entry` 時會 throw，其他問題都放在 `diagnostics`。
- `checkBook` 的第一個參數是[設定檔](macro.md#設定檔)，讀不到時會 throw。其他問題都放在 `diagnostics`，包括讀不到設定檔裡的 `entry`。用第三個參數 `{ macros }` 加入[自己的 macro](macro.md#寫自己的-macro)。
- `checkProject` 不會尋找設定檔，所有的 `derive` 都是錯誤。
- 定理是否成立只看 `ok`。證明的某一行有 `result`，只代表那一行算得出結果。
- 結果裡的 `Term` 可能非常大，不要直接 `JSON.stringify`，請用 `toJson`。
- 所有位置都是 UTF-16 offset，和 JavaScript 的字串 index 相同。

`CheckResult` 的內容：

| 欄位 | 內容 |
|---|---|
| `ok` | 所有檔案都沒有任何錯誤 |
| `declarations` | 每個宣告，依檢查的順序 |
| `inlines` | Markdown 說明文字裡的 term 和引用 |
| `diagnostics` | 所有錯誤。`code` 是穩定的代號，`message` 只給人看 |
| `notation` | 把 `Term` 轉成 LaTeX |
| `visibleFiles(path)` | 這個檔案看得到哪些檔案，包含它自己。章節檔和沒有檢查到的檔案是 `undefined` |

### 讀檔

核心不碰硬碟。`read` 收到[正規化後的路徑](import.md#路徑)，例如 `lib/base.mmv3`，讀不到時回傳 `undefined`。內容來自別人時，不要讓 `read` 讀硬碟，否則對方可以藉 `import` 讀到其他檔案。

## LaTeX

核心只輸出 LaTeX 字串，不包含 KaTeX。Display 來自使用者寫的檔案，所以 KaTeX 的 `trust` 請維持預設的 `false`。

- `notation.term(term, limit)`：term 的 LaTeX。Term 展開後可能非常長，所以只輸出前 `limit` 個 symbol（預設 200），其餘以 `\cdots` 代替。
- `notation.term(term, limit, subst)`：代入後的樣子。還沒有代入內容的變數是半透明的，顏色寫成 `#RRGGBB66`。用來顯示寫到一半的證明。
- `notation.symbol(sym)`：symbol 本身，參數以 `\cdot` 代替。
- `show(term, limit, subst)`：原始碼的寫法，不是 LaTeX。還沒有代入內容的變數前面加上 `?`。

## 給編輯器和預覽使用

| API | 用途 |
|---|---|
| `parser` | Lezer parser，給 CodeMirror 上色。Node 的名稱見 [mmv3.grammar](../src/syntax/mmv3.grammar) |
| `syntaxTree(path, source)` | 整個檔案的語法樹，包含 Markdown 裡所有要檢查的部分。用來找出某個位置是什麼名稱 |
| `codeBlocks(path, source)` | 要檢查的區塊。`range` 包含前後的 ` ``` `，`content` 是原始碼的位置 |
| `fileLinks(path, source)` | 直接 include 和 import 的檔案，以及它們的位置 |
| `resolvePath`、`normalizePath` | 處理路徑，規則和 `include` 相同 |
| `isBookSettings(path)` | 是不是設定檔，由檔名決定 |
| `bookEntry(path, source)` | 設定檔裡的 `entry`，正規化後的路徑。不知道書從哪裡開始時是 `undefined` |
| `expandDerive(declaration, source)` | 把 `derive` 寫成[一般的定理](macro.md#展開成一般的定理)，用來取代 `declaration.range`。`source` 是檢查時的內容。不能展開時是 `undefined` |

- 引用和清單裡的區塊，`content` 的每一行各一段，不含前面的 `>` 或縮排。
- `inlines` 的 `text` 是排版後的內容。相同的 `text` 結果一定相同，所以排版時不需要位置就能找到對應的結果。
- 排版時請用 `codeBlocks` 和 `inlines` 確認內容真的有檢查，不要只看排版程式的判斷。兩者對少見的寫法可能有不同的解讀。
- 用 `file:` 連結這個 repo 時，要避免打包進兩份 Lezer。在 Vite 設定 `resolve: { dedupe: ["@lezer/common", "@lezer/lr"] }`。

## JSON 格式

`toJson` 的結果，型別見 [src/json.ts](../src/json.ts)：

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
  分別是原始碼的寫法和 LaTeX。太長時會截斷，以 `…` 和 `\cdots` 表示。
- 依 `kind` 會有 `type`（`{ color }`）、`symbol`（`{ type, params, isVar, latex }`）或 `statement`。
- 看不懂或有錯的部分是 `null`。
- `proof` 是每一行引用的 statement、完整的 substitution（包含自動補上的）和得到的結果。
- 用 `derive` 產生的定理，`kind` 也是 `theorem`，另外有 `derived`（`{ macro, sources }`）。它的 `proof` 和手寫的相同，但是那些行在原始碼裡沒有位置，`range` 都是整個 `derive`。沒有通過時 `proof` 是空的，也可能沒有 `statement`。
- `result` 是 `null` 的行會說明還缺什麼，還沒打分號時也有：
  - `cited` 是引用的 statement 代入 `subst` 後的樣子。還沒有代入內容的變數，在 `text` 中前面加上 `?`，在 `latex` 中是半透明的。找不到引用的 statement 時是 `null`。
  - `checks` 依序是每個 arg 的內容，以及它是否符合對應的 hypothesis：`ok`、`mismatch`（不符合）、`unknown`（沒有這個 arg）、`unproved`（它本身有錯）、`extra`（多出來的）。
- `inlines` 不在 JSON 裡。

## Server

```bash
npm start            # http://127.0.0.1:3000，用 PORT=8080 npm start 換 port
curl http://127.0.0.1:3000/verify -d '{ "source": "type wff #0000ff;" }'
```

`POST /verify` 接受單一檔案，或一起送出的多個檔案，回傳上面的 JSON：

```json
{ "source": "..." }
{ "entry": "main.mmv3", "files": { "main.mmv3": "...", "lib/base.mmv3": "..." } }
```

- `entry` 可以是設定檔 `book.settings.json`，只能使用內建的 macro。
- 其他檔案只會從 `files` 裡找，不會讀硬碟。`files` 的 key 必須是正規化後的路徑，不能寫成 `./lib/base.mmv3`。
- 證明有錯也回 200，請看 `ok`。4xx 代表請求本身有問題；body 上限 1 MiB。
- 驗證沒有時間與記憶體上限，只適合在本機使用，不要對外開放。
