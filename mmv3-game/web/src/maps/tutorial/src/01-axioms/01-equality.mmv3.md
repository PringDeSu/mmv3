# Equality

What do we expect from the symbol $=$? At least the following:

- everything is equal to itself;
- if $x = y$, then $y = x$;
- if $x = y$ and $y = z$, then $x = z$.

They are called *reflexivity*, *symmetry* and *transitivity*.
In mmv3, we write

```mmv3
axiom eq.self() {} = eq x x;

axiom eq.sym() {
  eq x y,
} = eq y x;

axiom eq.trans() {
  eq x y,
  eq y z,
} = eq x z;
```

`@eq.self` has no hypotheses, so `$eq x x` holds without any condition.
`@eq.sym` has one hypothesis, and `@eq.trans` has two.

The variables stand for any number, so `@eq.self` is not only about `$x`:
it also covers `$eq 0 0`, `$eq add x y add x y` and so on.

## Choose your axioms carefully

mmv3 never judges an axiom.
It would happily accept this one, without knowing that it is nonsense:

```text
axiom oops() {} = eq 0 suc 0;
```

mmv3 only guarantees that the theorems follow from the axioms.
Whether the axioms are reasonable is up to us.
