# Using axioms as definitions

We have the symbols $1$, $2$, $3$ and $4$ now,
but mmv3 knows nothing about them except that they are numbers.
We cannot even prove that $1 = s(0)$!

So we need to give them meanings.
In mmv3, a definition is written as an axiom,
saying that the new symbol is equal to something we already know:

```mmv3
axiom 1eqs0() {} = eq 1 suc 0;
axiom 2eqs1() {} = eq 2 suc 1;
axiom 3eqs2() {} = eq 3 suc 2;
axiom 4eqs3() {} = eq 4 suc 3;
```

The name `2eqs1` reads "$2$ equals $s(1)$".

## Good definitions

Adding an axiom may be dangerous, but a definition is safe if

- the symbol on the left is new, and no other axiom has mentioned it;
- the right hand side uses only the symbols we had before;
- each symbol is defined only once.

Such an axiom only introduces a shorter way to write something.
On the other hand, if we defined $2$ again by $2 = s(2)$,
then we would have $s(1) = s(2)$, and thus $1 = 2$ by `@eq.suc.r`.
