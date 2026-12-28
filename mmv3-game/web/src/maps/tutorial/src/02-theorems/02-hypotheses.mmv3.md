# Using hypotheses

The axiom `@eq.sym` has a hypothesis: if `$eq x y`, then `$eq y x`.
To use a statement with hypotheses,
we have to show that every one of them holds.
We do this by giving **arguments** after the name:
one argument for each hypothesis, in the same order, separated by spaces.

What can be an argument? The first choice is a hypothesis of the theorem we are proving.
They are numbered from 0:

- `!0` is the first hypothesis,
- `!1` is the second hypothesis, and so on.

## The theorem

Here `!0` is `$eq x z`. Try writing

```text
qed: eq.sym !0;
```

in the proof block.

```mmv3
theorem eq.sym1() {
  eq x z,
} = eq z x: by {
  qed: eq.sym !0;
}
```

## Where is the substitution?

We are using `@eq.sym` with $z$ instead of $y$,
so there should be a substitution. The complete proof is

```text
qed: eq.sym[x: x, y: z] !0;
```

But mmv3 can find it by itself:
`@eq.sym` needs `$eq x y`, and we give it `$eq x z`,
so $x$ must be $x$, and $y$ must be $z$.

As a rule of thumb, leave the substitution out when there are arguments.
You need to write a variable only if it does not appear in any hypothesis,
like the $x$ in `@eq.self`, or the $z$ in `@eq.add.l`.
