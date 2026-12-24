# Display 與 LaTeX

Type 的顏色和 symbol 的 display 只影響顯示，不影響驗證。Kernel 不知道它們的存在。

```text
type wff #0000ff;
var wff ph() = "\varphi";
wff imp(wff, wff) = "( $0 \rightarrow $1 )";
wff neg(wff) = "\neg $0";
```

`imp ph (neg ph)` 會變成：

```text
( \textcolor{#0000ff}{\varphi} \rightarrow \neg \textcolor{#0000ff}{\varphi} )
```

## 規則

- Display 是 math mode 的 LaTeX。`$0`、`$1` 是第幾個參數，從 0 開始，可以放在任何地方，例如 `"{$0}^{$1}"`。
- 可以重複使用或省略參數。
- `\$` 是一般的錢字號。其他的 `$`，或超出範圍的編號，會回報 `DISPLAY_INDEX`；該處顯示成 `?`，symbol 仍可使用。
- 不會自動加括號或大括號。`"x ^ $0"` 只會把參數的第一個字元放到上標，要寫成 `"x ^ {$0}"`。
- 只有變數會依 type 上色。
- Display 不能含有 `"`。
- 不檢查 LaTeX 本身是否正確，寫錯時由排版的程式報錯。

## 輸出

- `CheckResult.notation.term(term, limit)` 把 `Term` 轉成 LaTeX 字串，`notation.symbol(sym)` 以 `\cdot` 代替參數。
- `notation.term(term, limit, subst)` 顯示代入後的樣子。還沒有代入內容的變數是半透明的，顏色寫成 `#RRGGBB66`。用來顯示寫到一半的證明。
- Term 展開後可能非常長，所以只輸出前 `limit` 個 symbol（預設 200），其餘以 `\cdots` 代替。
- 核心只輸出字串，不包含 KaTeX。Display 來自使用者寫的檔案，排版別人的檔案時，KaTeX 的 `trust` 請維持預設的 `false`。
