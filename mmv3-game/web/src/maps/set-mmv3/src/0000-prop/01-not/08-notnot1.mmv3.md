# double negation: the other side

```mmv3
theorem notnot1() {} = imp ph not not ph: by {
  0: explo1[ph: ph, ps: not not ph];
  1: oneside1[ph: not ph];
  qed: syl @0 @1;
}

theorem notnot1.i() {
  ph,
} = not not ph: by {
  0: notnot1[..];
  qed: ax-mp !0 @0;
}

theorem notnot1.id() {
  imp ph ps,
} = imp ph not not ps: by {
  0: notnot1[ph: ps];
  qed: syl !0 @0;
}
```
