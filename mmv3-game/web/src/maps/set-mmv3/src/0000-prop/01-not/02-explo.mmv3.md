# the explosion theorem

The explosion theorem: contradiction implies everything.
This is proved by the power of "everything" in an axiom...

```mmv3
theorem explo2() {} = imp not ph imp ph ps: by {
  0: ax-1[ph: not ph, ps: not ps];
  qed: con4.id @0;
}
```

Another one with two antecedents swapped:

```mmv3
theorem explo1() {} = imp ph imp not ph ps: by {
  0: explo2[..];
  qed: com12 @0;
}
```

