import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkBook, checkProject } from "../src/check.ts";
import { toJson } from "../src/json.ts";
import type { DerivedTheorem, Macro, MacroContext, SourceTheorem } from "../src/macro.ts";
import { deduction, inference } from "../src/macros/hilbert.ts";
import { builtinMacros } from "../src/macros/index.ts";

const prop = readFileSync(new URL("fixtures/valid/prop.mmv3", import.meta.url), "utf8");

/** 從 entry 開始檢查，回傳每個錯誤的 [檔案, code, 標示的文字]。沒有 macros 時不使用設定檔。 */
function run(files: Record<string, string>, entry = "main.mmv3", macros?: object, available = builtinMacros) {
  const all = { ...files, "book.settings.json": JSON.stringify({ entry: `./${entry}`, macros }) };
  const read = (path: string) => (all as Record<string, string>)[path];
  const result = macros ? checkBook("book.settings.json", read, { macros: available }) : checkProject(entry, read);
  const { declarations, inlines, diagnostics } = result;
  return {
    result, declarations, inlines,
    messages: diagnostics.map(({ message }) => message),
    errors: diagnostics.map(({ file, code, range }) => [file, code, files[file]!.slice(range.from, range.to)]),
  };
}

test("沒有設定檔時，derive 都不能使用", () => {
  const { declarations, errors, messages } = run({ "main.mmv3": `${prop}derive a2i = inference ax-2;` });
  const { kind, name, ok, statement } = declarations.at(-1)!;
  assert.deepEqual([kind, name, ok, statement], ["theorem", "a2i", false, undefined]);
  assert.deepEqual(errors, [["main.mmv3", "MACRO_DISABLED", "inference"]]);
  assert.match(messages[0]!, /not enabled/);
});

test("引用沒通過的 derive，訊息和一般的定理相同", () => {
  const use = "theorem t() {} = ph: by { qed: x[..]; }";
  const { errors, messages } = run({
    "book.mmv3": 'include "./base.mmv3", "./a.mmv3", "./b.mmv3";',
    "base.mmv3": prop,
    "a.mmv3": use,
    "b.mmv3": `derive x = inference ax-1; ${use}`,
  }, "book.mmv3");
  assert.deepEqual(errors, [["a.mmv3", "UNKNOWN_STATEMENT", "x"], ["b.mmv3", "MACRO_DISABLED", "inference"], ["b.mmv3", "UNKNOWN_STATEMENT", "x"]]);
  assert.match(messages[0]!, /cannot be used before its declaration in "b\.mmv3"/);
  assert.match(messages[2]!, /has errors and cannot be used/);
});

test("說明文字可以引用沒通過的 derive", () => {
  const { inlines, errors } = run({ "main.mmv3.md": "`@x` `@y`\n\n```mmv3\nderive x = inference ax-1;\n```\n" }, "main.mmv3.md");
  assert.deepEqual(errors, [["main.mmv3.md", "UNKNOWN_STATEMENT", "y"], ["main.mmv3.md", "MACRO_DISABLED", "inference"]]);
  const [x] = inlines;
  assert.ok(x?.kind === "cite");
  assert.deepEqual([x.statement?.name, x.statement?.ok, x.statement?.statement], ["x", false, undefined]);
});

test("寫到一半的 derive 只回報語法錯誤", () => {
  assert.deepEqual(run({ "main.mmv3": "derive x = inference\naxiom" }).errors.map(([, code]) => code), ["SYNTAX_ERROR", "SYNTAX_ERROR"]);
});

const settings = {
  inference: { imp: "imp", mp: "ax-mp" },
  deduction: { imp: "imp", syl: "syl", variables: ["ph", "ps", "ch", "th"] },
};

// prop.mmv3 加上 syl 和需要的公理
const book = `${prop}
var wff th() = "t"; var setvar x() = "x"; wff neg(wff) = "-$0"; wff eq(setvar, setvar) = "$0=$1";
axiom con4() {} = imp (imp (neg ph) (neg ps)) (imp ps ph);
axiom ax-5(x ph) {} = imp ph (all x ph);
derive a2i = inference ax-2;
theorem syl() { imp ph ps, imp ps ch } = imp ph ch: by { 0: a1i[ps: ph] !1; 1: a2i @0; qed: ax-mp !0 @1; }
`;

/** 在 book 後面接上 source，回傳 source 裡每個宣告的敘述和每個錯誤。 */
function derive(source: string, macros: object = settings, available?: readonly Macro[]) {
  const { result, errors, messages } = run({ "main.mmv3": book + source }, "main.mmv3", macros, available);
  const statements = toJson(result).declarations.filter(({ range }) => range.from >= book.length).map(({ name, ok, statement }) => {
    if (!statement) return [name, ok];
    const { dvars, hyps, concl } = statement;
    return [name, ok, dvars.map((group) => group.map(({ text }) => text).join(" ")).join(", "), hyps.map((hyp) => hyp?.text), concl?.text];
  });
  return { result, statements, errors: errors.map(([, ...error]) => error), messages };
}

test("inference 和 deduction 產生的敘述", () => {
  const { statements, errors } = derive(`
    derive a1i2 = inference ax-1;
    derive con4i = inference con4;
    derive con4d = deduction con4;
    derive a1d = deduction ax-1;
    derive a2d = deduction ax-2;
    derive ax5i = inference ax-5;
    derive ax5d = deduction ax-5;`);
  assert.deepEqual(errors, []);
  assert.deepEqual(statements, [
    ["a1i2", true, "", ["ph"], "imp ps ph"],
    ["con4i", true, "", ["imp (neg ph) (neg ps)"], "imp ps ph"],
    ["con4d", true, "", ["imp ph (imp (neg ps) (neg ch))"], "imp ph (imp ch ps)"],
    ["a1d", true, "", ["imp ph ps"], "imp ph (imp ch ps)"],
    ["a2d", true, "", ["imp ph (imp ps (imp ch th))"], "imp ph (imp (imp ps ch) (imp ps th))"],
    ["ax5i", true, "x ph", ["ph"], "all x ph"],
    ["ax5d", true, "x ps", ["imp ph ps"], "imp ph (all x ps)"],
  ]);
});

test("inference 保留來源的 hypotheses，把前項加在最後", () => {
  const { statements, errors } = derive(`
    axiom two(x ph) { ph, all x ps } = imp ch (imp th ph);
    derive twoi = inference two;
    derive twoii = inference twoi;
    derive a2ii = inference a2i;
    axiom same() { ph } = imp ph ps;
    derive samei = inference same;`);
  assert.deepEqual(errors, []);
  assert.deepEqual(statements, [
    ["two", true, "x ph", ["ph", "all x ps"], "imp ch (imp th ph)"],
    ["twoi", true, "x ph", ["ph", "all x ps", "ch"], "imp th ph"],
    ["twoii", true, "x ph", ["ph", "all x ps", "ch", "th"], "ph"],
    ["a2ii", true, "", ["imp ph (imp ps ch)", "imp ph ps"], "imp ph ch"],
    ["same", true, "", ["ph"], "imp ph ps"],
    ["samei", true, "", ["ph", "ph"], "ps"],
  ]);
});

test("產生的定理和手寫的一樣可以引用，distinct variables 也有效", () => {
  const { errors } = derive(`derive ax5i = inference ax-5;
    theorem good(x ps) { ps } = all x ps: by { qed: ax5i[..] !0; }
    theorem bad() { ps } = all x ps: by { qed: ax5i[..] !0; }`);
  assert.deepEqual(errors, [["DVAR_VIOLATION", "qed: ax5i[..] !0;"]]);
});

test("宣告的內容和手寫的定理相同，另外註明由什麼產生", () => {
  const { result } = derive(`derive con4d = deduction con4;
    theorem same() { imp ph (imp (neg ps) (neg ch)) } = imp ph (imp ch ps): by { 0: con4[ph: ps, ps: ch]; qed: syl !0 @0; }`);
  const [made, written] = toJson(result).declarations.slice(-2).map(({ kind, range, statement }) =>
    ({ kind, range, statement: { ...statement, proof: statement!.proof.map(({ range, ...line }) => line) }, ranges: statement!.proof.map(({ range }) => range) }));
  assert.deepEqual([made!.kind, made!.statement], [written!.kind, written!.statement]);
  // 產生的行沒有自己的位置
  assert.deepEqual(made!.ranges, [made!.range, made!.range]);

  const { derived } = result.declarations.at(-2)!;
  assert.deepEqual(derived, { macro: "deduction", sources: ["con4"] });
  assert.deepEqual(toJson(result).declarations.at(-2)!.derived, derived);
  assert.equal(toJson(result).declarations.find(({ name }) => name === "syl")!.derived, undefined);
});

test("來源不能使用時，標在來源", () => {
  const cases: [source: string, marked: string, message: RegExp][] = [
    ["derive t = inference ax-mp;", "ax-mp", /^inference: "ax-mp" must be an implication.*found "ps"/],
    ["derive t = deduction ax-mp;", "ax-mp", /^deduction: "ax-mp" must not have hypotheses$/],
    ["derive t = deduction a2i;", "a2i", /^deduction: "a2i" must not have hypotheses$/],
    ["axiom a() {} = ph; derive t = inference a;", "a", /must be an implication.*found "ph"/],
    ["axiom a() {} = neg (imp ph ps); derive t = deduction a;", "a", /found "neg"/],
    ["derive t = inference;", "inference", /expected 1 source, but 0 given/],
    ["derive t = inference ax-1 ax-2;", "ax-1 ax-2", /but 2 given/],
    ["axiom a() {} = imp ph th; derive t = deduction a;", "a", /"a" uses "th", the last of "variables"/],
  ];
  for (const [source, marked, message] of cases) {
    const { errors, messages, statements } = derive(source);
    assert.deepEqual(errors, [["MACRO_FAILED", marked]], source);
    assert.match(messages[0]!, message);
    assert.deepEqual(statements.at(-1), ["t", false]);
  }
  assert.deepEqual(derive("derive t = inference nope;").errors, [["UNKNOWN_STATEMENT", "nope"]]);
});

test("名稱重複時，標在名稱", () => {
  for (const [first, second] of [["axiom t() {} = ph;", "derive t = inference ax-1;"], ["derive t = inference ax-1;", "axiom t() {} = ph;"]]) {
    const { errors, messages, statements } = derive(`${first}\n${second}`);
    assert.deepEqual(errors, [["DUPLICATE_NAME", "t"]]);
    assert.equal(messages[0], '"t" is already declared');
    assert.deepEqual(statements.map(([, ok]) => ok), [true, false]);
  }
});

test("需要的定理還沒有宣告時，標在整個 derive，仍然有敘述", () => {
  const source = "derive con4d = deduction ax-1;";
  const { declarations, errors, messages } = run({ "main.mmv3": `${prop}var wff th() = "t"; ${source}` }, "main.mmv3", settings);
  assert.deepEqual(errors, [["main.mmv3", "UNKNOWN_STATEMENT", source]]);
  assert.equal(messages[0], 'deduction: unknown statement "syl"');
  const { ok, statement } = declarations.at(-1)!;
  assert.deepEqual([ok, statement?.hyps.length, statement?.proof], [false, 1, []]);
});

test("來源和 macro 用到的名稱都要在看得到的檔案", () => {
  // use 檢查時 lib 已經載入，但是沒有 import 它
  const { errors, messages } = run({
    "main.mmv3": 'import "./lib.mmv3", "./use.mmv3";',
    "lib.mmv3": 'import "./base.mmv3"; axiom ax-mp() {} = ph; axiom syl() {} = ph; axiom ax-1() {} = ph;',
    "use.mmv3": 'import "./base.mmv3"; derive t = inference ax-3; derive u = inference ax-1; derive v = deduction ax-3;',
    "base.mmv3": 'type wff #000000; var wff ph() = "p"; var wff ps() = "q"; wff imp(wff, wff) = "$0$1"; axiom ax-3() {} = imp ph ph;',
  }, "main.mmv3", settings);
  assert.deepEqual(errors.map(([, ...error]) => error), [
    ["UNKNOWN_STATEMENT", "derive t = inference ax-3;"], ["UNKNOWN_STATEMENT", "ax-1"], ["UNKNOWN_STATEMENT", "derive v = deduction ax-3;"],
  ]);
  for (const message of messages) assert.match(message, /declared in "lib\.mmv3", which this file does not import/);
});

test("設定裡的名稱寫錯時，錯誤出現在 derive", () => {
  const wrong = derive("derive t = inference ax-1;", { ...settings, inference: { imp: "imp", mp: "nope" } });
  assert.deepEqual(wrong.errors.at(-1), ["UNKNOWN_STATEMENT", "derive t = inference ax-1;"]);
  const variables = (...variables: string[]) =>
    derive("derive t = deduction ax-1;", { ...settings, deduction: { imp: "imp", syl: "syl", variables } }).errors;
  assert.deepEqual(variables("ph", "ps", "nope"), [["UNKNOWN_SYMBOL", "derive t = deduction ax-1;"]]);
  assert.deepEqual(variables("ph", "ps", "imp"), [["TERM_ARITY", "derive t = deduction ax-1;"]]);
  assert.deepEqual(variables("ph", "ps", "x"), [["SUBST_TYPE", "derive t = deduction ax-1;"]]);
  assert.deepEqual(variables("x", "ch", "th"), [["TERM_TYPE", "derive t = deduction ax-1;"]]);
  // 用不到的變數不用宣告
  assert.deepEqual(variables("ph", "ps", "ch", "nope"), []);
});

test("內建的 macro 的設定", () => {
  const messages = (macro: Macro, ...values: unknown[]) => values.map((json) => {
    const result = macro.readSettings(json);
    return result.ok ? "ok" : result.message;
  });
  assert.deepEqual(messages(inference, { imp: "imp", mp: "ax-mp" }, {}, { imp: "imp", mp: 1 }, { imp: "imp", mp: "mp", syl: "syl" }, null, [], "x"), [
    "ok", '"imp" must be a name', '"mp" must be a name', 'unknown setting "syl"', ...Array(3).fill('expected an object with "imp", "mp"'),
  ]);
  const names = { imp: "imp", syl: "syl" };
  const list = '"variables" must be a list of names';
  assert.deepEqual(messages(deduction, { ...names, variables: ["ph"] }, names, { ...names, variables: [] }, { ...names, variables: ["ph", 1] },
    { ...names, variables: "ph" }, { ...names, variables: ["ph", "ph"] }, { variables: ["ph"] }, { ...names, variables: ["ph"], mp: "mp" }, null), [
    "ok", list, list, list, list, '"variables" must not contain the same name twice', '"imp" must be a name', 'unknown setting "mp"',
    'expected an object with "imp", "syl", "variables"',
  ]);
});

/** 用一個只有 derive 的 macro 執行，它的來源是 ax-1。 */
function custom(body: (source: SourceTheorem, context: MacroContext) => DerivedTheorem, source = "ax-1") {
  const macro: Macro = { name: "my.macro", readSettings: () => ({ ok: true, value: undefined }), derive: ([source], _, context) => body(source!, context) };
  // 前後的宣告都不受影響
  const { errors, messages, statements } = derive(`derive t = my.macro ${source}; derive after = inference ax-1;`, { ...settings, "my.macro": {} }, [...builtinMacros, macro]);
  assert.deepEqual(statements.at(-1)!.slice(0, 2), ["after", true]);
  return { errors, messages, statement: statements[0]! };
}
const whole = "derive t = my.macro ax-1;";

test("Macro 寫錯時，只有那個 derive 不通過", () => {
  const line = (cite: string, ...args: string[]) => ({ name: "qed", cite, args });
  type Case = [string, Parameters<typeof custom>[0], code: string, marked: string, message: RegExp];
  const cases: Case[] = [
    ["丟出例外", () => { throw new Error("oops"); }, "MACRO_FAILED", "ax-1", /^my\.macro: unexpected error: oops$/],
    ["丟出的不是 Error", () => { throw "oops"; }, "MACRO_FAILED", "ax-1", /unexpected error: oops/],
    ["太深的遞迴", function deep(...args): DerivedTheorem { return deep(...args); }, "MACRO_FAILED", "ax-1", /unexpected error/],
    ["沒有回傳", () => undefined as never, "MACRO_FAILED", "ax-1", /unexpected error/],
    ["錯的結論", ({ concl }, { app }) => ({ hyps: [concl], concl: app("ph"), proof: [line("ax-1")] }), "CONCLUSION_MISMATCH", whole, /the proof shows "imp ph \(imp ps ph\)", but the theorem states "ph"/],
    ["錯的 arg", ({ concl }, { app }) => ({ hyps: [app("ph")], concl, proof: [line("ax-mp", "!0", "!0")] }), "ARG_MISMATCH", whole, /does not match/],
    ["沒有證明", ({ concl }) => ({ hyps: [], concl, proof: [] }), "QED_MISSING", whole, /qed/],
    ...["a b", "by", "..", "", " 0", "0//"].map((name): Case =>
      ["不能寫在原始碼裡的名稱", ({ concl }) => ({ hyps: [], concl, proof: [{ ...line("ax-1"), name }, line("ax-1")] }), "MACRO_FAILED", "ax-1", /cannot be the name of a proof line$/]),
    ["自己組出來的 term", ({ concl }) => ({ hyps: [{ ...concl }], concl, proof: [line("ax-1")] }), "MACRO_FAILED", "ax-1", /made by the context/],
    ["substitution 裡自己組出來的 term", ({ concl }) => ({ hyps: [], concl, proof: [{ ...line("ax-1"), subst: new Map([["ph", { ...concl }]]) }] }), "MACRO_FAILED", "ax-1", /made by the context/],
    ["型別不對", ({ concl }, { app }) => ({ hyps: [], concl, proof: [{ ...line("ax-1"), subst: new Map([["ph", app("x")]]) }] }), "SUBST_TYPE", whole, /^my\.macro: "ph" must be wff, but this is setvar$/],
    ["參數的數量不對", (_, { app }) => ({ hyps: [], concl: app("imp"), proof: [] }), "TERM_ARITY", whole, /"imp" takes 2 argument\(s\), but 0 given/],
    ["接住自己的錯誤再繼續", ({ concl }, { app }) => {
      try { app("nope"); } catch { /* 錯誤已經回報 */ }
      return { hyps: [], concl, proof: [line("ax-1")] };
    }, "UNKNOWN_SYMBOL", whole, /unknown symbol "nope"/],
  ];
  for (const [name, macro, code, marked, message] of cases) {
    const { errors, messages, statement } = custom(macro);
    assert.deepEqual(errors, [[code, marked]], name);
    assert.match(messages[0]!, message, name);
    assert.equal(statement[1], false, name);
  }
});

test("漏掉 distinct variables 沒有辦法通過", () => {
  // 把 x 和含有 x 的 term 代入 ax-5，怎麼宣告都不成立
  const { errors, messages } = custom(({ concl }, { app, substitute }) => {
    const subst = new Map([["ph", app("eq", app("x"), app("x"))]]);
    return { hyps: [], concl: substitute(concl, subst), proof: [{ name: "qed", cite: "ax-5", subst, args: [] }] };
  }, "ax-5");
  assert.deepEqual(errors, [["DVAR_VIOLATION", "derive t = my.macro ax-5;"]]);
  assert.match(messages[0]!, /both contain "x"/);
});
