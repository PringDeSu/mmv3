# proof by contradiction

```mmv3
theorem contradict() {} = imp imp ph ps imp imp ph not ps not ph: by {
  0: id[ph: not ph];
  1: a1.i[ps: imp ph ps] @0;
  2: con3[..];
  qed: ant-is-imp.d @1 @2;
}

theorem contradict.ii() {
  imp ph ps,
  imp ph not ps,
} = not ph: by {
  0: contradict[..];
  qed: mp.2 !0 !1 @0;
}
```