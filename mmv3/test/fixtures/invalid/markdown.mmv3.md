# 有錯的檔案

```mmv3
type wff #0000ff;
var wff ph() = "\varphi";
axiom ax() {} = nope;
```

> 引用裡的區塊：
>
> ```mmv3
> axiom quoted() {
>   nope,
> } = ph;
> ```

寫到一半的區塊不影響後面的：

```mmv3
theorem half() {} = ph: by {
```

```mmv3
axiom good() {} = ph;
```

說明文字裡的 `$imp ph ps` 和 `@nope` 也會檢查，但 `@good` 沒有問題。
