## 同一律

只用 `ax-1` 和 `ax-2` 就能證明 $\varphi \rightarrow \varphi$。

```mmv3
theorem id() {} = imp ph ph: by {
  0: ax-2[ph: ph, ps: imp ph ph, ch: ph];
  1: ax-1[ph: ph, ps: imp ph ph];
  2: ax-mp @1 @0;
  3: ax-1[ph: ph, ps: ph];
  qed: ax-mp @3 @2;
}
```
