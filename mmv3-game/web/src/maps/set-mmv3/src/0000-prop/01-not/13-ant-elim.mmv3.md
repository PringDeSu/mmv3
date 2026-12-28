# if the antecedent always holds

```mmv3
theorem ant-elim() {} = imp imp ph ps imp imp not ph ps ps: by {
  0: notnot2[ph: ph];
  1: imp-r.i[ch: ps] @0;
  2: id[ph: ps];
  3: a1.i[ps: imp ph ps] @2;
  qed: ant-is-imp.d @1 @3;
}

theorem ant-elim.ii() {
  imp ph ps,
  imp not ph ps,
} = ps: by {
  0: ant-elim[..];
  qed: mp.2 !0 !1 @0;
}
```
