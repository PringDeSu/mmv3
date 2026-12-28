# Proofs with multiple lines

Most theorems cannot be proved by using only one statement.
Therefore a proof may have many lines, each of which has a name.
The name can be used as an argument in the later lines:

- `!0` is the first *hypothesis* of the theorem;
- ` @0` is the sentence given by the *line* named `0`.

## The theorem

If $x = y$ and $x = z$, then $y = z$.

It looks like `@eq.trans`, but the first hypothesis is in the wrong direction:
we have `$eq x y`, while we need `$eq y x`.
So the first line turns it around:

```text
0: eq.sym !0;
```

Now line `0` says `$eq y x`, and `!1` says `$eq x z`.
Can you finish the proof with the `qed` line?

<details>
<summary>Answer</summary>

```text
0: eq.sym !0;
qed: eq.trans @0 !1;
```

</details>

```mmv3
theorem eq.trans1() {
  eq x y,
  eq x z,
} = eq y z: by {
  0: eq.sym !0;
  qed: eq.trans @0 !1;
}
```

## Names of the lines

A line can have any name, as long as it is not used twice in the same proof.
We usually count from 0, but this works as well:

```text
flip: eq.sym !0;
qed: eq.trans @flip !1;
```

So the `0` before a colon is only a name.
It has nothing to do with the number $0$.

## When something goes wrong

Nobody writes correct proofs all the time.
The editor underlines the part that is wrong,
and shows a message when you point at it.
These are the ones you will see most often:

| Message | What to do |
|---|---|
| missing substitution for "x" | mmv3 cannot find out what $x$ is. Write it down, like `[x: y]`. |
| "eq.trans" needs 2 argument(s), but 1 given | Give one argument for each hypothesis. |
| "!1" does not match hypothesis … | The argument is not the sentence that the statement needs. Check the order and the direction. |
| the proof shows …, but the theorem states … | The `qed` line is fine by itself, but it proves something else. |

The preview shows the sentence given by each line,
so when you are lost, check the lines one by one.
