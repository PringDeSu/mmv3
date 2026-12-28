# Where to go next

## Summary

| We write | Meaning |
|---|---|
| `type num #ff0000;` | declare a type and its color |
| `num suc(num) = "s ( $0 )";` | declare an operator |
| `var num x() = "x";` | declare a variable |
| `axiom name() { … } = …;` | a statement we accept |
| `theorem name() { … } = …: by { … }` | a statement we prove |
| `line: statement[…] arguments;` | a line of a proof, the last one is named `qed` |
| `!0`, `!1` | the hypotheses of the theorem |
| ` @0`, ` @name` | an earlier line of the proof |
| `[x: y]` | replace $x$ with $y$ |
| `[x: y, ..]` | the same, and the other variables stay the same |

## More theorems

Some ideas for you to try:

- Prove $0 + 1 = 1$, and then $0 + 2 = 2$.
- Prove that if $x = y$ and $z = y$, then $x = z$.
- Prove that if $s(s(x)) = s(s(y))$, then $x = y$.
- Declare a new symbol `mul` for the multiplication,
  write down the axioms $x \times 0 = 0$ and $x \times s(y) = x \times y + x$,
  and prove $2 \times 2 = 4$.
  You will need one more axiom to replace a part inside `mul`, like `@eq.add.l` for `add`.
  In mmv3-game you cannot add axioms, so do it in mmv3-web or VS Code.

What about $0 + x = x$?
You can prove it for $0$, $1$, $2$ and any other number you like, one at a time.
But it is impossible to prove it for the variable $x$ with the axioms of this book:
that takes *mathematical induction*, which we did not include.

## More about mmv3

We skipped these parts of the language:

- **Distinct variables.**
  The parentheses after the name of a statement list the variables that must be different.
  They are needed when a sentence says something about a variable itself,
  such as "for all $x$".
- **Many files.**
  A book can be split into many files, and `include` puts them in order.
  That is how this book is made.
- **Macros.**
  Some proofs always follow the same pattern.
  `derive` writes such a theorem for you, using one you have proved.

Now you know enough to write a book of your own.
Choose your types, symbols and axioms, and see what follows from them!
