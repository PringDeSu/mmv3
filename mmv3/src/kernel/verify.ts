import type { KernelError, StepError } from "./error.ts";
import type { Subst, Sym, Term, TermStore } from "./term.ts";

export interface Statement {
  readonly hyps: readonly Term[];
  readonly concl: Term;
  readonly dvars: readonly (readonly [Sym, Sym])[];
}

// 已經進入 Env 的 statement。公理和定理的差別只有 isAxiom。
export interface Thm extends Statement {
  readonly name: string;
  readonly vars: readonly Sym[];      // 出現在 hyps 或 concl 的變數；dvars 只會包含這些變數
  readonly isAxiom: boolean;
}

export interface Step {
  readonly cite: string;
  readonly subst: Subst;              // 必須涵蓋被引用者的所有變數，kernel 不做推導
  readonly args: readonly number[];   // 0 .. hyps.length-1 是 hypothesis，之後依序是前面的步驟
}

/** 檢查 proof 是否證明了 thm。沒有問題時回傳 undefined。規則見 docs/kernel.md。 */
export function checkProof(
  thm: Thm,
  proof: readonly Step[],
  find: (name: string) => Thm | undefined,
  terms: TermStore,
): KernelError | undefined {
  const isDistinct = distinctness(thm);
  const facts: Term[] = [...thm.hyps];

  const checkStep = ({ cite, subst, args }: Step): StepError | undefined => {
    // 1. 被引用的 statement 已經在 Env 裡
    const cited = find(cite);
    if (!cited) return { code: "UNKNOWN_STATEMENT", name: cite };

    // 2. σ 涵蓋所有變數，且型別相符
    for (const variable of cited.vars) {
      const term = subst.get(variable);
      if (!term) return { code: "SUBST_MISSING", variable };
      if (!terms.owns(term)) return { code: "SUBST_FOREIGN", variable };
      if (term.sym.type !== variable.type) {
        return { code: "SUBST_TYPE", variable, expected: variable.type, actual: term.sym.type };
      }
    }
    const apply = terms.substitution(subst);

    // 3. 代入後的 hypotheses 等於 args 指到的 facts
    if (args.length !== cited.hyps.length) {
      return { code: "ARG_COUNT", expected: cited.hyps.length, actual: args.length };
    }
    for (const [index, hyp] of cited.hyps.entries()) {
      const arg = args[index]!;
      const actual = facts[arg];
      if (!actual) return { code: "ARG_UNKNOWN", index, arg };
      const expected = apply(hyp);
      if (expected !== actual) return { code: "ARG_MISMATCH", index, expected, actual };
    }

    // 4. distinct variables
    for (const pair of cited.dvars) {
      for (const a of subst.get(pair[0])!.vars) {
        for (const b of subst.get(pair[1])!.vars) {
          if (!isDistinct(a, b)) return { code: "DVAR_VIOLATION", pair, found: [a, b] };
        }
      }
    }

    // 5. 得到結論
    facts.push(apply(cited.concl));
    return undefined;
  };

  for (const [step, content] of proof.entries()) {
    const error = checkStep(content);
    if (error) return { step, ...error };
  }
  if (proof.length === 0) return { code: "EMPTY_PROOF" };
  const actual = facts[facts.length - 1]!;
  if (actual !== thm.concl) return { code: "CONCLUSION_MISMATCH", expected: thm.concl, actual };
  return undefined;
}

// dummy variable（沒出現在 thm 裡的變數）和其他所有變數都 distinct。
function distinctness(thm: Thm): (a: Sym, b: Sym) => boolean {
  const vars = new Set(thm.vars);
  const declared: Map<Sym, Set<Sym>> = new Map(thm.vars.map((v) => [v, new Set()]));
  for (const [a, b] of thm.dvars) {
    declared.get(a)!.add(b);
    declared.get(b)!.add(a);
  }
  return (a, b) => a !== b && (!vars.has(a) || !vars.has(b) || declared.get(a)!.has(b));
}
