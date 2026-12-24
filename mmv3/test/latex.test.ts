import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../src/check.ts";
import { toJson } from "../src/json.ts";
import { parseDisplay } from "../src/latex.ts";

const prelude = String.raw`type wff #0000ff; type num #00aa00;
  var wff ph() = "\varphi"; var num x() = "x"; var num y() = "y";
  wff imp(wff, wff) = "( $0 \to $1 )"; wff neg(wff) = "\neg$0"; num pow(num, num) = "{$0}^{$1}";`;
const PH = "\\textcolor{#0000ff}{\\varphi}";
const X = "\\textcolor{#00aa00}{x}";
const Y = "\\textcolor{#00aa00}{y}";

/** 把 term 當成 axiom 的結論，回傳它的 LaTeX。 */
function latex(term: string, declarations = ""): string {
  return toJson(check(`${prelude} ${declarations} axiom a() {} = ${term};`)).declarations.at(-1)!.statement!.concl!.latex;
}

test("解析 display", () => {
  const cases: [string, number, (string | number)[], string[]][] = [
    ["( $0 \\to $1 )", 2, ["( ", 0, " \\to ", 1, " )"], []],
    ["{$1}^{$0}", 2, ["{", 1, "}^{", 0, "}"], []],
    ["\\$0 \\\\$0", 1, ["\\$0 \\\\", 0, ""], []],      // \$ 是錢字號，\\ 是換行
    ["$1 $ $x", 1, ["", "?", " ", "?", " ", "?", "x"], ["$1", "$", "$"]],
    ["$10", 2, ["", "?", ""], ["$10"]],
    ["", 0, [""], []],
  ];
  for (const [display, count, template, invalid] of cases) assert.deepEqual(parseDisplay(display, count), { template, invalid });
});

test("term 轉成 LaTeX，只有變數會上色", () => {
  assert.equal(latex("ph"), PH);
  assert.equal(latex("imp ph (imp ph ph)"), `( ${PH} \\to ( ${PH} \\to ${PH} ) )`);
  assert.equal(latex("pow x (pow y x)"), `{ ${X} }^{ { ${Y} }^{ ${X} } }`);
});

test("沒有結果的行，還沒代入的變數是半透明的", () => {
  const cited = (subst: string) => toJson(check(`${prelude} axiom a() {} = imp ph (imp ps ph); theorem t() {} = ph: by { qed: a${subst}; }`
    .replace("axiom", 'var wff ps() = "\\psi"; axiom'))).declarations.at(-1)!.statement!.proof[0]!.cited!.concl.latex;
  const [ph, ps] = ["\\varphi", "\\psi"].map((name) => (color: string) => `\\textcolor{${color}}{${name}}`);
  assert.equal(cited(""), `( ${ph!("#0000ff66")} \\to ( ${ps!("#0000ff66")} \\to ${ph!("#0000ff66")} ) )`);
  // 填好的 ps 和還沒填的 ps 是同一個 term，但看起來不同
  assert.equal(cited("[ph: ps]"), `( ${ps!("#0000ff")} \\to ( ${ps!("#0000ff66")} \\to ${ps!("#0000ff")} ) )`);
});

test("參數和指令之間一定有空白", () => {
  assert.equal(latex("neg f", 'wff f() = "f";'), "\\neg f");
});

test("參數可以重複、省略，也可以沒有參數", () => {
  assert.equal(latex("twice ph", 'wff twice(wff) = "$0 , $0";'), `${PH} , ${PH}`);
  assert.equal(latex("hide ph", 'wff hide(wff) = "h";'), "h");
  assert.equal(latex("price", String.raw`wff price() = "\$5";`), "\\$5");
});

test("結尾的強制空格不會被切斷", () => {
  assert.equal(latex("s", String.raw`var wff s() = "s\ ";`), "\\textcolor{#0000ff}{s\\ }");
  assert.equal(latex("t ph", String.raw`wff t(wff) = "a\ $0";`), `a\\ ${PH}`);
});

test("編號超出範圍時以 ? 代替，並回報錯誤", () => {
  const { declarations, diagnostics } = toJson(check(`${prelude} wff bad(wff) = "$0 $1"; axiom a() {} = bad ph;`));
  assert.deepEqual(diagnostics.map((d) => d.code), ["DISPLAY_INDEX"]);
  assert.equal(declarations.at(-1)!.statement!.concl!.latex, `${PH} ?`);
});

test("type 和 symbol 的顯示資料", () => {
  const { declarations } = toJson(check(prelude));
  const find = (name: string) => declarations.find((decl) => decl.name === name)!;
  assert.deepEqual(find("wff").type, { color: "#0000ff" });
  assert.deepEqual(find("ph").symbol, { type: "wff", params: [], isVar: true, latex: PH });
  assert.deepEqual(find("imp").symbol, { type: "wff", params: ["wff", "wff"], isVar: false, latex: "( \\cdot \\to \\cdot )" });
});

test("沒進 Env 的 type 和 symbol 沒有顯示資料", () => {
  const { declarations } = toJson(check(`${prelude} type wff #ffffff; wff imp() = "x"; wff broken( = "x";`));
  for (const decl of declarations.slice(-3)) assert.deepEqual([decl.ok, decl.type, decl.symbol], [false, undefined, undefined]);
  // 重複宣告不會改掉原本的顯示
  assert.equal(toJson(check(`${prelude} type wff #ffffff; axiom a() {} = ph;`)).declarations.at(-1)!.statement!.concl!.latex, PH);
});

test("display 重複參數造成指數成長時，長度仍有上限", { timeout: 5000 }, () => {
  const result = latex(`${"two ".repeat(60)}ph`, 'wff two(wff) = "$0 $0";');
  assert.ok(result.length < 10_000);
  assert.match(result, /\\cdots/);
});
