# reversed version of `@ax-2`

In fact, `@ax-2` is bidirectional.
The proof is also interesting.

```mmv3
theorem a2-rev.i() {
  imp imp ph ps imp ph ch,
} = imp ph imp ps ch: by {
  0: imp-l.i[ch: ps] !0;
  1: ax-1[ph: ps, ps: ph];
  2: ax-mp @1 @0;
  qed: com12 @2;
}
```
