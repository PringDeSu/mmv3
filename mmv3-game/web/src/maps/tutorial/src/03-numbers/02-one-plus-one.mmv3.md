# One plus one

Let's warm up with a smaller theorem: $1 + 1 = 2$.

## Plan before writing

On paper, we would calculate like this:

$$
\begin{aligned}
1 + 1 &= 1 + s(0) \\
&= s(1 + 0) \\
&= s(1) \\
&= 2
\end{aligned}
$$

Each $=$ is one small fact, so we can translate them one by one:

| Fact | How to get it |
|---|---|
| `$eq add 1 1 add 1 suc 0` | `@1eqs0`, put inside the addition by `@eq.add.l` |
| `$eq add 1 suc 0 suc add 1 0` | `@add.suc` |
| `$eq suc add 1 0 suc 1` | `@add.0`, put inside the successor by `@eq.suc` |
| `$eq suc 1 2` | `@2eqs1`, turned around by `@eq.sym` |

Then connect the facts by `@eq.trans`, one after another.

## The theorem

<details>
<summary>Hint: the first fact</summary>

$z$ does not appear in the hypothesis of `@eq.add.l`,
so mmv3 needs to be told what it is:

```text
0: 1eqs0;
1: eq.add.l[z: 1] @0;
```

`1eqs0` has no variables and no hypotheses, so there is nothing to write after it.

</details>

```mmv3
theorem 1add1eq2() {} = eq add 1 1 2: by {
  0: 1eqs0;
  1: eq.add.l[z: 1] @0;
  2: add.suc[x: 1, y: 0];
  3: eq.trans @1 @2;
  4: add.0[x: 1];
  5: eq.suc @4;
  6: eq.trans @3 @5;
  7: 2eqs1;
  8: eq.sym @7;
  qed: eq.trans @6 @8;
}
```
