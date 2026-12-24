import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { check } from "../src/check.ts";
import { toJson, type JsonLine } from "../src/json.ts";

const prop = readFileSync(new URL("fixtures/valid/prop.mmv3", import.meta.url), "utf8");

/** 在 prop.mmv3 後面接上 source，回傳最後一個宣告和所有錯誤代號。 */
function last(source: string) {
  const { declarations, diagnostics } = toJson(check(prop + source));
  const decl = declarations.at(-1)!;
  return { decl, statement: decl.statement!, codes: diagnostics.map((d) => d.code) };
}

const brief = ({ name, cite, args, subst, result }: JsonLine) =>
  [name, cite, args.join(" "), subst.map(({ variable, term }) => `${variable.text}: ${term.text}`).join(", "), result && result.text];

test("每一行的引用、完整的 substitution 和結果", () => {
  const { decl, statement } = last("theorem t() { ph } = imp ps ph: by { 0: ax-1[ph: ph, ps: ps]; qed: ax-mp !0 @0; }");
  assert.equal(decl.ok, true);
  assert.deepEqual([statement.hyps.map((hyp) => hyp?.text), statement.concl?.text], [["ph"], "imp ps ph"]);
  assert.deepEqual(statement.proof.map(brief), [
    ["0", "ax-1", "", "ph: ph, ps: ps", "imp ph (imp ps ph)"],
    ["qed", "ax-mp", "!0 @0", "ph: ph, ps: imp ps ph", "imp ps ph"],
  ]);
});

test("由 .. 補上的 substitution 也會列出", () => {
  const { statement } = last("theorem t() {} = imp ch (imp ps ch): by { qed: ax-1[ph: ch, ..]; }");
  assert.deepEqual(statement.proof.map(brief), [["qed", "ax-1", "", "ph: ch, ps: ps", "imp ch (imp ps ch)"]]);
});

test("每種宣告都有對應的內容，axiom 的 proof 是空的", () => {
  const { declarations } = toJson(check(prop));
  for (const { kind, type, symbol, statement } of declarations) {
    assert.deepEqual([type, symbol, statement].map((content) => content !== undefined),
      [kind === "type", kind === "symbol", kind === "axiom" || kind === "theorem"]);
    if (kind === "axiom") assert.deepEqual(statement!.proof, []);
  }
});

test("dvar 保留原本的分組", () => {
  const { statement } = last('var setvar x() = "x"; var setvar y() = "y"; axiom a(x y ph, x ps) {} = ph;');
  assert.deepEqual(statement.dvars.map((group) => group.map((variable) => variable.text)), [["x", "y", "ph"], ["x", "ps"]]);
});

test("有錯的行沒有結果，但不影響其他行", () => {
  const { decl, statement, codes } = last(`theorem t() { ph, foo } = ps: by {
    0: ax-1[ph: ph];
    1: ax-1[ph: ph, ps: ps];
    2: ax-mp !0 @0;
    3: nope @1;
    4: ax-mp !0 !0;
    qed: ax-mp !0 @1;
  }`);
  assert.equal(decl.ok, false);
  assert.deepEqual(codes, ["UNKNOWN_SYMBOL", "SUBST_MISSING", "UNKNOWN_STATEMENT", "ARG_MISMATCH"]);
  assert.deepEqual(statement.hyps.map((hyp) => hyp && hyp.text), ["ph", null]);
  assert.deepEqual(statement.proof.map(brief), [
    ["0", "ax-1", "", "ph: ph", null],
    ["1", "ax-1", "", "ph: ph, ps: ps", "imp ph (imp ps ph)"],
    ["2", "ax-mp", "!0 @0", "", null],
    ["3", "nope", "@1", "", null],
    ["4", "ax-mp", "!0 !0", "ph: ph", null],
    ["qed", "ax-mp", "!0 @1", "ph: ph, ps: imp ps ph", "imp ps ph"],
  ]);
});

test("寫到一半時仍看得到前面幾行，但定理不算成立", () => {
  const source = "theorem t() { ph } = imp ps ph: by { 0: ax-1[ph: ph, ps: ps]; qed: ax-mp !0 ";
  const { decl, statement, codes } = last(source);
  assert.equal(decl.ok, false);
  assert.deepEqual(new Set(codes), new Set(["SYNTAX_ERROR"]));      // 不回報由語法錯誤引起的其他錯誤
  assert.equal(statement.proof[0]?.result?.text, "imp ph (imp ps ph)");
});

test("有語法錯誤的定理不能被引用，即使內容看起來正確", () => {
  const { declarations, diagnostics } = check(`${prop}
    theorem t() {} = imp ph ph: by { qed: id[ph: ph] }
    theorem u() {} = imp ph ph: by { qed: t[ph: ph]; }`);
  assert.deepEqual(declarations.slice(-2).map((decl) => decl.ok), [false, false]);
  assert.deepEqual(diagnostics.map((d) => d.code), ["SYNTAX_ERROR", "UNKNOWN_STATEMENT"]);
});

test("任何寫到一半的狀態、或多出一個括號，都不會 throw", () => {
  const full = toJson(check(prop)).declarations;
  for (let end = 0; end < prop.length; end++) {
    const { declarations } = toJson(check(prop.slice(0, end)));
    // 已經寫完的宣告不受後面影響
    const finished = full.filter((decl) => decl.range.to <= end);
    assert.deepEqual(declarations.slice(0, finished.length), finished);
  }
  for (const { index } of prop.matchAll(/[\w.-]+|\S/g)) {
    for (const extra of ["(", ")", "ph"]) toJson(check(`${prop.slice(0, index)} ${extra} ${prop.slice(index)}`));
  }
});

test("term 指數成長時，JSON 的大小仍有上限", { timeout: 5000 }, () => {
  const lines = Array.from({ length: 1000 }, (_, i) => `${i + 1}: dbl @${i};`).join(" ");
  const { statement } = last(`axiom dbl() { ph } = imp ph ph;
    theorem t() { ph } = ph: by { 0: a1i[ps: ph] !0; ${lines} qed: dbl @1000; }`);
  assert.equal(statement.proof.length, 1002);
  assert.ok(statement.proof.every((line) => line.result!.text.length < 3000 && line.result!.latex.length < 10_000));
  assert.match(statement.proof.at(-1)!.result!.text, /…/);
  assert.match(statement.proof.at(-1)!.result!.latex, /\\cdots/);
});
