# duplicated antecedents

Duplicated antecedents are redundant.
Mathematically we say that antecedent is *idempotent*.

```mmv3
theorem ant-dup.i() {
  imp ph imp ph ps,
} = imp ph ps: by {
  0: a2.i !0;
  1: id[..];
  qed: ax-mp @1 @0;
}
```
