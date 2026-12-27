## 公理的推論形式

已經成立的命題，可以加上任何前提。由 `@ax-1` 得到：

```mmv3
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

由 `@ax-2` 也能用同樣的方法，把前提分配到蘊涵的兩邊。證明的寫法完全相同，所以不用再寫一次，用 `inference` 產生：

```mmv3
derive a2i = inference ax-2;
```

之後會用這兩個定理證明 `@syl`。
