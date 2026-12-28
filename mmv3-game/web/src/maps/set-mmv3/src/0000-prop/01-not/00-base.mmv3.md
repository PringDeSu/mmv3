# negation

Now we add the unary operation: negation. These two operators form an adequate set in propositional logic.
That is, with implication and negation, we can express every situation using propositional logic.

```mmv3
wff not(wff) = "\neg $0";
```
## axiom

The third axiom is the contraposition axiom.
It is the only axiom mentioning negation,
so every theroem including negations depends on this axiom.
```mmv3
axiom ax-3() {} = imp imp not ph not ps imp ps ph;
```