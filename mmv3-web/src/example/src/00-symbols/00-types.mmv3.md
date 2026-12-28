# Types

Like in most programming languages, everything we write in mmv3 comes with a *type*.
Types tell us which sentences make sense:
$x + y$ makes sense if $x$ and $y$ are numbers,
but $(x = y) + z$ does not, as $x = y$ is not a number.

mmv3 has no default types: all types are user-defined.
To declare a type, we write

```text
type <name> <colorcode>;
```

where

- `<name>` is the identifier of the type;
- `<colorcode>` is the display color of the variables of this type.

This book is about natural numbers, so here is our first type:

```mmv3
type num #ff0000;
```

From now on, the variables standing for numbers are shown in red.
