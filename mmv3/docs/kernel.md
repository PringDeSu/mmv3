# Kernel 規格

Kernel 只回答一個問題：在 Env 裡的公理與已證定理之下，這份 proof 是否推出這個 statement？
公理本身是否合理（consistency）由使用者負責。

Kernel 不解析文字、不做 I/O、不推導省略的 substitution，也不產生訊息或 LaTeX。

## 物件

- **Type**：只有名稱。
- **Sym**：名稱、型別、參數型別、`isVar`。變數不能有參數。
- **Term**：`sym` 加上 `children`，數量與型別都必須符合 `sym.params`。sentence 就是 Term；任何型別的 Term 都可以當 hypothesis 或結論。
- **Statement**：`hyps`、`concl`、`dvars`（變數對）。
- **Thm**：已進入 Env 的 Statement。公理與定理只差在 `isAxiom`。
- **Env**：只能新增。Type、Sym、Thm 各自的名稱不可重複；新增失敗時 Env 不變。

Term 只能由 `Env.mkTerm` 建立，相同的 Term 是同一個物件，所以相等就是 `===`。
`Env.substitute` 讓外層計算 proof 的中間結果，不會新增任何 Thm，`addTheorem` 也不會採用它的結果。

## 變數

對 statement S：

- `vars(S)`：出現在 `hyps` 或 `concl` 的變數。
- **dummy**：出現在 proof，但不在 `vars(S)` 的變數。
- `distinct(a, b)`：`a ≠ b`，而且 `(a, b)` 在 S 的 `dvars` 中，或 `a`、`b` 至少一個是 dummy。

`dvars` 中含有 `vars(S)` 以外變數的 pair 沒有作用，存入 Env 時會去掉。

## 推論規則

證明 S 的每一步是 `(cite, σ, args)`，令 T 為 `cite` 指到的 statement：

1. T 已在 Env 中（因此不能引用自己、後面的、或沒通過的定理）。
2. σ 涵蓋 `vars(T)`，且 `σ(v)` 的型別等於 `v` 的型別。多餘的項目會被忽略。
3. `args` 與 `T.hyps` 數量相同，每個 arg 指向 S 的 hypothesis 或更前面的步驟，且 `σ(T.hyps[i])` 等於 `args[i]` 指到的 Term。
4. 對 T 的每個 `(a, b) ∈ dvars`，`σ(a)` 的任一變數與 `σ(b)` 的任一變數都 `distinct`（依 S 判斷）。
5. 這一步得到 `σ(T.concl)`。

`args` 的編號：`0 .. hyps.length-1` 是 hypothesis，之後依序是各步驟的結果。

S 被接受的條件：至少有一步、每一步都合法、最後一步的結果等於 `S.concl`。

## 留給外層的事

- `!0`、`@tag` 轉成編號；確保 `qed` 只有一個而且在最後一行。
- 由 args 反推省略的 substitution（例如 `ax-mp !0 @0`）。
- 把 dvar 群組 `x y z` 展開成變數對。
- 顏色、display token、source range、錯誤訊息。
