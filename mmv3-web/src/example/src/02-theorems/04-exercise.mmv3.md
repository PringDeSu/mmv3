# Exercise: taking one away

Now it's your turn to prove a longer theorem:
if $x + s(0) = s(y)$, then $x = y$.
In other words, if $x + 1 = y + 1$, then $x = y$.

## Think backwards

When you don't know how to begin, look at the conclusion.
We want `$eq x y`. Which statement can give us that?
`@eq.suc.r` can, if we have `$eq suc x suc y`.
And the hypothesis is `$eq add x suc 0 suc y`.
So what we are looking for is

$$x + s(0) = s(x)$$

This is just a calculation using `@add.suc` and `@add.0`.

## Shorthand for substitution

mmv3 wants to know every variable of a statement, even if it does not change,
as in `add.suc[x: x, y: 0]`.
We can write `..` at the end of the brackets,
which means "the other variables stay the same":

| We write | The same as |
|---|---|
| `add.suc[y: 0, ..]` | `add.suc[x: x, y: 0]` |
| `add.0[..]` | `add.0[x: x]` |

## The theorem

<details>
<summary>Hint 1: how to begin</summary>

Write down the two calculation rules first:

```text
0: add.suc[y: 0, ..];
1: add.0[..];
```

Line `0` says `$eq add x suc 0 suc add x 0`, and line `1` says `$eq add x 0 x`.

</details>

<details>
<summary>Hint 2: how to use line 1 inside the successor</summary>

`@eq.suc` turns `$eq add x 0 x` into `$eq suc add x 0 suc x`.
Then connect it with line `0` using `@eq.trans`.

</details>

<details>
<summary>Hint 3: how to use the hypothesis</summary>

Now we have both `$eq add x suc 0 suc x` and `$eq add x suc 0 suc y`.
The left hand sides are the same.
This is exactly the situation of `@eq.trans1`!

</details>

```mmv3
theorem x-eq-y() {
  eq add x suc 0 suc y,
} = eq x y: by {
  0: add.suc[x: x, y: 0];
  1: add.0[x: x];
  2: eq.suc @1;
  3: eq.trans @0 @2;
  4: eq.trans1 @3 !0;
  qed: eq.suc.r @4;
}
```

How many lines did you use? The proof in the book has 6 lines.
