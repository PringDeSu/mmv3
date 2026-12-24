# 證明的寫法

```text
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

每一行是 `名稱: 引用的 statement [substitution] args;`。

- `!0`、`!1` 是第幾個 hypothesis，`@名稱` 是更前面的行。
- 名稱不可重複，最後一行必須叫 `qed`，它的結果就是定理的結論。

## Substitution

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

補上的內容和自己寫的一樣要通過 kernel 檢查，包括 distinct variables。`..` 是保留字，不能當作名稱。
