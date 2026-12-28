# Exercise: more axioms

For mmv3, $=$ is just a symbol with two parameters.
It does not know that equal things can replace each other,
so we have to say that, too.

Try to write the following axioms by yourself, then compare them with the answers:

- `eq.suc`: if $x = y$, then $s(x) = s(y)$.
- `eq.suc.r`: if $s(x) = s(y)$, then $x = y$.
- `eq.add.l`: if $x = y$, then $z + x = z + y$.
- `eq.add.r`: if $x = y$, then $x + z = y + z$.

<details>
<summary>Answers</summary>

```mmv3
axiom eq.suc() {
  eq x y,
} = eq suc x suc y;

axiom eq.suc.r() {
  eq suc x suc y,
} = eq x y;

axiom eq.add.l() {
  eq x y,
} = eq add z x add z y;

axiom eq.add.r() {
  eq x y,
} = eq add x z add y z;
```

</details>

`@eq.suc`, `@eq.add.l` and `@eq.add.r` allow us to replace a part inside a symbol.
`@eq.suc.r` is `@eq.suc` in the *reversed* direction:
different numbers never have the same successor.

These four axioms are part of the book, so you can use them from now on.
