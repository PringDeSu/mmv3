# 用 macro 產生定理

很多定理的證明是固定的，例如把公理改成推論的形式。用 `derive` 可以由已經成立的定理產生**一個**新定理，不用重複寫證明：

```text
derive a2i   = inference ax-2;
derive con4d = deduction con4;
```

等號後面是 macro 的名稱，接著是來源。產生的定理和手寫的一樣要通過 [kernel](kernel.md)，也可以用同樣的方式引用。完整的範例見 [macro-book](../test/fixtures/valid/macro-book/book.mmv3.md)。

- 來源的規則和證明裡的引用相同：要在前面宣告、已經通過，而且在看得到的檔案。Macro 用到的名稱（例如 `ax-mp`）也是。
- Distinct variables 會自動算出來。
- 名稱和 axiom、theorem 不能重複。`derive` 是保留字，不能當作名稱。

Macro 要在設定檔列出才能使用，所以檢查時要從設定檔開始。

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

```bash
node src/cli.ts book.settings.json
```

- `entry` 是檢查的起點，可以是章節檔或普通檔，相對於設定檔。[路徑的規則](import.md#路徑)和 `include` 相同。
- `macros` 可以省略。每一項是一個可以使用的 macro 和它的設定。
- 一次檢查只用一份設定，適用於讀到的所有檔案。`include` 別人的書時用自己的設定，不讀對方的。
- 直接檢查 `.mmv3` 或 `.mmv3.md` 時不會尋找設定檔，所有的 `derive` 都不能使用。
- 設定裡的名稱寫錯時，例如沒有 `ax-mp` 這個公理，錯誤會出現在用到它的 `derive`。

## 內建的 macro

兩個都需要剛好一個來源，它的結論最外層是蘊涵。`imp` 是蘊涵的 symbol。

### inference

把結論的前項移到 hypotheses 的最後：`⊢ A → B` 變成 `A ⊢ B`，變數不變。`mp` 是 modus ponens，兩個 hypotheses 依序是 `A` 和 `A → B`。

```text
axiom ax-1() {} = imp ph (imp ps ph);
derive a1i = inference ax-1;

// 等同於
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

來源可以有 hypotheses，會照原本的順序保留，例如 `H ⊢ A → B` 變成 `H, A ⊢ B`。所以由 `inference` 產生的定理，結論仍然是蘊涵時可以再用一次：

```text
derive a2i = inference ax-2;
derive a2ii = inference a2i;

// 等同於
theorem a2ii() { imp ph (imp ps ch), imp ph ps } = imp ph ch: by {
  0: a2i !0;
  qed: ax-mp !1 @0;
}
```

一次只移動最外層的一個前項。

### deduction

`⊢ A → B` 變成 `φ → A' ⊢ φ → B'`，也就是兩邊都加上同樣的前提。來源不能有 hypothesis。`syl` 是三段論，兩個 hypotheses 依序是 `A → B` 和 `B → C`。

`A'` 和 `B'` 是把來源的變數依 `variables` 往後移一個，空出來的第一個就是 `φ`：

```text
axiom con4() {} = imp (imp (neg ph) (neg ps)) (imp ps ph);
derive con4d = deduction con4;

// 等同於
theorem con4d() { imp ph (imp (neg ps) (neg ch)) } = imp ph (imp ch ps): by {
  0: con4[ph: ps, ps: ch];
  qed: syl !0 @0;
}
```

- 沒有列在 `variables` 的變數（例如 setvar）維持原樣。
- 來源用到最後一個變數時沒有辦法往後移，要在 `variables` 後面多加一個。
- 改變既有的順序，會改變所有產生的定理。在後面增加則沒有影響。
- `syl` 本身需要 `a1i` 和 `a2i`。可以先用 `inference` 產生它們，再手寫 `syl`，之後才能使用 `deduction`。

## 展開成一般的定理

展開是把原始碼裡的 `derive` 換成上面「等同於」的寫法，結果相同，但不再需要 macro。用在想手動修改證明，或把書交給沒有那個 macro 的地方，例如只有內建 macro 的網頁版。

在 VS Code 使用[展開的指令](../../mmv3-vscode/README.md#展開-derive)，其他程式使用 [`expandDerive`](api.md#給編輯器和預覽使用)。

- 通過的 `derive` 才能展開。產生的 term 超過 1000 個 symbol 時也不行，因為 term 寫出來可能非常長。
- 整本書都展開後，可以刪掉設定檔的 `macros`。留著不存在的 macro 仍然是錯誤（`MACRO_UNKNOWN`）。

## 錯誤代號

| 代號 | 意思 | 標示的位置 |
|---|---|---|
| `SETTINGS_INVALID` | 設定檔不是合法的 JSON、形狀不對，或有不認得的欄位 | 設定檔開頭 |
| `PATH_INVALID`、`FILE_NOT_FOUND` | `entry` 不合法或讀不到 | 設定檔開頭 |
| `MACRO_UNKNOWN` | 設定檔列出的 macro 不存在 | 設定檔開頭 |
| `MACRO_SETTINGS` | Macro 不接受它的設定 | 設定檔開頭 |
| `MACRO_DISABLED` | 設定檔沒有列出這個 macro、沒有使用設定檔，或它的設定有錯 | `derive` 的 macro 名稱 |
| `MACRO_FAILED` | 來源不符合 macro 的需要，或 macro 本身有錯 | `derive` 的來源，沒有來源時是 macro 名稱 |
| `UNKNOWN_STATEMENT` | 找不到來源 | 那個來源 |

- 產生的內容有錯時，使用[一般的代號](proof.md#錯誤代號)，標在整個 `derive`，訊息的開頭是 macro 的名稱。例如還沒有 `syl` 時是 `UNKNOWN_STATEMENT`。
- 不知道書從哪裡開始時，只回報設定檔的錯誤。其他地方有錯時，仍然檢查整本書。

## 寫自己的 macro

> 介面還在實驗階段，可能改變。目前只有直接呼叫 `checkBook` 的程式可以加入 macro，CLI、server、VS Code 和網頁版只有內建的。

Macro 是一個實作 [`Macro`](../src/macro.ts) 的 object，範本是 [hilbert.ts](../src/macros/hilbert.ts)：

```ts
import { builtinMacros, checkBook, type Macro } from "mmv3";

/** ⊢ A 變成 B ⊢ A，沒有用到 B。 */
const weaken: Macro<{ premise: string }> = {
  name: "me.weaken",
  readSettings: (json) => {
    const premise = (json as { premise?: unknown } | null)?.premise;
    return typeof premise === "string" ? { ok: true, value: { premise } } : { ok: false, message: '"premise" must be a name' };
  },
  derive: ([source], { premise }, { app, fail }) => {
    if (source === undefined || source.hyps.length !== 0) return fail("expected a source without hypotheses");
    return { hyps: [app(premise)], concl: source.concl, proof: [{ name: "qed", cite: source.name, args: [] }] };
  },
};

checkBook("book.settings.json", read, { macros: [...builtinMacros, weaken] });
```

- Term 只能用 `context` 建立，或取自來源。不能自己組成 object。
- `proof` 的寫法和手寫的證明相同。`subst` 沒有列出的變數由 args 推得，再沒有就代入自己，等同 `..`。
- 每一行的名稱要能寫在原始碼裡，例如不能有空白，也不能是保留字，否則沒辦法展開。
- 來源不符合需要時用 `fail`，說出是哪個定理、哪裡不符合。
- 同樣的輸入要得到同樣的結果，不能依賴時間、亂數、網路或之前的呼叫。
- 名稱要寫成 `作者.名稱`，沒有前綴的保留給內建的。
- 丟出的例外只會讓那個 `derive` 不通過，但是無窮迴圈擋不住。

Kernel 只保證錯的定理不會通過，不管 macro 的程式做了什麼其他事，所以只能加入信任的 macro。書的檔案只能用名稱選用 macro，不能包含程式，因此檢查別人的書是安全的。
