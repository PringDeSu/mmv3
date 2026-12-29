import type { Macro, MacroContext, SourceTheorem } from "../macro.ts";

// 內建的 macro，由蘊涵的定理產生推論和演繹的形式。
// 只使用傳入的 context，不 import 核心的其他程式（只有型別），可以當作第三方 macro 的範本。

interface InferenceSettings {
  imp: string;                // 蘊涵的 symbol
  mp: string;                 // { A, A → B } = B
}

/** Γ ⊢ A → B 變成 Γ, A ⊢ B。Γ 是來源的 hypotheses，可以沒有。 */
export const inference: Macro<InferenceSettings> = {
  name: "inference",

  readSettings(json) {
    const names = readNames(json, ["imp", "mp"]);
    return typeof names === "string" ? { ok: false, message: names } : { ok: true, value: names };
  },

  derive(sources, { imp, mp }, context) {
    const source = single(sources, context);
    const { left, right } = implication(source, imp, context);
    return {
      hyps: [...source.hyps, left],
      concl: right,
      proof: [
        { name: "0", cite: source.name, args: source.hyps.map((_, index) => `!${index}`) },
        { name: "qed", cite: mp, args: [`!${source.hyps.length}`, "@0"] },
      ],
    };
  },
};

interface DeductionSettings {
  imp: string;
  syl: string;                // { A → B, B → C } = A → C
  variables: string[];
}

/** ⊢ A → B 變成 φ → A' ⊢ φ → B'。A 和 B 的變數依 variables 往後移一個，空出來的第一個就是 φ。 */
export const deduction: Macro<DeductionSettings> = {
  name: "deduction",

  readSettings(json) {
    const { variables, ...rest } = isObject(json) ? json : {};
    const names = readNames(isObject(json) ? rest : json, ["imp", "syl"], ["variables"]);
    if (typeof names === "string") return { ok: false, message: names };
    if (!Array.isArray(variables) || variables.length === 0 || !variables.every((name) => typeof name === "string")) {
      return { ok: false, message: '"variables" must be a list of names' };
    }
    if (new Set(variables).size !== variables.length) return { ok: false, message: '"variables" must not contain the same name twice' };
    return { ok: true, value: { ...names, variables } };
  },

  derive(sources, { imp, syl, variables }, context) {
    const source = single(sources, context);
    if (source.hyps.length !== 0) context.fail(`"${source.name}" must not have hypotheses`);
    const { left, right } = implication(source, imp, context);
    const last = variables.at(-1)!;
    if (source.vars.some(({ name }) => name === last)) {
      context.fail(`"${source.name}" uses "${last}", the last of "variables" in the settings; add another variable after it`);
    }
    const used = variables.filter((variable) => source.vars.some(({ name }) => name === variable));
    const shift = new Map(used.map((variable) => [variable, context.app(variables[variables.indexOf(variable) + 1]!)]));
    const premise = context.app(variables[0]!);
    return {
      hyps: [context.app(imp, premise, context.substitute(left, shift))],
      concl: context.app(imp, premise, context.substitute(right, shift)),
      proof: [
        { name: "0", cite: source.name, subst: shift, args: [] },
        { name: "qed", cite: syl, args: ["!0", "@0"] },
      ],
    };
  },
};

/** 唯一的來源。 */
function single(sources: readonly SourceTheorem[], context: MacroContext): SourceTheorem {
  const [source] = sources;
  if (!source || sources.length !== 1) return context.fail(`expected 1 source, but ${sources.length} given`);
  return source;
}

/** 來源的結論，最外層必須是 left → right。 */
function implication(source: SourceTheorem, imp: string, context: MacroContext) {
  const { sym, children: [left, right] } = source.concl;
  if (sym.name !== imp || !left || !right) return context.fail(`"${source.name}" must be an implication: expected "${imp} … …", but found "${sym.name}"`);
  return { left, right };
}

/** 讀取值都是名稱的欄位。有錯時回傳原因，others 只用來說明有哪些欄位。 */
function readNames<K extends string>(json: unknown, keys: readonly K[], others: readonly string[] = []): Record<K, string> | string {
  if (!isObject(json)) return `expected an object with ${[...keys, ...others].map((key) => `"${key}"`).join(", ")}`;
  const unknown = Object.keys(json).find((key) => !keys.includes(key as K));
  if (unknown !== undefined) return `unknown setting "${unknown}"`;
  const wrong = keys.find((key) => typeof json[key] !== "string");
  if (wrong !== undefined) return `"${wrong}" must be a name`;
  return Object.fromEntries(keys.map((key) => [key, json[key]])) as Record<K, string>;
}

function isObject(json: unknown): json is Record<string, unknown> {
  return typeof json === "object" && json !== null && !Array.isArray(json);
}
