# Macro 實作計劃

狀態：四個 repo 的 9 個步驟都已經完成，還沒有發布 1.1.0。使用方式見 [macro.md](macro.md)，這份文件只留給開發時參考。

其他 repo 的部分見 [mmv3-view](../../mmv3-view/docs/macro-plan.md)、[mmv3-vscode](../../mmv3-vscode/docs/macro-plan.md)、[mmv3-web](../../mmv3-web/docs/macro-plan.md)。

## 開發順序

四個 repo 用 `file:` 互相連結，所以都在同名的 branch `macro` 上開發。每一步是一個 commit，結束時那個 repo 的檢查要全部通過。

| 步驟 | Repo | 內容 |
|---|---|---|
| 1 | mmv3 | 語法。所有 `derive` 都回報 `MACRO_DISABLED` |
| 2 | mmv3 | Macro 介面、內建規則和 elaborator |
| 3 | mmv3 | 設定檔 |
| 4 | mmv3、mmv3-vscode | CLI、server、範例書和文件，以及 mmv3-vscode 的上色 |
| 5 | mmv3-view | 顯示：`checkFrom`、卡片、說明文字裡的引用、跳到定義 |
| 6 | mmv3-view | 尋找設定檔 |
| 7 | mmv3-vscode | 接上設定檔 |
| 8 | mmv3-web | 設定檔成為專案的檔案，`derive` 的上色和縮排 |
| 9 | mmv3-web | ⚑ 改存在設定檔，更新範例 |

- 上色要和範例書一起完成，因為 mmv3-vscode 的測試會讀 `test/fixtures/valid/` 裡所有的 `.mmv3`。
- 先做 mmv3-vscode 再做 mmv3-web，因為它用真實的檔案系統驗證第 6 步。
- 第 9 步會動到使用者已有的資料，所以放在最後。
- 全部完成後，依同樣的順序[發布](development.md#發布新版本) 1.1.0。

## 目標

由已經成立的定理，機械地產生**一個**新定理，不用重複寫固定的證明：

```text
derive a1i   = inference ax-1;
derive con4d = deduction con4;
```

| Macro | 來源 | 產生的定理 | 證明 |
|---|---|---|---|
| `inference` | `⊢ A → B` | `A ⊢ B` | 引用來源，再用 `ax-mp` |
| `deduction` | `⊢ A → B` | `φ → A' ⊢ φ → B'` | 引用來源，再用 `syl` |

`A'`、`B'` 是把變數往後移一個的結果，見[下面](#deduction)。

Macro 用 TypeScript 寫，沒有新的 macro 語言。

### 不做

- 產生公理、type 或 symbol，或一次產生很多個定理。
- 新增語法，或在證明中間展開成很多行。
- 從 `.mmv3` 檔案或設定檔載入程式。

## 原則

1. **Kernel 不修改。** 產生的定理用 `addTheorem` 加入，和手寫的一樣要通過檢查。Macro 寫錯時只會不通過。
2. **核心不載入程式。** Macro 由呼叫核心的程式傳入，檔案只能用名稱選用。所以檢查別人的書不會執行別人的程式。
3. **內建和第三方的 macro 使用同一個介面。**

## 設定檔

檔名固定是 `book.settings.json`，放在書的資料夾：

```json
{
  "entry": "./book.mmv3.md",
  "macros": {
    "inference": { "imp": "imp", "mp": "ax-mp" },
    "deduction": { "imp": "imp", "syl": "syl", "variables": ["ph", "ps", "ch", "th", "ta"] }
  }
}
```

- `entry` 必填，是章節檔或普通檔，相對於設定檔。路徑的規則和 `include` 相同，要以 `./` 或 `../` 開頭。
- `macros` 可以省略。有列出的 macro 才能使用，值是那個 macro 的設定。
- 一次檢查只用一份設定，適用於讀到的所有檔案。`include` 別人的書時用自己的設定，不讀對方的。
- 沒有設定檔時，其他功能和現在相同，但所有 `derive` 都是 `MACRO_DISABLED`。
- 設定裡的名稱（`imp`、`ph`）只檢查是不是字串。寫錯時，錯誤會出現在使用它的 `derive`。

## 語法

```text
derive 名稱 = macro 來源...;
```

```text
DeriveDef {
  DeriveKeyword
  Name { identifier }
  "="
  Macro { identifier }
  Cite { identifier }*
  ";"
}
```

- 已試過加入目前的 grammar，沒有衝突。
- 來源沿用 `Cite` 這個 node，跳到定義不用另外處理。
- 來源的數量由 macro 檢查，內建的兩個都是一個。
- `derive` 成為保留字，不能再當作名稱。
- 可見範圍的規則和引用定理相同。Macro 用到的 `imp`、`syl` 等名稱也要在目前的檔案看得到。

## Macro 介面

```ts
export interface Macro<S = unknown> {
  readonly name: string;
  /** 檢查並轉換設定。只檢查 JSON 的形狀，不檢查名稱是否存在。 */
  readSettings(json: unknown): { ok: true; value: S } | { ok: false; message: string };
  derive(sources: readonly SourceTheorem[], settings: S, context: MacroContext): DerivedTheorem;
}

export interface SourceTheorem {
  readonly name: string;
  readonly hyps: readonly Term[];
  readonly concl: Term;
  readonly vars: readonly Sym[];
}

/** 由核心提供。Term 只能由核心建立，所以 macro 不需要 import 核心的程式。 */
export interface MacroContext {
  app(symbol: string, ...args: Term[]): Term;                     // 找不到 symbol 或型別不符時，中止並回報
  substitute(term: Term, subst: ReadonlyMap<string, Term>): Term; // 沒有列出的變數維持原樣
  fail(message: string): never;                                   // 來源的形狀不對時使用
}

export interface DerivedTheorem {
  readonly hyps: readonly Term[];
  readonly concl: Term;
  readonly proof: readonly DerivedLine[];
}

export interface DerivedLine {
  readonly name: string;                          // 最後一行是 "qed"
  readonly cite: string;
  readonly subst?: ReadonlyMap<string, Term>;     // 沒有寫的由 args 推得，再沒有就代入自己，等同 ".."
  readonly args: readonly string[];               // "!0"、"@1"
}
```

對 macro 的要求：

- 同樣的輸入要得到同樣的結果，不能依賴時間、亂數、網路或之前的呼叫。
- 沒有前綴的名稱保留給內建的 macro，第三方用 `作者.名稱`。
- 任何例外都由核心接住，變成那個 `derive` 的錯誤。無窮迴圈擋不住。

### Distinct variables

由核心計算，macro 不用處理：看證明的每一行，把被引用的定理的 dvars 代入 substitution，得到的變數對就是新定理的 dvars。兩邊是同一個變數時不加入，讓 kernel 回報 `DVAR_VIOLATION`。

原型中，由 `ax-5`（`x`、`ph` 必須不同）產生的 deduction 會自動得到「`x`、`ps` 必須不同」，並通過 kernel。

## 內建的 macro

兩個都要求剛好一個來源、沒有 hypothesis，而且最外層是設定裡的 `imp`。否則 `fail`，訊息要說出是哪個定理、哪裡不符合。

### inference

變數不變：

```text
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

### deduction

來源的變數依 `variables` 往後移一個，空出來的第一個變數當作新的前提：

```text
con4  : imp (imp (neg ph) (neg ps)) (imp ps ph)

theorem con4d() { imp ph (imp (neg ps) (neg ch)) } = imp ph (imp ch ps): by {
  0: con4[ph: ps, ps: ch];
  qed: syl !0 @0;
}
```

- 結果和 set.mm 的 [con4d](https://us.metamath.org/mpeuni/con4d.html) 相同。
- 沒有列在 `variables` 的變數（例如 setvar）維持原樣。列出的都會移動，所以新的前提不會和來源撞名。
- 來源用到最後一個變數時 `fail`，提示在 `variables` 後面多加一個。
- 改變 `variables` 既有的順序，會改變所有產生的定理。在後面增加則沒有影響。
- `syl` 本身需要 `a1i` 和 `a2i`。可以先用 `inference` 產生它們，再手寫 `syl`，之後才能使用 `deduction`。

## 核心的 API

```ts
checkBook(settingsPath, read, { macros }?): CheckResult   // 讀設定，再從 entry 檢查
checkProject(entry, read)                                 // 不變，沒有啟用任何 macro
isBookSettings(path): boolean                             // 檔名是不是 book.settings.json
bookEntry(settingsPath, source): string | undefined       // 正規化後的 entry，給 mmv3-view 找書用
builtinMacros: readonly Macro[]                           // macros 省略時的預設值
```

- `checkBook` 讀不到設定檔時 throw，和 `checkProject` 讀不到 entry 相同。其餘問題放在 `diagnostics`。
- 設定檔的內容經過同一個 `read`，所以編輯器還沒存檔的設定也有效。
- `Declaration` 增加 `derived?: { macro: string; sources: string[] }`，`toJson` 也要輸出。`kind` 仍然是 `theorem`。
- 產生的定理，`statement.proof` 和手寫的相同，`range` 都是整個 `derive`。沒通過時是空的：錯誤也標在整個 `derive`，下游會把同一個錯誤顯示在每一行。

## 錯誤代號

| 代號 | 意思 | 標示的位置 |
|---|---|---|
| `SETTINGS_INVALID` | 設定檔不是合法的 JSON、形狀不對，或有不認得的欄位 | 設定檔開頭 |
| `PATH_INVALID`、`FILE_NOT_FOUND` | `entry` 不合法或讀不到 | 設定檔開頭 |
| `MACRO_UNKNOWN` | 設定裡的 macro 不存在 | 設定檔開頭 |
| `MACRO_SETTINGS` | Macro 不接受它的設定 | 設定檔開頭 |
| `MACRO_DISABLED` | 沒有啟用這個 macro，或它的設定有錯。訊息要分清楚是哪一種 | `derive` 的 macro 名稱 |
| `MACRO_FAILED` | Macro 呼叫 `fail` 或丟出例外 | `derive` 的來源，沒有來源時是 macro 名稱 |
| `UNKNOWN_STATEMENT` | 找不到來源 | 那個來源 |

- 產生的內容有錯（例如還沒有 `syl`）時沿用現有的代號，標在整個 `derive`，訊息開頭加上 macro 的名稱。
- 設定檔的錯誤標在開頭，因為 `JSON.parse` 不提供可靠的位置。
- 不知道書從哪裡開始時（JSON 或 `entry` 有錯），只回報設定檔的錯誤。其他地方有錯時，例如個別 macro 的設定或不認得的欄位，仍然檢查整本書。

## 實作步驟

每一步都要通過 `npm run check`，編號和[開發順序](#開發順序)相同。

### 1. 語法

- `src/syntax/mmv3.grammar`、`parser.gen.ts`：加入 `DeriveDef`。
- `src/syntax/parse.ts`：新增 `DeriveDecl`（`name`、`macro`、`sources`）。
- `src/elaborate.ts`：還不能使用 macro，所有 `derive` 都回報 `MACRO_DISABLED`。這也是沒有設定檔時最後的行為。
- `derive` 的名稱屬於 `statement`，和 axiom、theorem 不能重複。`#origin`、`#broken` 和 `check.ts` 的 `indexNames` 以 `kind` 當作 key，都要對應到 `statement`，否則「宣告在後面」的訊息會不正確。
- `derive` 失敗時可能沒有 `statement`。`readInlines` 目前會略過這種宣告，要改成仍然找得到，才符合「引用還沒通過的定理不算錯」的規則。之後 mmv3-view 的 `inline.ts` 要跟著改，否則會丟出例外。
- 測試：正確的寫法、缺少分號時不影響下一個宣告、Markdown 區塊裡的 `derive`、引用失敗的 `derive`。

### 2. Macro 介面、內建規則和 elaborator

先讓 `inference` 完整通過，再加入 `deduction`。

- `src/macro.ts`：上面的型別。
- `src/macros/hilbert.ts`：`inference` 和 `deduction`。只使用傳入的 `context`，不 import 核心的其他程式，當作第三方 macro 的範本。
- 不能依賴 Node 或 DOM，由 `tsconfig.core.json` 檢查。
- `src/elaborate.ts`：處理 `DeriveDecl`。找到來源、呼叫 macro、補上 substitution、計算 dvars，最後呼叫 `addTheorem`。補 substitution 的部分盡量和 `#readStep` 共用。
- 測試：
  - `a1i`、`a2i`、`con4i`、`con4d`、`a1d`、`a2d` 的敘述完全正確。
  - dvars 自動帶入，漏掉時 kernel 會拒絕。
  - 來源有 hypothesis、最外層不是 `imp`、變數用完、`syl` 還沒宣告、名稱重複。
  - 來源或 `syl` 在看不到的檔案裡。
  - Macro 丟出例外，或回傳錯的證明時，只有那個 `derive` 不通過。

### 3. 設定檔

- `src/settings.ts`：解析設定、`isBookSettings`、`bookEntry`。
- `src/check.ts`：`checkBook`，和 `checkProject` 共用同一個實作。
- `src/index.ts` 匯出新的 API，`src/json.ts` 輸出 `derived`。
- 測試：每一種錯誤代號、沒有 `macros`、從子資料夾解析 `entry`、`include` 的書有自己的設定時不使用它。

### 4. CLI、server、範例書和文件

- `src/cli.ts`、`src/server.ts`：路徑是 `book.settings.json` 時改用 `checkBook`。Server 仍然只從 `files` 讀，而且只能使用內建的 macro。
- 新增範例書 `test/fixtures/valid/macro-book/`，之後 mmv3-web 的範例複製自它。不修改 `markdown-book/`，因為 mmv3-vscode 的測試使用它的行號。至少一個使用 `derive` 的檔案是 `.mmv3`，上色的測試才會包含它。
- mmv3-vscode 的 `derive` 上色在這一步一起完成，見[它的計劃](../../mmv3-vscode/docs/macro-plan.md#4-上色syntaxesmmv3tmlanguagejson)。
- 新增 `docs/macro.md`：使用方式、設定檔、錯誤代號、怎麼寫自己的 macro。README 加上連結，並說明介面還在實驗階段，可能改變。
- 更新 `proof.md` 的保留字、`api.md`（`checkBook`、`derived`、server）和 `development.md`。
- 執行 `npm run check`，其他 repo 使用的 `dist/` 才會更新。

## 第三方 macro

第一版只有內建的 macro。等有第二種真實的 macro 驗證過介面之後，再開放：

| 環境 | 方式 |
|---|---|
| VS Code | 別的 extension 呼叫 `registerMacro(macro)` |
| CLI | `--macro ./my-macro.js`，由執行的人明確指定 |
| Web | Build 時加入清單。執行時載入別人的程式需要隔離，見 [mmv3-web 的計劃](../../mmv3-web/docs/macro-plan.md#第三方-macro) |

Kernel 只保證錯的定理不會通過，不管 macro 的程式做了什麼其他事。安裝它的人要自己信任它。

## 之後再說

- `mmv3 expand`：把 `derive` 轉成一般的 `theorem`，讓使用第三方 macro 的書在任何地方都能檢查。
- 在預覽裡展開產生的證明。
- 設定檔錯誤的精確位置。
- 介面穩定之後加上版本。
