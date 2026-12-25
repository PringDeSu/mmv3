## 公理的推論形式

已經成立的命題，可以加上任何前提。由 `@ax-1` 得到：

```mmv3
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

前提可以分配到蘊涵的兩邊，之後會用來證明 `@syl`：

```mmv3
theorem a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch): by {
  0: ax-2[..];
  qed: ax-mp !0 @0;
}
```
