# deriving theorem with antecedent `$imp ph ps`

If you're stuck, think of what you've just proved.
```mmv3
theorem ant-is-imp() {
  imp not ph ch,
  imp ps ch,
} = imp imp ph ps ch: by {
  0: con1.i !0;
  1: con3.i !1;
  2: not-imp.intr.id @0 @1;
  qed: con4.i @2;
}
```

Again, why do we need the *d-variant*?
This also has an interesting proof.
```mmv3
theorem ant-is-imp.d() {
  imp ph imp not ps th,
  imp ph imp ch th,
} = imp ph imp imp ps ch th: by {
  0: com12 !0;
  1: com12 !1;
  2: ant-is-imp @0 @1;
  qed: com12 @2;
}
```