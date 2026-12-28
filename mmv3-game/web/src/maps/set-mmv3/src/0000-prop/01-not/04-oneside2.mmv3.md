# the normal one-side theorem

Now we derive the normal one-side theorem
from the *id-variant* of itself.

```mmv3
theorem oneside2() {} = imp imp not ph ph ph: by {
  0: id[ph: imp not ph ph];
  qed: oneside2.id @0;
}
```