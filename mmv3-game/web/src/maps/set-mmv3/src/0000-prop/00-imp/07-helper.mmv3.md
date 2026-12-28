# helper theorems

Helper theorems are easy to proof,
and it saves a significant amount of time
doing the same work.

In fact, every theorem we proved before
is established for the future use,
and you can derive any theorem directly
from the axioms,
but that's a lot of work.

For instance, if we skip `@a1.i`and `@a2.i`,
the first step of `@id` would be `$imp (imp ph (imp imp ph ph ph)) (imp (imp ph imp ph ph) (imp ph ph))`.

```mmv3
theorem syl-mpd() {
  imp ph ps,
  imp ph ch,
  imp ps imp ch th,
} = imp ph th: by {
  0: syl !0 !2;
  qed: mp.d !1 @0;
}

theorem mp-2nd() {
  ps,
  imp ph imp ps ch,
} = imp ph ch: by {
  0: com12 !1;
  qed: ax-mp !0 @0;
}
```