# the syllogism theorem

Here is the first "non-trivial" theorem compared with variants:
the famous syllogism theorem.
Try to prove it using `@a1.i`, `@a2.i`, and `@ax-mp`!

- syllogism /ˈsɪl.ə.dʒɪ.zəm/

```mmv3
theorem syl() {
  imp ph ps,
  imp ps ch,
} = imp ph ch: by {
  0: a1.i[ps: ph] !1;
  1: a2.i @0;
  qed: ax-mp !0 @1;
}
```

### 3syl

The theorem using syllogism twice.
This may be helpful in the future.

```mmv3
theorem syl.3() {
  imp ph ps,
  imp ps ch,
  imp ch th,
} = imp ph th: by {
  0: syl !0 !1;
  qed: syl @0 !2;
}
```
