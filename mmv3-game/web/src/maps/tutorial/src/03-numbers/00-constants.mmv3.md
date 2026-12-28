# Variables and constants

A **constant** is just a symbol with 0 parameters.
We have already seen one: `$0`.
Let's declare some more:

```mmv3
num 1() = "1";
num 2() = "2";
num 3() = "3";
num 4() = "4";
```

Compare them with the variables:

| | Variable | Constant |
|---|---|---|
| Example | `var num x() = "x";` | `num 1() = "1";` |
| Parameters | none | none |
| Can be substituted | yes | no |
| Displayed | in the color of its type: `$x` | without color: `$1` |

A constant cannot be replaced, but it can replace a variable:
`eq.self[x: 1]` gives `$eq 1 1`.

You may use `1` as the name of a line and as a number in the same proof.
They never get mixed up: `1:` and ` @1` are about the line,
while the `1` in `add.0[x: 1]` is the number.
