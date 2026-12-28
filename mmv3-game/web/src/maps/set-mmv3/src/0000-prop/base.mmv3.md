# wff

Define the type wff,
which stands for "well-formed formula".
The object in this type stands for propositions.
You May consider it as variables in boolean type,
but here we drop the idea of true or false,
deriving theorems by just symbol manipulations.

```mmv3
type wff #0000ff;
```

Define some variables we will use for the deduction.

```mmv3
var wff ph() = "\varphi";
var wff ps() = "\psi";
var wff ch() = "\chi";
var wff th() = "\theta";
var wff ta() = "\tau";
```
