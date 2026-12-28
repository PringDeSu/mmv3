# Syntax of axioms

To declare an axiom, we write

```text
axiom <name>(<distinct variables>) {
  <hypothesis>,
  <hypothesis>,
  ...
} = <conclusion>;
```

where

- `<name>` is the identifier, which we use when citing the axiom.
  It may contain letters, digits, `-`, `_` and `.`,
  and two axioms cannot have the same name.
- `<distinct variables>` is always empty in this book,
  but the parentheses are still needed.
  You will find what they are for on [the last page](../04-next.mmv3.md).
- Each `<hypothesis>` is a sentence. They are separated by commas,
  and the comma after the last one is optional.
- `<conclusion>` is a sentence, too.

## Examples

Suppose we want to say: if $x = 0$ and $y = 0$, then $x + y = 0$.
There are two hypotheses and one conclusion:

```text
axiom add.both.0() {
  eq x 0,
  eq y 0,
} = eq add x y 0;
```

If there are no hypotheses, we leave the braces empty.
The following axiom says that $x + y = y + x$ always holds:

```text
axiom add.comm() {} = eq add x y add y x;
```

Spaces and line breaks don't matter, so a short axiom can be written in one line.
Everything from `//` to the end of the line is a comment, which mmv3 ignores.

The two axioms above are only examples. We are not going to use them in this book.

## Common mistakes

| We write | What is wrong |
|---|---|
| `axiom a = eq x x;` | `()` and `{}` are needed, even if they are empty. |
| `axiom a() { eq x 0 eq y 0 } = …;` | The comma between the hypotheses is missing. |
| `axiom a() {} = eq x x` | The semicolon at the end is missing. |

## Exercise

How do we write this axiom?
If $x + z = y + z$, then $x = y$.

<details>
<summary>Answer</summary>

```text
axiom add.cancel() {
  eq add x z add y z,
} = eq x y;
```

</details>
