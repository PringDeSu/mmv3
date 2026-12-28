# Addition

How do we explain addition to someone who only knows
the number $0$ and the successor $s$?
Two rules are enough:

- adding $0$ changes nothing;
- adding the next number of $y$ gives the next number of the sum.

```mmv3
axiom add.0() {} = eq add x 0 x;
axiom add.suc() {} = eq add x suc y suc add x y;
```

That is, `$eq add x 0 x` and `$eq add x suc y suc add x y`.

Every natural number is either $0$ or the successor of another number,
so we can always calculate a sum
by applying the second rule again and again,
until the first rule finishes the job:

$$
\begin{aligned}
x + s(s(0)) &= s(x + s(0)) \\
&= s(s(x + 0)) \\
&= s(s(x))
\end{aligned}
$$

There is something hidden in the last two steps, though:
we replaced a part *inside* $s(\dots)$.
Are we allowed to do that? See the next page.
