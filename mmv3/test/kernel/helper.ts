import assert from "node:assert/strict";
import { Env, type KernelError, type Result, type Statement, type Step, type Term } from "../../src/kernel/index.ts";

export function unwrap<T>(result: Result<T>): T {
  assert.ok(result.ok, result.ok ? "" : `unexpected ${result.error.code}`);
  return result.value;
}

export function errorOf(result: Result<unknown>): KernelError {
  assert.ok(!result.ok, "expected the kernel to reject this");
  return result.error;
}

/** 測試用的小型命題邏輯 + 量詞。term 用前綴字串寫，例如 "imp ph imp ps ph"。 */
export function setup() {
  const env = new Env();
  const wff = unwrap(env.addType("wff"));
  const setvar = unwrap(env.addType("setvar"));
  for (const name of ["ph", "ps", "ch"]) unwrap(env.addSymbol(name, wff, [], true));
  for (const name of ["x", "y", "z"]) unwrap(env.addSymbol(name, setvar, [], true));
  unwrap(env.addSymbol("imp", wff, [wff, wff], false));
  unwrap(env.addSymbol("all", wff, [setvar, wff], false));
  unwrap(env.addSymbol("eq", wff, [setvar, setvar], false));

  const sym = (name: string) => env.findSymbol(name) ?? assert.fail(`no symbol ${name}`);

  const t = (source: string): Term => {
    const tokens = source.split(" ");
    const next = (): Term => {
      const head = sym(tokens.shift() ?? assert.fail(`unfinished term: ${source}`));
      return unwrap(env.mkTerm(head, head.params.map(next)));
    };
    const term = next();
    assert.equal(tokens.length, 0, `trailing tokens: ${source}`);
    return term;
  };

  const st = (hyps: string[], concl: string, dvars: [string, string][] = []): Statement => ({
    hyps: hyps.map(t),
    concl: t(concl),
    dvars: dvars.map(([a, b]) => [sym(a), sym(b)] as const),
  });

  const step = (cite: string, subst: Record<string, string>, args: number[] = []): Step => ({
    cite,
    subst: new Map(Object.entries(subst).map(([name, term]) => [sym(name), t(term)])),
    args,
  });

  unwrap(env.addAxiom("ax-mp", st(["ph", "imp ph ps"], "ps")));
  unwrap(env.addAxiom("ax-1", st([], "imp ph imp ps ph")));
  unwrap(env.addAxiom("ax-2", st([], "imp imp ph imp ps ch imp imp ph ps imp ph ch")));
  unwrap(env.addAxiom("ax-gen", st(["ph"], "all x ph")));

  const addId = () => env.addTheorem("id", st([], "imp ph ph"), [
    step("ax-2", { ph: "ph", ps: "imp ph ph", ch: "ph" }),
    step("ax-1", { ph: "ph", ps: "imp ph ph" }),
    step("ax-mp", { ph: "imp ph imp imp ph ph ph", ps: "imp imp ph imp ph ph imp ph ph" }, [1, 0]),
    step("ax-1", { ph: "ph", ps: "ph" }),
    step("ax-mp", { ph: "imp ph imp ph ph", ps: "imp ph ph" }, [3, 2]),
  ]);

  return { env, wff, setvar, sym, t, st, step, addId };
}
