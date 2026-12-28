# Sentences

A **sentence** is a tree, where each vertex is assigned a symbol.
For any vertex,

- the number of children is equal to the number of parameters of its symbol;
- the return type of the symbol on each child
  matches the type of the corresponding parameter.

For example, this is the tree of `$eq add x y z`:

```text
      eq
     /  \
   add   z
  /   \
 x     y
```

## Writing a tree

We use *pre-order traversal* to write down a tree:
first the symbol itself, then its children from left to right.
So the tree above is written as `eq add x y z`.

There is only one way to read it back,
because every symbol knows how many children it has:
`eq` needs two children, the first one starts with `add`,
which takes `x` and `y`, so `z` must be the second child of `eq`.

## Brackets

Brackets can be added without affecting the meaning,
but a pair of brackets must enclose a whole subtree.
Use them whenever they make a sentence easier to read.

| We write | The same, with brackets | Displayed as |
|---|---|---|
| `eq x y` | `eq x y` | `$eq x y` |
| `eq add x y z` | `eq (add x y) z` | `$eq add x y z` |
| `eq add suc 0 suc 0 suc suc 0` | `eq (add (suc 0) (suc 0)) (suc (suc 0))` | `$eq add suc 0 suc 0 suc suc 0` |

These are **not** sentences:

- `(eq add) x y z`: the brackets do not enclose a subtree.
- `eq add x y`: the second child of `eq` is missing.
- `add eq x y z`: the first child of `add` must be a `num`, but `eq x y` is a `wff`.

## Exercise

How do we write these sentences in mmv3? Think about it before opening the answers.

1. $0 = x + y$
2. $s(x) = x + s(0)$
3. $(x + y) + z = x + (y + z)$

<details>
<summary>Answers</summary>

1. `eq 0 add x y`
2. `eq suc x add x suc 0`
3. `eq add add x y z add x add y z`, or `eq (add (add x y) z) (add x (add y z))`

</details>
