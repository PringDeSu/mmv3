# 記號與公理

命題的型別是 `wff`，公式中以藍色表示：

```mmv3
type wff #0000ff;

var wff ph() = "\varphi";
var wff ps() = "\psi";
var wff ch() = "\chi";
```

唯一的連接詞是蘊涵 `$imp ph ps`，讀作「如果 `$ph` 則 `$ps`」：

```mmv3
wff imp(wff, wff) = "( $0 \rightarrow $1 )";
```

- 肯定前件（modus ponens）：

  ```mmv3
  axiom ax-mp() {
    ph,
    imp ph ps,
  } = ps;
  ```

- 兩個公理：

  ```mmv3
  axiom ax-1() {} = imp ph (imp ps ph);
  axiom ax-2() {} = imp (imp ph (imp ps ch)) (imp (imp ph ps) (imp ph ch));
  ```
