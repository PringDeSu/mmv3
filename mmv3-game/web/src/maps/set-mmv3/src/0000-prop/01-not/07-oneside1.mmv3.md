# the other one-side theorem

The road to theorem `@con1` is similar.
We start from the one-side theorem again.

Luckily, the proof of the other one-side theorem is much simpler. Auxiliary *id-variant* are not necessary now. 

```mmv3
theorem oneside1() {} = imp imp ph not ph not ph: by {
  0: notnot2[..];
  1: imp-r.i[ch: not ph] @0;
  2: oneside2[ph: not ph];
  qed: syl @1 @2;
}
```