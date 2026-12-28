# Symbols and sentences

Observe some mathematical sentences in our everyday life:

$$x = x$$
$$x + 0 = x$$
$$((\varphi \wedge \psi) \rightarrow \varphi)$$

We use various symbols to express mathematical concepts,
like $x$, $0$, $+$, $=$, $\varphi$, $\wedge$ and so on.
These symbols follow specific rules to compose meaningful sentences.

In general, we can classify the symbols into 2 disjoint categories:

- **variables**, like $x$, $\varphi$ and $\psi$;
- **operators**, like $+$, $=$, $\wedge$ and $\rightarrow$.
  We also count $0$ as an operator, one that operates on nothing.

The key difference is that we can *substitute* variables with something else,
to describe a specific situation.
For example, if we replace the variable $x$ in the sentence $x = x$ with $39$,
we get another sentence $39 = 39$.

mmv3 is the language implementing the rules of substitution.
In this chapter, we declare the types and symbols we need, and compose sentences with them.

```mmv3
include "./00-types.mmv3.md";
include "./01-symbols.mmv3.md";
include "./02-sentences.mmv3.md";
```
