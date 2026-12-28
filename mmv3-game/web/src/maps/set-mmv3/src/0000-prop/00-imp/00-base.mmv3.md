# implication

The great journey starts with the simplest and the most profound binary operator: implication.
```mmv3
wff imp(wff, wff) = "( $0 \rightarrow $1 )";
```

##  axiom

The Modus Ponens axiom.
```mmv3
axiom ax-mp() {
  ph,
  imp ph ps,
} = ps;
```

The first and the second axiom is about implication.
```mmv3
axiom ax-1() {} = imp ph (imp ps ph);
axiom ax-2() {} = imp (imp ph (imp ps ch)) (imp (imp ph ps) (imp ph ch));
```
