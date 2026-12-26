# 宣告和證明的寫法

一個檔案是一連串的宣告，後面的可以使用前面的。`//` 到行尾是註解。完整的範例見 [prop.mmv3](../test/fixtures/valid/prop.mmv3)。

## 宣告

```text
type wff #0000ff;                                  // 型別，和它的變數的顏色
type setvar #ff0000;

var wff ph() = "\varphi";                          // 變數，不能有參數
var wff ps() = "\psi";
var setvar x() = "x";
wff imp(wff, wff) = "( $0 \rightarrow $1 )";       // symbol：型別 名稱(參數的型別) = 怎麼顯示
wff all(setvar, wff) = "\forall $0 $1";

axiom ax-mp() { ph, imp ph ps } = ps;              // 名稱(distinct variables) { hypotheses } = 結論
axiom ax-1() {} = imp ph (imp ps ph);
axiom ax-5(x ph) {} = imp ph (all x ph);           // x 和 ph 必須不同
```

- 名稱可以用英文字母、數字、`-`、`_` 和 `.`。Type、symbol、statement（axiom 和 theorem）各自不可重複。
- `include`、`import`、`type`、`var`、`axiom`、`theorem`、`derive`、`by` 和 `..` 是保留字，不能當作名稱。
- 等號右邊的字串只影響顯示，見 [display.md](display.md)。
- 列表的最後可以多一個逗號。

**Term** 是 symbol 接著它的參數，例如 `imp ph (imp ps ph)`。括號只是幫助閱讀，`imp ph imp ps ph` 是同一個 term。

**Distinct variables** 寫在名稱後面的括號裡。`(x y ph, x ps)` 有兩組，同一組裡的變數兩兩必須不同。引用這個 statement 時，代入這兩個變數的內容不能有共同的變數，而且兩邊的變數在目前的定理裡也要宣告為不同。沒有出現在敘述裡的變數不用宣告，規則見 [kernel.md](kernel.md#變數)。

## 證明

```text
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

每一行是 `名稱: 引用的 statement [substitution] args;`。

- `!0`、`!1` 是第幾個 hypothesis，`@名稱` 是更前面的行。
- 名稱不可重複，最後一行必須叫 `qed`，它的結果就是定理的結論。

### Substitution

被引用的 statement 裡的每個變數都要有代入的內容，依下面的順序決定：

1. **寫在中括號裡的**，例如 `[ph: imp ph ph, ps: ps]`。
2. **由 args 推得的**：把 args 和被引用的 hypotheses 比對。`ax-mp !0 @0` 通常什麼都不用寫。
3. **`..`**：其餘的變數代入自己，也就是 `ph: ph`。

都沒有的話就是錯誤（`SUBST_MISSING`）。

`..` 只能放在中括號的最後：

| 寫法 | 等同於 |
|---|---|
| `ax-1[..]` | `ax-1[ph: ph, ps: ps]` |
| `ax-1[ph: ch, ..]` | `ax-1[ph: ch, ps: ps]` |
| `ax-mp[..] !0 @0` | `ax-mp !0 @0`，變數都已由 args 推得 |

補上的內容和自己寫的一樣要通過 kernel 檢查，包括 distinct variables。

固定的證明可以不用寫，由 `derive` 產生，見 [macro.md](macro.md)。

## 錯誤代號

和檔案有關的代號見 [import.md](import.md#錯誤代號)，macro 和設定檔的見 [macro.md](macro.md#錯誤代號)，Markdown 的見 [markdown.md](markdown.md#錯誤代號)。

| 代號 | 意思 |
|---|---|
| `SYNTAX_ERROR` | 語法不對，或少了東西 |
| `DUPLICATE_NAME` | 名稱已經宣告過 |
| `UNKNOWN_TYPE`、`UNKNOWN_SYMBOL`、`UNKNOWN_STATEMENT` | 名稱不存在、還沒宣告、宣告有錯，或在看不到的檔案 |
| `VAR_WITH_PARAMS` | 變數有參數 |
| `DISPLAY_INDEX` | 顯示的字串用到不存在的參數，例如 `$2`。宣告仍可使用 |
| `TERM_ARITY` | Symbol 的參數不夠 |
| `TERM_EXTRA` | Term 已經完整，後面還有東西 |
| `TERM_TYPE` | 參數的型別不對 |
| `DVAR_NOT_VAR`、`DVAR_SAME` | Distinct variables 裡有不是變數的 symbol，或同一組裡有重複的變數 |
| `QED_MISSING` | 最後一行不叫 `qed` |
| `DUPLICATE_TAG` | 證明裡有同名的行 |
| `ARG_UNKNOWN` | 沒有這個 hypothesis 或前面的行 |
| `ARG_COUNT` | Arg 的數量和被引用的 hypotheses 不同 |
| `ARG_MISMATCH` | Arg 的內容不符合對應的 hypothesis |
| `SUBST_MISSING`、`SUBST_DUPLICATE`、`SUBST_TYPE` | Substitution 缺少、重複，或型別不對 |
| `DVAR_VIOLATION` | 代入的內容違反被引用的 distinct variables |
| `CONCLUSION_MISMATCH` | 證明的結果不是定理的結論 |
