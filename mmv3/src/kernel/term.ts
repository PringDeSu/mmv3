import { fail, ok, type Result, type SubstError } from "./error.ts";

export interface Type {
  readonly name: string;
}

export interface Sym {
  readonly id: number;
  readonly name: string;
  readonly type: Type;
  readonly params: readonly Type[];
  readonly isVar: boolean;
}

// sentence 就是 Term，沒有另外的規格。
export interface Term {
  readonly id: number;
  readonly sym: Sym;
  readonly children: readonly Term[];
  readonly vars: readonly Sym[];      // 出現過的變數，不重複，依出現順序
}

export type Subst = ReadonlyMap<Sym, Term>;

/**
 * Term 的唯一來源。相同的 term 只會有一份（hash-consing），所以相等就是 `===`，
 * 而且重複的子樹共用同一個物件，大小不會隨著證明的長度指數成長。
 */
export class TermStore {
  #table: Map<string, Term> = new Map();
  #owned: WeakSet<Term> = new WeakSet();

  owns(term: Term): boolean {
    return this.#owned.has(term);
  }

  // 呼叫者要先確認 sym 屬於同一個 Env。
  make(sym: Sym, children: readonly Term[]): Result<Term> {
    if (children.length !== sym.params.length) {
      return fail({ code: "TERM_ARITY", sym, expected: sym.params.length, actual: children.length });
    }
    for (const [index, expected] of sym.params.entries()) {
      const child = children[index]!;
      if (!this.owns(child)) return fail({ code: "FOREIGN_OBJECT" });
      if (child.sym.type !== expected) {
        return fail({ code: "TERM_TYPE", sym, index, expected, actual: child.sym.type });
      }
    }
    return ok(this.#intern(sym, children));
  }

  /** 檢查 σ 涵蓋 vars，且型別都相符。 */
  checkSubst(vars: readonly Sym[], subst: Subst): SubstError | undefined {
    for (const variable of vars) {
      const term = subst.get(variable);
      if (!term) return { code: "SUBST_MISSING", variable };
      if (!this.owns(term)) return { code: "SUBST_FOREIGN", variable };
      if (term.sym.type !== variable.type) {
        return { code: "SUBST_TYPE", variable, expected: variable.type, actual: term.sym.type };
      }
    }
    return undefined;
  }

  /**
   * 回傳一個把 σ 套用到 term 的函式，memo 在多次呼叫之間共用。
   * 前提：term 的所有變數都通過 checkSubst，因此結果必定是合法的 term。
   */
  substitution(subst: Subst): (term: Term) => Term {
    const memo: Map<Term, Term> = new Map();
    return (root) => {
      // 用自己的 stack 而不是遞迴，避免很深的 term 造成 stack overflow。
      const stack = [root];
      while (stack.length !== 0) {
        const term = stack[stack.length - 1]!;
        if (memo.has(term)) {
          stack.pop();
        } else if (term.sym.isVar) {
          memo.set(term, subst.get(term.sym)!);
        } else {
          const pending = term.children.filter((child) => !memo.has(child));
          if (pending.length === 0) {
            memo.set(term, this.#intern(term.sym, term.children.map((child) => memo.get(child)!)));
          } else {
            for (const child of pending) stack.push(child);
          }
        }
      }
      return memo.get(root)!;
    };
  }

  #intern(sym: Sym, children: readonly Term[]): Term {
    const key = `${sym.id}:${children.map((child) => child.id).join(",")}`;
    const found = this.#table.get(key);
    if (found) return found;
    const term: Term = Object.freeze({
      id: this.#table.size,
      sym,
      children: Object.freeze([...children]),
      vars: sym.isVar ? Object.freeze([sym]) : unionVars(children),
    });
    this.#table.set(key, term);
    this.#owned.add(term);
    return term;
  }
}

export function unionVars(terms: readonly Term[]): readonly Sym[] {
  const union = [...new Set(terms.flatMap((term) => term.vars))];
  // 能沿用 child 的陣列就沿用，省記憶體
  const same = terms.find(({ vars }) => vars.length === union.length && vars.every((v, i) => v === union[i]));
  return same?.vars ?? Object.freeze(union);
}
