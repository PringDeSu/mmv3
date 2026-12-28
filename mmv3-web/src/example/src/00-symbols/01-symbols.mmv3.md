# Symbols

## Operators

To declare an operator, we write

```text
<type> <name>(<type>, <type>, ...) = "<display>";
```

A symbol is like a function in C:
the types of the parameters are fixed, and the return type is fixed too.

- The first `<type>` is the return type.
- `<name>` is the identifier, which we use when writing sentences.
- The types in the parentheses are the types of the parameters.
- `<display>` is the $\LaTeX$ code for displaying the symbol.
  In the code, ` $0` is the place of the first argument,
  ` $1` is the place of the second argument, and so on.

Let's declare the number $0$, the *successor* (the next number after a number),
and the addition:

```mmv3
num 0() = "0";
num suc(num) = "s ( $0 )";
num add(num, num) = "( $0 + $1 )";
```

Here `0` has no parameters, `suc` turns a number into a number,
and `add` turns two numbers into a number.

The display only affects how a sentence looks.
For instance, no brackets are added for you:
the ones around `$add x y` come from the display of `add`.

## Variables

To declare a variable, we put `var` in front:

```text
var <type> <name>() = "<display>";
```

Only a symbol with 0 parameters can be declared as a variable.

```mmv3
var num x() = "x";
var num y() = "y";
var num z() = "z";
```

The symbols `0` and `x` are declared in almost the same way:
both of them are numbers without parameters.
But variables play an important role in theorem proving,
since substitution works on variables only:
$x$ may stand for any number, while $0$ is always $0$.

## Equality

Now we want to express that two numbers are equal.
What is the return type of $=$?
The sentence $x = y$ is not a number, so we need another type.

```mmv3
type wff #0000ff;

wff eq(num, num) = "$0 = $1";
```

The name `wff` stands for "well-formed formula".
It is the type of the sentences that claim something, such as `$eq x y`.
