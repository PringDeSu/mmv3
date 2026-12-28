# Substitution

> This is the page of the first theorem.
> If you are new here, start from [the welcome page](../../entry.mmv3.md),
> and read the first two chapters before coming back.
> The syntax of a theorem is explained on [the previous page](./00-syntax.mmv3.md).

The axiom `@eq.self` says that `$eq x x`.
How about `$eq y y`?
For mmv3 it is a different sentence, as it is written with a different symbol.
But $x$ is a variable, so we can substitute it.

The substitution is written in square brackets after the name of the statement.
`eq.self[x: y]` is what we get from `@eq.self`
when every $x$ is replaced with $y$.
We can replace $x$ with any sentence of the same type:

| We write | We get |
|---|---|
| `eq.self[x: y]` | `$eq y y` |
| `eq.self[x: 0]` | `$eq 0 0` |
| `eq.self[x: suc y]` | `$eq suc y suc y` |
| `eq.self[x: add x y]` | `$eq add x y add x y` |

But `eq.self[x: eq x y]` is an error:
$x$ is a `num`, while `$eq x y` is a `wff`.

If there are many variables, separate them with commas,
like `add.suc[x: y, y: 0]`, which gives `$eq add y suc 0 suc add y 0`.
All the variables are replaced at the same time.

## The first theorem

The proof needs only one line, so it is the `qed` line. Try writing

```text
qed: eq.self[x: y];
```

in the proof block.

```mmv3
theorem eq.self1() {} = eq y y: by {
  qed: eq.self[x: y];
}
```

Congratulations! That is your first theorem.

Before you leave, try removing `[x: y]` to see what happens.
mmv3 cannot guess what $x$ should be, so it complains
that the substitution for `x` is missing.
