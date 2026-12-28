# inference variant

The inference variant (*i-variant* for short)
is easy to derive with the normal theorem:
simply use the Modus Ponens Axiom
with the statement itself completes the proof.

Somehow you may feel that it is the Modus Ponens Axiom
that gives the semantic meaning of the symbol `imp`.

### the inference variant of `@ax-1`

In order to prove the theorem,
you can use axioms and theorems you proved before.
```mmv3
theorem a1.i() {
  ph,
} = imp ps ph: by {
  0: ax-1[ph: ph, ps: ps];
  qed: ax-mp !0 @0;
}
```

### the inference variant of `@ax-2`

```mmv3
theorem a2.i() {
  imp ph imp ps ch,
} = imp imp ph ps imp ph ch: by {
  0: ax-2[ph: ph, ps: ps, ch: ch];
  qed: ax-mp !0 @0;
}
```
