import assert from "node:assert/strict";
import { test } from "node:test";
import { errorOf, setup, unwrap } from "./helper.ts";

test("相同的 term 是同一個物件", () => {
  const { t } = setup();
  assert.equal(t("imp ph imp ps ph"), t("imp ph imp ps ph"));
  assert.notEqual(t("imp ph ps"), t("imp ps ph"));
  assert.notEqual(t("imp ph ps"), t("imp ph ch"));
});

test("vars 收集所有變數且不重複", () => {
  const { t, sym } = setup();
  assert.deepEqual(new Set(t("imp all x ph imp ps ph").vars), new Set([sym("x"), sym("ph"), sym("ps")]));
  assert.equal(t("imp all x ph imp ps ph").vars.length, 3);
});

test("mkTerm 檢查參數數量與型別", () => {
  const { env, sym, t } = setup();
  assert.equal(errorOf(env.mkTerm(sym("imp"), [t("ph")])).code, "TERM_ARITY");
  assert.equal(errorOf(env.mkTerm(sym("ph"), [t("ph")])).code, "TERM_ARITY");
  const error = errorOf(env.mkTerm(sym("all"), [t("ph"), t("ph")]));
  assert.ok(error.code === "TERM_TYPE");
  assert.equal(error.index, 0);
});

test("宣告：重複名稱、帶參數的變數", () => {
  const { env, wff } = setup();
  assert.equal(errorOf(env.addType("wff")).code, "DUPLICATE_NAME");
  assert.equal(errorOf(env.addSymbol("imp", wff, [], false)).code, "DUPLICATE_NAME");
  assert.equal(errorOf(env.addSymbol("f", wff, [wff], true)).code, "VAR_WITH_PARAMS");
  assert.equal(env.findSymbol("f"), undefined);
});

test("不接受其他 Env 或手工偽造的物件", () => {
  const a = setup();
  const b = setup();
  assert.equal(errorOf(a.env.addSymbol("f", b.wff, [], false)).code, "FOREIGN_OBJECT");
  assert.equal(errorOf(a.env.mkTerm(b.sym("ph"), [])).code, "FOREIGN_OBJECT");
  assert.equal(errorOf(a.env.mkTerm(a.sym("imp"), [a.t("ph"), b.t("ph")])).code, "FOREIGN_OBJECT");
  assert.equal(errorOf(a.env.addAxiom("s", b.st([], "ph"))).code, "FOREIGN_OBJECT");
  assert.equal(errorOf(a.env.addAxiom("s", { hyps: [], concl: { ...a.t("ph") }, dvars: [] })).code, "FOREIGN_OBJECT");
});

test("呼叫者事後改動輸入不影響 Env", () => {
  const { env, sym, t } = setup();
  const children = [t("ph"), t("ps")];
  const term = unwrap(env.mkTerm(sym("imp"), children));
  children[0] = t("ch");
  assert.equal(term.children[0], t("ph"));

  const hyps = [t("ph")];
  const thm = unwrap(env.addAxiom("s", { hyps, concl: t("ps"), dvars: [] }));
  hyps.pop();
  assert.equal(thm.hyps.length, 1);
});
