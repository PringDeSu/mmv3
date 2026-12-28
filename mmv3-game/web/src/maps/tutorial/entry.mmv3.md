# mmv3 tutorial

Welcome!

*mmv3* is a language for writing mathematics so precisely
that a computer can check every single step.
In mmv3, we focus on **types**, **symbols** and **statements**.

Nothing is built in: mmv3 does not know what a number is,
nor what "equal" means, until we say so.
In this book we start from an empty language,
and by the last page we will have proved that $2 + 2 = 4$.

## How to use this book

Each page of this book is a file, where the text is mixed with blocks of mmv3 code.
Every block is checked, so what you read is what mmv3 accepts.

- In **mmv3-game**, the proofs are left blank as `qed: ;`.
  Replace it with your own proof, then press **Submit** to add the theorem
  to the *environment*, the collection of everything you can use.
  The pages without theorems are only for reading.
- In **mmv3-web** or **VS Code**, the proofs are already written.
  Try not to look at them! Delete a proof, write your own,
  and the preview tells you whether it is correct.

In both mmv3-game and mmv3-web, the editor starts in Vim mode.
If you have never used Vim, turn it off in **Settings** first,
or you will not be able to type normally.

Your proof does not need to be the same as the one in the book.
If mmv3 accepts it, it is a proof.

## Contents

First, we learn how to write down mathematical sentences,
and choose the ones we want to start with.

```mmv3
include "./src/00-symbols/chapter.mmv3.md";
include "./src/01-axioms/chapter.mmv3.md";
```

Then the real journey begins: proving theorems.

```mmv3
include "./src/02-theorems/chapter.mmv3.md";
include "./src/03-numbers/chapter.mmv3.md";
```

Finally, a summary, and some ideas for what to do after this book.

```mmv3
include "./src/04-next.mmv3.md";
```
