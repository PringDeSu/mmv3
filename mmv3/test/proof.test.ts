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
    ["2", "ax-mp", "!0 @0", "ph: ph", null],
    ["3", "nope", "@1", "", null],
    ["4", "ax-mp", "!0 !0", "ph: ph", null],
    ["qed", "ax-mp", "!0 @1", "ph: ph, ps: imp ps ph", "imp ps ph"],
  ]);
});

/** 只有一行的證明，hypotheses 是 ph、imp ph ps、ch、foo（有錯），前面還有一行有錯的 @0。 */
function explain(line: string) {
  const { statement, codes } = last(`theorem t() { ph, imp ph ps, ch, foo } = ps: by { 0: ax-1; qed: ${line} }`);
  const { cited, checks, result } = statement.proof[1]!;
  return {
    cited: cited && [...cited.hyps, cited.concl].map((term) => term.text),
    checks: checks.map(({ status, term }) => [status, term && term.text]),
    result: result && result.text,
    codes: codes.slice(2),      // 前兩個是 foo 和 @0 的錯誤
  };
}

test("沒有結果的行會列出引用的 statement，還沒代入的變數前面有 ?", () => {
  const cited = (line: string) => explain(line).cited;
  assert.deepEqual(cited("ax-1;"), ["imp ?ph (imp ?ps ?ph)"]);
  assert.deepEqual(cited("ax-1[ph: ps];"), ["imp ps (imp ?ps ps)"]);      // 填好的 ps 和還沒填的 ps 不同
  assert.deepEqual(cited("ax-1[ph: imp ph ps, ps: foo];"), ["imp (imp ph ps) (imp ?ps (imp ph ps))"]);
  assert.deepEqual(cited("ax-mp;"), ["?ph", "imp ?ph ?ps", "?ps"]);
  assert.deepEqual(cited("ax-mp !0;"), ["ph", "imp ph ?ps", "?ps"]);
  assert.deepEqual(cited("nope !0;"), null);
  // 有結果時不需要說明
  assert.deepEqual(explain("ax-mp !0 !1;"), { cited: null, checks: [], result: "ps", codes: [] });
});

test("沒有結果的行會列出每個 arg 是否符合", () => {
  const checks = (line: string) => {
    const { checks, codes } = explain(line);
    return [checks, codes];
  };
  assert.deepEqual(checks("ax-mp !0;"), [[["ok", "ph"]], ["ARG_COUNT"]]);
  assert.deepEqual(checks("ax-mp !0 !1 !2 !9;"),
    [[["ok", "ph"], ["ok", "imp ph ps"], ["extra", "ch"], ["extra", null]], ["ARG_COUNT", "ARG_UNKNOWN"]]);
  assert.deepEqual(checks("ax-mp !9 !1;"), [[["unknown", null], ["ok", "imp ph ps"]], ["ARG_UNKNOWN"]]);
  assert.deepEqual(checks("ax-mp @0 !3;"), [[["unproved", null], ["unproved", null]], []]);
  assert.deepEqual(checks("ax-mp !2 !1;"), [[["ok", "ch"], ["mismatch", "imp ph ps"]], ["ARG_MISMATCH"]]);
  // 只回報第一個不符合的。前面已經有錯時不回報，但仍然列出
  assert.deepEqual(checks("ax-mp[ph: ps] !0 !1;"), [[["mismatch", "ph"], ["mismatch", "imp ph ps"]], ["ARG_MISMATCH"]]);
  assert.deepEqual(checks("ax-mp[ps: ch] !9 !1;"), [[["unknown", null], ["mismatch", "imp ph ps"]], ["ARG_UNKNOWN"]]);
  assert.deepEqual(checks("nope !0;"), [[], ["UNKNOWN_STATEMENT"]]);
});

test("不符合的 arg 不會留下部分的 substitution", () => {
  // !0 比對到最後的 ch 才發現不符合，這時已經比對過 th: ph 和 ps: ps
  const { statement } = last(`var wff th() = "\\theta"; axiom two() { imp th (imp ps ps), th } = ps;
    theorem t() { imp ph (imp ps ch), ch } = ps: by { qed: two !0 !1; }`);
  const [line] = statement.proof;
  assert.deepEqual(brief(line!), ["qed", "two", "!0 !1", "th: ch", null]);
  assert.deepEqual(line!.checks.map(({ status }) => status), ["mismatch", "ok"]);
});

test("還沒打分號時也有引用的 statement 和每個 arg 的說明", () => {
  assert.deepEqual(explain("ax-mp !0"), { cited: ["ph", "imp ph ?ps", "?ps"], checks: [["ok", "ph"]], result: null, codes: [] });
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

  // 有錯的行會多出引用的 statement 和 args
  const { statement: wrong } = last(`axiom dbl() { ph } = imp ph ph;
    theorem t() { ph } = ph: by { ${lines.replace("@0", "!0")} qed: ax-mp[ps: ph] @1000 @999; }`);
  const { cited, checks } = wrong.proof.at(-1)!;
  assert.deepEqual(checks.map(({ status }) => status), ["ok", "mismatch"]);
  for (const { text, latex } of [...cited!.hyps, cited!.concl, ...checks.map(({ term }) => term!)]) {
    assert.ok(text.length < 3000 && latex.length < 10_000);
  }
});
