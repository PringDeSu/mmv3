# Two plus two

Here comes the last theorem of this book: $2 + 2 = 4$.
Everything you need has been introduced, so try it by yourself first!

Feel free to add more helper theorems.
In mmv3-game, their names have to start with `my.`,
and you can put them right before the theorem, or in a file of your own.

<details>
<summary>Hint 1: the plan</summary>

$$
\begin{aligned}
2 + 2 &= 2 + s(1) \\
&= s(2 + 1) \\
&= s(3) \\
&= 4
\end{aligned}
$$

The third step needs $2 + 1 = 3$, which can be calculated in the same way:

$$
\begin{aligned}
2 + 1 &= 2 + s(0) \\
&= s(2 + 0) \\
&= s(2) \\
&= 3
\end{aligned}
$$

</details>

<details>
<summary>Hint 2: a helper theorem</summary>

Adding $1$ is the same as taking the successor.
If you prove this once for every $x$,
you don't need to calculate it again for each number:

```text
theorem my.add.1() {} = eq add x 1 suc x: by {
  qed: ;
}
```

The proof is almost the same as `@1add1eq2`, without the last fact.
After that, `my.add.1[x: 2]` gives `$eq add 2 1 suc 2`.

</details>

```mmv3
theorem 2add2eq4() {} = eq add 2 2 4: by {
  0: 2eqs1;
  1: eq.add.l[z: 2] @0;
  2: add.suc[x: 2, y: 1];
  3: eq.trans @1 @2;
  4: 1eqs0;
  5: eq.add.l[z: 2] @4;
  6: add.suc[x: 2, y: 0];
  7: eq.trans @5 @6;
  8: add.0[x: 2];
  9: eq.suc @8;
  10: eq.trans @7 @9;
  11: 3eqs2;
  12: eq.sym @11;
  13: eq.trans @10 @12;
  14: eq.suc @13;
  15: 4eqs3;
  16: eq.sym @15;
  17: eq.trans @14 @16;
  qed: eq.trans @3 @17;
}
```

Congratulations! Starting from nothing,
you have built the numbers, the addition and the equality,
and proved that two plus two is four.
