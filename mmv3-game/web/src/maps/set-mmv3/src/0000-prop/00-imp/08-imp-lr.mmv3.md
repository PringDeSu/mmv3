# adding extra antecedent/consequent

Assuming `$imp ph ps` holds,
we can add another wff `$ch`,
to the left or to the right of `$ph` and `$ps`.

Maybe this seems a little harder?
But it turns out to use only 2 lines of proof!

```mmv3
theorem imp-l() {} = imp imp ph ps imp imp ch ph imp ch ps: by {
  0: ax-1[ph: imp ph ps, ps: ch];
  qed: a2.id @0;
}

theorem imp-l.i() {
  imp ph ps,
} = imp imp ch ph imp ch ps: by {
  0: imp-l[..];
  qed: ax-mp !0 @0;
}
```

`@syl` is actually the *i-variant* of this theorem.
That is, syl may be named to imp-r.ii
```mmv3
theorem imp-r() {} = imp imp ph ps imp imp ps ch imp ph ch: by {
  0: imp-l[ph: ps, ps: ch, ch: ph];
  qed: com12 @0;
}

theorem imp-r.i() {
  imp ph ps,
} = imp imp ps ch imp ph ch: by {
  0: imp-r[..];
  qed: ax-mp !0 @0;
}
```
