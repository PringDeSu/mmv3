# Syntax of theorems

To declare a theorem, we write

```text
theorem <name>(<distinct variables>) {
  <hypothesis>,
  <hypothesis>,
  ...
} = <conclusion>: by {
  <line>
  <line>
  ...
}
```

The part before `: by` is the statement.
It is written in the same way as [an axiom](../01-axioms/00-syntax.mmv3.md),
except that it starts with `theorem`.
Axioms and theorems share the same set of names,
so a theorem cannot have the name of an axiom.

The part inside `by { … }` is the proof.
Note that there is no semicolon after the last `}`.

## Lines of a proof

Each line of the proof uses one statement, and gives one new sentence.
We write

```text
<line name>: <statement>[<substitution>] <arguments>;
```

where

- `<line name>` is the name of this line, so that the later lines can refer to it.
  The last line must be named `qed`.
- `<statement>` is the name of the axiom or the theorem we use.
  It must be declared before this theorem.
- `<substitution>` tells what to replace the variables of that statement with.
  If mmv3 can find it by itself, we leave out the whole `[…]`.
- `<arguments>` show that the hypotheses of that statement hold,
  one argument for each hypothesis, separated by spaces.
  `!0` is the first hypothesis of our theorem, `!1` is the second one, and so on;
  ` @name` is the sentence given by an earlier line.
  If that statement has no hypotheses, there is nothing to write.

The sentence given by `qed` must be exactly the conclusion of the theorem.

## Example

If $x = y$, then $s(y) = s(x)$:

```text
theorem example() {
  eq x y,
} = eq suc y suc x: by {
  0: eq.sym !0;
  qed: eq.suc @0;
}
```

Let's read the proof line by line:

| Line | Uses | With | Gives |
|---|---|---|---|
| `0` | `@eq.sym` | `!0`, which is `$eq x y` | `$eq y x` |
| `qed` | `@eq.suc` | ` @0`, which is `$eq y x` | `$eq suc y suc x` |

The last sentence is the conclusion, so the theorem is proved.

Don't worry if you cannot write a proof like this yet.
The next pages practice the parts one at a time,
and you can always come back here to look up the syntax.
