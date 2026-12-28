# double negation

Double negation: a "classical" result.

Since it is very useful, we write down its *i-variant*
and *d-variant* as the helper theorem.

```mmv3
theorem notnot2() {} = imp not not ph ph: by {
  0: explo2[ph: not ph, ps: ph];
  1: oneside2[ph: ph];
  qed: syl @0 @1;
}

theorem notnot2.i() {
  not not ph,
} = ph: by {
  0: notnot2[..];
  qed: ax-mp !0 @0;
}

theorem notnot2.id() {
  imp ph not not ps,
} = imp ph ps: by {
  0: notnot2[ph: ps];
  qed: syl !0 @0;
}

```