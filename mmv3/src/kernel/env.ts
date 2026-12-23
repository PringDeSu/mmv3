import { fail, ok, type Result } from "./error.ts";
import { TermStore, unionVars, type Subst, type Sym, type Term, type Type } from "./term.ts";
import { checkProof, type Statement, type Step, type Thm } from "./verify.ts";

/** 只能新增的 environment。任何一個 add* 失敗時，Env 都維持原狀。 */
export class Env {
  #types: Map<string, Type> = new Map();
  #symbols: Map<string, Sym> = new Map();
  #statements: Map<string, Thm> = new Map();
  #terms: TermStore = new TermStore();

  findType(name: string): Type | undefined {
    return this.#types.get(name);
  }

  findSymbol(name: string): Sym | undefined {
    return this.#symbols.get(name);
  }

  findStatement(name: string): Thm | undefined {
    return this.#statements.get(name);
  }

  addType(name: string): Result<Type> {
    if (this.#types.has(name)) return fail({ code: "DUPLICATE_NAME", name });
    const type: Type = Object.freeze({ name });
    this.#types.set(name, type);
    return ok(type);
  }

  addSymbol(name: string, type: Type, params: readonly Type[], isVar: boolean): Result<Sym> {
    if (this.#symbols.has(name)) return fail({ code: "DUPLICATE_NAME", name });
    if (![type, ...params].every((t) => this.#types.get(t.name) === t)) return fail({ code: "FOREIGN_OBJECT" });
    if (isVar && params.length !== 0) return fail({ code: "VAR_WITH_PARAMS", name });
    const sym: Sym = Object.freeze({
      id: this.#symbols.size,
      name,
      type,
      params: Object.freeze([...params]),
      isVar,
    });
    this.#symbols.set(name, sym);
    return ok(sym);
  }

  mkTerm(sym: Sym, children: readonly Term[]): Result<Term> {
    if (!this.#ownsSym(sym)) return fail({ code: "FOREIGN_OBJECT" });
    return this.#terms.make(sym, children);
  }

  /** 給外層計算 proof 的中間結果用；addTheorem 仍會自己重算一次。 */
  substitute(term: Term, subst: Subst): Result<Term> {
    if (!this.#terms.owns(term)) return fail({ code: "FOREIGN_OBJECT" });
    const error = this.#terms.checkSubst(term.vars, subst);
    return error ? fail(error) : ok(this.#terms.substitution(subst)(term));
  }

  addAxiom(name: string, statement: Statement): Result<Thm> {
    const thm = this.#prepare(name, statement, true);
    if (thm.ok) this.#statements.set(name, thm.value);
    return thm;
  }

  addTheorem(name: string, statement: Statement, proof: readonly Step[]): Result<Thm> {
    const thm = this.#prepare(name, statement, false);
    if (!thm.ok) return thm;
    const error = checkProof(thm.value, proof, (cite) => this.#statements.get(cite), this.#terms);
    if (error) return fail(error);
    this.#statements.set(name, thm.value);
    return thm;
  }

  #ownsSym(sym: Sym): boolean {
    return this.#symbols.get(sym.name) === sym;
  }

  // 檢查 statement 本身是否合法，並複製一份，之後呼叫者改動輸入也不會影響 Env。
  #prepare(name: string, { hyps, concl, dvars }: Statement, isAxiom: boolean): Result<Thm> {
    if (this.#statements.has(name)) return fail({ code: "DUPLICATE_NAME", name });
    if (![...hyps, concl].every((term) => this.#terms.owns(term))) return fail({ code: "FOREIGN_OBJECT" });
    for (const [a, b] of dvars) {
      for (const sym of [a, b]) {
        if (!this.#ownsSym(sym)) return fail({ code: "FOREIGN_OBJECT" });
        if (!sym.isVar) return fail({ code: "DVAR_NOT_VAR", sym });
      }
      if (a === b) return fail({ code: "DVAR_SAME", sym: a });
    }
    const vars = unionVars([...hyps, concl]);
    return ok(Object.freeze({
      name,
      hyps: Object.freeze([...hyps]),
      concl,
      // 沒出現在 statement 裡的變數是 dummy，本來就和所有變數 distinct，不需要記
      dvars: Object.freeze(dvars
        .filter(([a, b]) => vars.includes(a) && vars.includes(b))
        .map(([a, b]) => Object.freeze([a, b] as const))),
      vars,
      isAxiom,
    }));
  }
}
