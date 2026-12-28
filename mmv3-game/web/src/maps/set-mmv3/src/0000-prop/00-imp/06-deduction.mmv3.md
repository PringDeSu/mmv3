Now it's the time to introduce
the deductive variant (*d-variant*).
By intuition all the theorem works
even with a global premise,
but in Hilbert system we need extra words to complete the proof.

### *d-variant* of axioms

```mmv3
theorem mp.d() {
  imp ph ps,
  imp ph imp ps ch,
} = imp ph ch: by {
  0: a2.i !1;
  qed: ax-mp !0 @0;
}
theorem a1.id() {
  imp ph ps,
} = imp ph imp ch ps: by {
  0: ax-1[ph: ps, ps: ch];
  qed: syl !0 @0;
}

theorem a2.id() {
  imp ph imp ps imp ch th,
} = imp ph imp imp ps ch imp ps th: by {
  0: ax-2[ph: ps, ps: ch, ch: th];
  qed: syl !0 @0;
}
```
### *d-variant* of `@syl`

<details>
<summary>Hint:</summary>

Recall what you've done in `@syl`.

</details>

```mmv3
theorem syl.d() {
  imp ph imp ps ch,
  imp ph imp ch th,
} = imp ph imp ps th: by {
  0: a1.id[ch: ps] !1;
  1: a2.id @0;
  qed: mp.d !0 @1;
}
```

### *d-variant* of `@id`

```mmv3
theorem id.d() {} = imp ph imp ps ps: by {
  0: id[ph: ps];
  qed: a1.i[ps: ph] @0;
}
```

How many lines you used for this proof? Do you use more than 2 lines?
