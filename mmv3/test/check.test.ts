import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { check } from "../src/check.ts";

const prop = readFileSync(new URL("fixtures/valid/prop.mmv3", import.meta.url), "utf8");

/** 在 prop.mmv3 後面接上 source，回傳每個錯誤的 [code, 標示的文字]。 */
function errors(source: string): [string, string][] {
  const full = prop + source;
  const { ok, diagnostics } = check(full);
  assert.equal(ok, diagnostics.length === 0);
  return diagnostics.map(({ code, range }) => [code, full.slice(range.from, range.to)]);
}

test("完整的範例檔", () => {
  const { ok, declarations, diagnostics } = check(prop);
  assert.deepEqual([ok, diagnostics], [true, []]);
  assert.ok(declarations.every((decl) => decl.ok));
  assert.deepEqual(declarations.slice(-3).map(({ kind, name }) => [kind, name]), [
    ["axiom", "ax-2"], ["theorem", "a1i"], ["theorem", "id"],
  ]);
});

test("空的檔案", () => {
  const { ok, declarations, diagnostics } = check("");
  assert.deepEqual([ok, declarations, diagnostics], [true, [], []]);
});

test("括號必須剛好包住一個 term", () => {
  assert.deepEqual(errors("axiom a() {} = imp ((imp (ph) ps)) (ch);"), []);
  assert.deepEqual(errors("axiom a() {} = imp (ph ps) ch;"), [["TERM_EXTRA", "ps"]]);
  assert.deepEqual(errors("axiom a() {} = imp (imp ph) ps ch;"), [["TERM_ARITY", "imp"]]);
});

test("有括號和沒有括號是同一個 term", () => {
  assert.deepEqual(errors("theorem a() { imp ph imp ps ch } = imp ps (imp ph (imp ps ch)): by { qed: a1i[ps: (ps)] !0; }"), []);
});

test("句子的錯誤", () => {
  assert.deepEqual(errors("axiom a() {} = imp ph;"), [["TERM_ARITY", "imp"]]);
  assert.deepEqual(errors("axiom a() {} = ph ps;"), [["TERM_EXTRA", "ps"]]);
  assert.deepEqual(errors("axiom a() {} = all (imp ph ps) ph;"), [["TERM_TYPE", "(imp ph ps)"]]);
  assert.deepEqual(errors("axiom a() { foo, imp ph bar } = baz;"), [
    ["UNKNOWN_SYMBOL", "foo"], ["UNKNOWN_SYMBOL", "bar"], ["UNKNOWN_SYMBOL", "baz"],
  ]);
});

test("type 與 symbol 的錯誤", () => {
  assert.deepEqual(errors("type wff #000000;"), [["DUPLICATE_NAME", "wff"]]);
  assert.deepEqual(errors('foo f(bar) = "f";'), [["UNKNOWN_TYPE", "foo"], ["UNKNOWN_TYPE", "bar"]]);
  assert.deepEqual(errors('var wff v(wff) = "v";'), [["VAR_WITH_PARAMS", "v"]]);
  // display 寫錯仍然可以使用這個 symbol
  assert.deepEqual(errors('wff not(wff) = "\\neg $1"; axiom a() {} = not ph;'), [["DISPLAY_INDEX", "\\neg $1"]]);
});

// 舊版會接受這兩個定理，因此能證出任意命題
test("不能證出任意命題", () => {
  assert.deepEqual(errors(`
    theorem bad() {} = imp ps ph: by { qed: id[ph: ph]; }
    theorem any() {} = ps: by { 0: id[ph: ph]; 1: bad[ps: imp ph ph, ph: ps]; qed: ax-mp @0 @1; }
  `), [["CONCLUSION_MISMATCH", "qed: id[ph: ph];"], ["UNKNOWN_STATEMENT", "bad"]]);
});

test("substitution 的錯誤", () => {
  const prove = (subst: string) => errors(`theorem t() {} = imp ph (imp ps ph): by { qed: ax-1[${subst}]; }`);
  assert.deepEqual(prove("ph: ph, ps: ps"), []);
  assert.deepEqual(prove("ph: ph"), [["SUBST_MISSING", "ax-1"]]);
  assert.deepEqual(prove("ph: ph, ps: ps, ph: ph"), [["SUBST_DUPLICATE", "ph"]]);
  assert.deepEqual(errors(`
    var setvar x() = "x"; axiom ax-gen() { ph } = all x ph;
    theorem t() { ph } = all x ph: by { qed: ax-gen[x: imp ph ph] !0; }
  `), [["SUBST_TYPE", "imp ph ph"]]);
});

test(".. 把其餘的變數代入自己", () => {
  const prove = (concl: string, line: string) => errors(`theorem t() { ph, imp ph ps } = ${concl}: by { qed: ${line}; }`);
  assert.deepEqual(prove("imp ph (imp ps ph)", "ax-1[..]"), []);
  assert.deepEqual(prove("imp ch (imp ps ch)", "ax-1[ph: ch, ..]"), []);
  // 只補沒寫的 ps，寫出來的 ph 不受影響
  assert.deepEqual(prove("imp ps (imp ps ps)", "ax-1[ph: ps, ..]"), []);
  // 能由 args 推得的變數優先，不會被當成自己
  assert.deepEqual(errors("theorem t() { ps, imp ps ch } = ch: by { qed: ax-mp[..] !0 !1; }"), []);
  // 仍然要是正確的證明
  assert.deepEqual(prove("imp ps (imp ph ps)", "ax-1[..]"), [["CONCLUSION_MISMATCH", "qed: ax-1[..];"]]);
  assert.deepEqual(prove("imp ph (imp ps ph)", "ax-1[ph: foo, ..]"), [["UNKNOWN_SYMBOL", "foo"]]);
  assert.deepEqual(prove("ps", "ax-mp[..] !0"), [["ARG_COUNT", "ax-mp"]]);
});

test(".. 代入自己時仍要符合 distinct variables", () => {
  const prelude = 'var setvar x() = "x"; axiom ax-5(x ph) {} = imp ph (all x ph);';
  const prove = (dvars: string) => errors(`${prelude} theorem t(${dvars}) {} = imp ph (all x ph): by { qed: ax-5[..]; }`);
  assert.deepEqual(prove("x ph"), []);
  assert.deepEqual(prove(""), [["DVAR_VIOLATION", "qed: ax-5[..];"]]);
});

test("完整的證明加上 .. 結果不變", () => {
  const changed = prop.replaceAll(/(ax-\d\[[^\]]*)\]/g, "$1, ..]").replaceAll(/: ax-mp /g, ": ax-mp[..] ");
  assert.equal(changed.match(/\.\.\]/g)?.length, 7);
  assert.deepEqual(check(changed).diagnostics, []);
});

test("args 的錯誤", () => {
  const prove = (hyps: string, args: string) => errors(`theorem t() { ${hyps} } = ps: by { qed: ax-mp ${args}; }`);
  assert.deepEqual(prove("ph, imp ph ps", "!0 !1"), []);
  assert.deepEqual(prove("ph, imp ph ps", "!0"), [["ARG_COUNT", "ax-mp"]]);
  assert.deepEqual(prove("ph, imp ph ps", "!0 !2"), [["ARG_UNKNOWN", "!2"]]);
  assert.deepEqual(prove("ph, imp ph ps", "!0 @qed"), [["ARG_UNKNOWN", "@qed"]]);
  assert.deepEqual(prove("ph, ps", "!0 !1"), [["ARG_MISMATCH", "!1"]]);
  assert.deepEqual(prove("ph, imp ch ps", "!0 !1"), [["ARG_MISMATCH", "!1"]]);
});

test("qed 必須是最後一行，tag 不可重複", () => {
  const prove = (proof: string) => errors(`theorem t() {} = imp ph ph: by { ${proof} }`);
  assert.deepEqual(prove(""), [["QED_MISSING", "t"]]);
  assert.deepEqual(prove("a: id[ph: ph];"), [["QED_MISSING", "a"]]);
  assert.deepEqual(prove("qed: id[ph: ph]; a: id[ph: ph];"), [["QED_MISSING", "a"]]);
  assert.deepEqual(prove("qed: id[ph: ph]; qed: id[ph: ph];"), [["DUPLICATE_TAG", "qed"]]);
});

test("一次回報所有獨立的錯誤，但不重複回報被牽連的行", () => {
  assert.deepEqual(errors(`theorem t() {} = ph: by {
    0: ax-1[ph: foo, ps: ps];
    1: ax-mp @0 @0;
    2: nope;
    qed: ax-mp @1 @2;
  }`), [["UNKNOWN_SYMBOL", "foo"], ["UNKNOWN_STATEMENT", "nope"]]);
});

test("distinct variables", () => {
  const prelude = `
    var setvar x() = "x"; var setvar y() = "y"; var setvar z() = "z"; wff eq(setvar, setvar) = "$0 = $1";
    axiom ax-5(x ph) {} = imp ph (all x ph);
  `;
  const prove = (dvars: string) => errors(
    `${prelude} theorem t(${dvars}) {} = imp (eq y z) (all x (eq y z)): by { qed: ax-5[x: x, ph: eq y z]; }`);
  assert.deepEqual(prove("x y z"), []);
  assert.deepEqual(prove("x y, x z"), []);
  assert.deepEqual(prove("x y"), [["DVAR_VIOLATION", "qed: ax-5[x: x, ph: eq y z];"]]);
  assert.deepEqual(errors(`${prelude} axiom a(x x, y imp) {} = ph;`), [["DVAR_SAME", "x"], ["DVAR_NOT_VAR", "imp"]]);
});

test("語法錯誤", () => {
  assert.deepEqual(errors("$$"), [["SYNTAX_ERROR", "$$"]]);
  assert.deepEqual(errors("theorem t() {} = imp ph ph: by { qed: id[ph: ph] }"), [["SYNTAX_ERROR", ""]]);
});

test("隨意刪掉一個 token 都不會 throw，而且沒通過的宣告一定有對應的錯誤", () => {
  for (const { index, 0: token } of prop.matchAll(/[!@]?[\w.-]+|\S/g)) {
    const { ok, declarations, diagnostics } = check(prop.slice(0, index) + prop.slice(index + token.length));
    assert.equal(ok, diagnostics.length === 0);
    if (!declarations.every((decl) => decl.ok)) assert.equal(ok, false);
    assert.ok(diagnostics.every((d) => !d.message.startsWith("internal")));
  }
});

test("term 指數成長時，錯誤訊息的長度仍有上限", { timeout: 5000 }, () => {
  const lines = Array.from({ length: 1000 }, (_, i) => `${i + 1}: dbl @${i};`).join(" ");
  const { diagnostics } = check(`${prop} axiom dbl() { ph } = imp ph ph;
    theorem t() { ph } = ph: by { 0: a1i[ps: ph] !0; ${lines} qed: dbl @1000; }`);
  assert.deepEqual(diagnostics.map((d) => d.code), ["CONCLUSION_MISMATCH"]);
  assert.ok(diagnostics[0]!.message.length < 1000);
});
