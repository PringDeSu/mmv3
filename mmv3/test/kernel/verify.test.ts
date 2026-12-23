import assert from "node:assert/strict";
import { test } from "node:test";
import type { Term } from "../../src/kernel/index.ts";
import { errorOf, setup, unwrap } from "./helper.ts";

test("接受 id 與 a1i", () => {
  const { env, st, step, addId } = setup();
  assert.equal(unwrap(addId()).isAxiom, false);
  unwrap(env.addTheorem("a1i", st(["ph"], "imp ps ph"), [
    step("ax-1", { ph: "ph", ps: "ps" }),
    step("ax-mp", { ph: "ph", ps: "imp ps ph" }, [0, 1]),
  ]));
});

test("可以引用已證明的定理", () => {
  const { env, st, step, addId } = setup();
  unwrap(addId());
  unwrap(env.addTheorem("id2", st([], "imp ch ch"), [step("id", { ph: "ch" })]));
});

test("任何型別的 term 都可以是結論", () => {
  const { env, st, step } = setup();
  unwrap(env.addAxiom("ax-x", st([], "x")));
  unwrap(env.addTheorem("y", st([], "y"), [step("ax-x", { x: "y" })]));
});

// 舊核心比對時跳過第一個 child，因此能證出任意命題
test("結論的第一個 child 不同要拒絕", () => {
  const { env, st, step, t, addId } = setup();
  unwrap(addId());
  const error = errorOf(env.addTheorem("bad", st([], "imp ps ph"), [step("id", { ph: "ph" })]));
  assert.ok(error.code === "CONCLUSION_MISMATCH");
  assert.equal(error.expected, t("imp ps ph"));
  assert.equal(error.actual, t("imp ph ph"));
  assert.equal(env.findStatement("bad"), undefined);
});

test("hypothesis 的第一個 child 不同要拒絕", () => {
  const { env, st, step } = setup();
  const error = errorOf(env.addTheorem("bad", st(["ph", "imp ch ps"], "ps"), [
    step("ax-mp", { ph: "ph", ps: "ps" }, [0, 1]),
  ]));
  assert.ok(error.code === "ARG_MISMATCH");
  assert.deepEqual([error.step, error.index], [0, 1]);
});

test("把 wff 代入 setvar 要拒絕", () => {
  const { env, st, step, t, sym } = setup();
  const error = errorOf(env.addTheorem("bad", st(["ph"], "all x ph"), [
    { cite: "ax-gen", subst: new Map([[sym("x"), t("ph")], [sym("ph"), t("ph")]]), args: [0] },
  ]));
  assert.equal(error.code, "SUBST_TYPE");
  unwrap(env.addTheorem("good", st(["ph"], "all y ph"), [step("ax-gen", { x: "y", ph: "ph" }, [0])]));
});

test("漏寫 substitution 要拒絕，而不是 crash", () => {
  const { env, st, step, sym } = setup();
  const error = errorOf(env.addTheorem("bad", st([], "imp ph imp ps ph"), [step("ax-1", { ph: "ph" })]));
  assert.ok(error.code === "SUBST_MISSING");
  assert.equal(error.variable, sym("ps"));
});

test("substitution 用到其他 Env 的 term 要拒絕", () => {
  const { env, st, sym, t } = setup();
  const other = setup();
  const subst = new Map([[sym("ph"), t("ph")], [sym("ps"), other.t("ps")]]);
  assert.equal(errorOf(env.addTheorem("bad", st([], "imp ph imp ps ph"), [{ cite: "ax-1", subst, args: [] }])).code, "SUBST_FOREIGN");
});

test("substitution 是同時進行的", () => {
  const { env, st, step } = setup();
  unwrap(env.addTheorem("swap", st([], "imp ps imp ph ps"), [step("ax-1", { ph: "ps", ps: "ph" })]));
});

test("引用不存在的 statement、自己、或沒通過的定理", () => {
  const { env, st, step } = setup();
  const code = (name: string, cite: string) =>
    errorOf(env.addTheorem(name, st([], "ph"), [step(cite, { ph: "ph" })])).code;
  assert.equal(code("a", "nope"), "UNKNOWN_STATEMENT");
  assert.equal(code("b", "b"), "UNKNOWN_STATEMENT");
  assert.equal(code("c", "a"), "UNKNOWN_STATEMENT");
});

test("args 數量錯誤、指向自己或後面、不是合法的 index", () => {
  const { env, st, step } = setup();
  const code = (args: number[]) =>
    errorOf(env.addTheorem("bad", st(["ph", "imp ph ps"], "ps"), [step("ax-mp", { ph: "ph", ps: "ps" }, args)])).code;
  assert.equal(code([0]), "ARG_COUNT");
  assert.equal(code([0, 1, 1]), "ARG_COUNT");
  for (const arg of [2, 3, -1, 0.5, NaN]) assert.equal(code([0, arg]), "ARG_UNKNOWN");
});

test("空的 proof 與重複的 statement 名稱", () => {
  const { env, st, step } = setup();
  assert.equal(errorOf(env.addTheorem("bad", st(["ph"], "ph"), [])).code, "EMPTY_PROOF");
  assert.equal(errorOf(env.addTheorem("ax-1", st([], "imp ph imp ps ph"), [step("ax-1", { ph: "ph", ps: "ps" })])).code, "DUPLICATE_NAME");
});

test("中間步驟有錯，即使最後一步正確也要拒絕", () => {
  const { env, st, step } = setup();
  const error = errorOf(env.addTheorem("bad", st([], "imp ph imp ps ph"), [
    step("ax-1", { ph: "ph" }),
    step("ax-1", { ph: "ph", ps: "ps" }),
  ]));
  assert.ok("step" in error);
  assert.equal(error.step, 0);
});

test("distinct variables", () => {
  const { env, st, step, addId } = setup();
  unwrap(addId());
  unwrap(env.addAxiom("ax-5", st([], "imp ph all x ph", [["x", "ph"]])));
  const cite = (name: string, x: string, ph: string, dvars: [string, string][]) =>
    env.addTheorem(name, st([], `imp ${ph} all ${x} ${ph}`, dvars), [step("ax-5", { x, ph })]);

  // 同一個變數、或沒有宣告 distinct
  assert.equal(errorOf(cite("a", "x", "eq x y", [["x", "y"]])).code, "DVAR_VIOLATION");
  assert.equal(errorOf(cite("b", "x", "ph", [])).code, "DVAR_VIOLATION");
  // 每一對都要宣告
  assert.equal(errorOf(cite("c", "x", "eq y z", [["x", "y"]])).code, "DVAR_VIOLATION");
  unwrap(cite("d", "x", "eq y z", [["x", "y"], ["z", "x"]]));
});

test("dummy variable 和其他變數 distinct，但和自己不 distinct", () => {
  const { env, st, step } = setup();
  unwrap(env.addAxiom("ax-d", st([], "eq x y", [["x", "y"]])));
  unwrap(env.addAxiom("drop", st(["eq x y"], "ph")));
  const prove = (name: string, concl: string, x: string, y: string) =>
    env.addTheorem(name, st([], concl), [
      step("ax-d", { x, y }),
      step("drop", { x, y, ph: concl }, [0]),
    ]);
  unwrap(prove("both-dummy", "ph", "x", "y"));
  unwrap(prove("right-dummy", "eq x x", "x", "y"));
  unwrap(prove("left-dummy", "eq y y", "x", "y"));
  assert.equal(errorOf(prove("same-dummy", "ph", "x", "x")).code, "DVAR_VIOLATION");
  assert.equal(errorOf(prove("no-dummy", "eq x y", "x", "y")).code, "DVAR_VIOLATION");
});

test("dvars 宣告本身要合法", () => {
  const { env, st } = setup();
  assert.equal(errorOf(env.addAxiom("a", st([], "eq x y", [["x", "x"]]))).code, "DVAR_SAME");
  assert.equal(errorOf(env.addAxiom("a", st([], "eq x y", [["x", "imp"]]))).code, "DVAR_NOT_VAR");
  const foreign = setup().sym("y");
  assert.equal(errorOf(env.addAxiom("a", { ...st([], "eq x y"), dvars: [[foreign, foreign]] })).code, "FOREIGN_OBJECT");
  // 沒出現在 statement 裡的變數不必記
  assert.equal(unwrap(env.addAxiom("a", st([], "eq x y", [["x", "y"], ["x", "z"]]))).dvars.length, 1);
});

// 舊核心在這裡每多一步就慢一倍
test("每步長度加倍的證明仍是線性時間", { timeout: 5000 }, () => {
  const { env, st, sym, t } = setup();
  unwrap(env.addAxiom("p", st([], "ph")));
  unwrap(env.addAxiom("dbl", st(["ph"], "imp ph ph")));
  let term = t("ph");
  const proof = [{ cite: "p", subst: new Map([[sym("ph"), term]]), args: [] as number[] }];
  for (let i = 0; i < 2000; i++) {
    proof.push({ cite: "dbl", subst: new Map([[sym("ph"), term]]), args: [i] });
    term = unwrap(env.mkTerm(sym("imp"), [term, term]));
  }
  unwrap(env.addTheorem("big", { hyps: [], concl: term, dvars: [] }, proof));
});

test("很深的 term 不會 stack overflow", { timeout: 5000 }, () => {
  const { env, sym, t } = setup();
  const deep = (leaf: Term) => {
    let term = leaf;
    for (let i = 0; i < 100_000; i++) term = unwrap(env.mkTerm(sym("imp"), [t("ps"), term]));
    return term;
  };
  unwrap(env.addAxiom("deep", { hyps: [], concl: deep(t("ph")), dvars: [] }));
  unwrap(env.addTheorem("deep2", { hyps: [], concl: deep(t("ch")), dvars: [] }, [
    { cite: "deep", subst: new Map([[sym("ph"), t("ch")], [sym("ps"), t("ps")]]), args: [] },
  ]));
});
