# constructing `$not imp ph ps`

Now we aim at the two final results,
which are also foundations
of the mathematical inference logic. 

- ant-elim: if both `$ph` and `$not ph` leads to `$ps`, then `$ps` is provable (by eliminating the antecedent `$ph`).
- contradict: if `$ph` leads to both `$ps` and `$not ps`, then `$not ph` is provable (by contradiction).

first let's see what is the negation of an implication.
If you are stuck, observe the assertion carefully.
```mmv3
theorem not-imp.intr() {} = imp ph imp not ps not imp ph ps: by {
  0: mp[..];
  qed: con3.id @0;
}
```

You may argue that the name should be `not-imp.intr.ii`,
but we will encounter many introduction rules after,
and it is very inconvenient to remember
how many introduction is used in each theorem.
```mmv3
theorem not-imp.intr.i() {
  ph,
  not ps,
} = not imp ph ps: by {
  0: not-imp.intr[..];
  qed: mp.2 !0 !1 @0;
}
```
Recall that we have `@mp.2`.

`@not-imp.intr` is not common. Why do we need the *id-variant*?
```mmv3
theorem not-imp.intr.id() {
  imp ph ps,
  imp ph not ch,
} = imp ph not imp ps ch: by {
  0: not-imp.intr[ph: ps, ps: ch];
  qed: syl-mpd !0 !1 @0;
}
```