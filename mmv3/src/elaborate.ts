import type { Diagnostic, Report } from "./diagnostic.ts";
import { Env, type KernelError, type Statement, type Step, type Sym, type Term, type Thm, type Type } from "./kernel/index.ts";
import { readSentence, show } from "./sentence.ts";
import type { Decl, ProofLine, Range, Sentence, StatementDecl, SymbolDecl, Token, TypeDecl } from "./syntax/parse.ts";

export interface Declaration {
  file: string;
  kind: "type" | "symbol" | "axiom" | "theorem";
  name?: string;
  range: Range;
  ok: boolean;                // theorem 為 true 時，代表 kernel 已接受它的證明
}

/** 目前的檔案和其他檔案的關係，由呼叫者提供。 */
export interface Scope {
  isVisible(file: string): boolean;
  /** 名稱最後會宣告在哪個檔案，只影響錯誤訊息。 */
  declaredIn(kind: Decl["kind"], name: string): string | undefined;
}

// proof 裡可以被引用的一行。term 是 undefined 代表那一行有錯，錯誤已經回報過。
interface Fact {
  index: number;
  term: Term | undefined;
}

/**
 * 依序把宣告轉成 kernel 物件並加入 Env，所有檔案共用同一個 Env。
 * 這一層不受信任：它可以猜錯或漏報，但定理是否成立只由 kernel 決定。
 */
export class Elaborator {
  readonly #env = new Env();
  // 每個名稱宣告在哪個檔案
  readonly #origin = { type: new Map<string, string>(), symbol: new Map<string, string>(), statement: new Map<string, string>() };
  readonly #broken: Set<string> = new Set();    // 宣告有錯、沒進 Env 的名稱，只影響錯誤訊息

  // 目前的檔案
  #file = "";
  #scope: Scope = { isVisible: () => true, declaredIn: () => undefined };
  #diagnostics: Diagnostic[] = [];

  /** 處理一個檔案。它依賴的檔案要先處理完。 */
  elaborate(file: string, decls: readonly Decl[], scope: Scope): {
    declarations: Declaration[];
    diagnostics: Diagnostic[];
  } {
    this.#file = file;
    this.#scope = scope;
    this.#diagnostics = [];
    const declarations = decls.map((decl) => this.#declare(decl));
    return { declarations, diagnostics: this.#diagnostics };
  }

  #declare(decl: Decl): Declaration {
    const kind = decl.kind !== "statement" ? decl.kind : decl.isAxiom ? "axiom" : "theorem";
    const before = this.#diagnostics.length;
    // 有語法錯誤的宣告可能缺了東西，不能當真；錯誤已由 parser 回報
    const complete = !decl.hasError && this.#add(decl);
    const ok = complete && this.#diagnostics.length === before;
    if (decl.name) {
      if (complete) this.#origin[decl.kind].set(decl.name.text, this.#file);
      else this.#broken.add(`${decl.kind} ${decl.name.text}`);
    }
    return { file: this.#file, kind, name: decl.name?.text, range: { from: decl.from, to: decl.to }, ok };
  }

  readonly #report: Report = (code, { from, to }, message) => {
    this.#diagnostics.push({ file: this.#file, code, message, range: { from, to } });
  };

  // 回傳是否已加入 Env
  #add(decl: Decl): boolean {
    switch (decl.kind) {
      case "type": return this.#addType(decl);
      case "symbol": return this.#addSymbol(decl);
      case "statement": return this.#addStatement(decl);
    }
  }

  #addType({ name }: TypeDecl): boolean {
    if (!name) return false;
    const result = this.#env.addType(name.text);
    if (!result.ok) this.#reportKernel(result.error, name, "type");
    return result.ok;
  }

  #addSymbol({ name, type, params, isVar, display }: SymbolDecl): boolean {
    if (!name || !type || !display) return false;
    const [symType, ...paramTypes] = [type, ...params].map((token) => this.#findType(token));
    if (!symType || !paramTypes.every((t) => t !== undefined)) return false;
    const result = this.#env.addSymbol(name.text, symType, paramTypes, isVar);
    if (!result.ok) this.#reportKernel(result.error, name, "symbol");
    // display 只影響顯示，寫錯不妨礙後面使用這個 symbol
    for (const part of display.text.split(/\s+/)) {
      if (part.startsWith("$") && !(/^\$\d+$/.test(part) && Number(part.slice(1)) < params.length)) {
        this.#report("DISPLAY_INDEX", display, `"${part}" does not refer to a parameter of "${name.text}"`);
      }
    }
    return result.ok;
  }

  #addStatement(decl: StatementDecl): boolean {
    const { name } = decl;
    if (!name || !decl.concl) return false;
    const dvars = this.#readDvars(decl.dvars);
    const hyps = decl.hyps.map((hyp) => this.#readSentence(hyp));
    const concl = this.#readSentence(decl.concl);
    // 即使敘述有錯也繼續看 proof，一次回報所有問題
    const proof = decl.isAxiom ? [] : this.#readProof(name, hyps, decl.proof);
    if (!dvars || !concl || !proof || !hyps.every((hyp) => hyp !== undefined)) return false;

    const statement: Statement = { hyps, concl, dvars };
    const result = decl.isAxiom
      ? this.#env.addAxiom(name.text, statement)
      : this.#env.addTheorem(name.text, statement, proof);
    if (!result.ok) {
      const { error } = result;
      const line = "step" in error ? decl.proof[error.step] : decl.proof[decl.proof.length - 1];
      this.#reportKernel(error, error.code === "DUPLICATE_NAME" ? name : line ?? name);
    }
    return result.ok;
  }

  // 把每組 "x y z" 展開成變數對
  #readDvars(groups: readonly Token[][]): [Sym, Sym][] | undefined {
    const pairs: [Sym, Sym][] = [];
    let ok = true;
    for (const group of groups) {
      const seen: Set<Sym> = new Set();
      for (const token of group) {
        const sym = this.#findSymbol(token);
        if (sym && !sym.isVar) this.#report("DVAR_NOT_VAR", token, `"${sym.name}" is not a variable`);
        if (sym && seen.has(sym)) this.#report("DVAR_SAME", token, `"${sym.name}" cannot be distinct from itself`);
        if (!sym?.isVar || seen.has(sym)) {
          ok = false;
          continue;
        }
        for (const other of seen) pairs.push([other, sym]);
        seen.add(sym);
      }
    }
    return ok ? pairs : undefined;
  }

  #readProof(name: Token, hyps: readonly (Term | undefined)[], lines: readonly ProofLine[]): Step[] | undefined {
    const facts: Map<string, Fact> = new Map(hyps.map((term, index) => [`!${index}`, { index, term }]));
    const steps: Step[] = [];
    let ok = true;
    for (const [i, line] of lines.entries()) {
      const result = this.#readLine(line, facts);
      if (result) steps.push(result.step);
      else ok = false;
      if (!line.name) continue;
      const tag = `@${line.name.text}`;
      if (facts.has(tag)) {
        this.#report("DUPLICATE_TAG", line.name, `proof line "${line.name.text}" already exists`);
        ok = false;
      } else {
        facts.set(tag, { index: hyps.length + i, term: result?.term });
      }
    }
    // 最後一行就是結論，而且必須叫 qed
    const last = lines[lines.length - 1];
    if (last?.name?.text !== "qed") {
      this.#report("QED_MISSING", last?.name ?? name, 'the last proof line must be named "qed"');
      ok = false;
    }
    return ok ? steps : undefined;
  }

  // 補上省略的 substitution，並算出這一行的結果供後面的行使用
  #readLine(line: ProofLine, facts: ReadonlyMap<string, Fact>): { step: Step; term: Term } | undefined {
    const { cite } = line;
    if (!cite) return undefined;
    const subst: Map<Sym, Term> = new Map();
    let ok = true;
    const error: Report = (code, range, message) => {
      this.#report(code, range, message);
      ok = false;
    };

    for (const { variable, term: sentence } of line.subst) {
      const sym = variable && this.#findSymbol(variable);
      const term = sentence && this.#readSentence(sentence);
      if (!sym || !term) {
        ok = false;
      } else if (subst.has(sym)) {
        error("SUBST_DUPLICATE", variable, `"${sym.name}" is already substituted`);
      } else if (term.sym.type !== sym.type) {
        error("SUBST_TYPE", sentence, `"${sym.name}" must be ${sym.type.name}, but this is ${term.sym.type.name}`);
      } else {
        subst.set(sym, term);
      }
    }

    const args = line.args.map((arg) => {
      const fact = facts.get(arg.text);
      if (!fact) error("ARG_UNKNOWN", arg, `"${arg.text}" is not a hypothesis or an earlier proof line`);
      return fact;
    });

    const cited = this.#findStatement(cite);
    if (!cited) return undefined;
    if (args.length !== cited.hyps.length) {
      error("ARG_COUNT", cite, `"${cited.name}" needs ${cited.hyps.length} argument(s), but ${args.length} given`);
    }
    // 前面有錯時 substitution 可能不完整，再比對只會產生誤導的訊息
    if (!ok || !args.every((fact) => fact?.term !== undefined)) return undefined;

    for (const [i, hyp] of cited.hyps.entries()) {
      const mismatch = match(hyp, args[i]!.term!, subst);
      if (mismatch) {
        error("ARG_MISMATCH", line.args[i]!,
          `"${line.args[i]!.text}" does not match hypothesis "${show(hyp)}" of "${cited.name}": ${mismatch}`);
        return undefined;
      }
    }
    const missing = cited.vars.filter((variable) => !subst.has(variable));
    if (missing.length !== 0) {
      error("SUBST_MISSING", cite, `missing substitution for ${missing.map((v) => `"${v.name}"`).join(", ")}`);
      return undefined;
    }

    const result = this.#env.substitute(cited.concl, subst);
    if (!result.ok) {
      this.#reportKernel(result.error, line);
      return undefined;
    }
    return { step: { cite: cited.name, subst, args: args.map((fact) => fact!.index) }, term: result.value };
  }

  #readSentence(sentence: Sentence): Term | undefined {
    return readSentence(sentence, this.#env, (token) => this.#findSymbol(token), this.#report);
  }

  #findType(token: Token): Type | undefined {
    return this.#visible("type", token, this.#env.findType(token.text));
  }

  #findSymbol(token: Token): Sym | undefined {
    return this.#visible("symbol", token, this.#env.findSymbol(token.text));
  }

  #findStatement(token: Token): Thm | undefined {
    return this.#visible("statement", token, this.#env.findStatement(token.text));
  }

  // found 必須存在，而且宣告在看得到的檔案裡
  #visible<T>(kind: Decl["kind"], token: Token, found: T | undefined): T | undefined {
    const origin = this.#origin[kind].get(token.text);
    if (found !== undefined && origin !== undefined && (origin === this.#file || this.#scope.isVisible(origin))) return found;
    const later = this.#scope.declaredIn(kind, token.text);
    this.#report(`UNKNOWN_${kind.toUpperCase()}`, token,
      origin !== undefined ? `${kind} "${token.text}" is declared in "${origin}", which this file does not import`
      : this.#broken.has(`${kind} ${token.text}`) ? `${kind} "${token.text}" has errors and cannot be used`
      : later !== undefined ? `${kind} "${token.text}" cannot be used before its declaration in "${later}"`
      : `unknown ${kind} "${token.text}"`);
    return undefined;
  }

  #reportKernel(error: KernelError, range: Range, kind: Decl["kind"] = "statement"): void {
    const origin = error.code === "DUPLICATE_NAME" ? this.#origin[kind].get(error.name) : undefined;
    this.#report(error.code, range, describe(error) + (origin !== undefined && origin !== this.#file ? ` in "${origin}"` : ""));
  }
}

/** 用 fact 補上 pattern 中還沒決定的變數。不相符時回傳原因。 */
function match(pattern: Term, fact: Term, subst: Map<Sym, Term>): string | undefined {
  const stack: [Term, Term][] = [[pattern, fact]];
  while (stack.length !== 0) {
    const [p, f] = stack.pop()!;
    if (p.sym.isVar) {
      const bound = subst.get(p.sym);
      if (bound && bound !== f) return `variable "${p.sym.name}" stands for "${show(bound)}", but here it would be "${show(f)}"`;
      if (p.sym.type !== f.sym.type) return `"${p.sym.name}" must be ${p.sym.type.name}, but "${show(f)}" is ${f.sym.type.name}`;
      subst.set(p.sym, f);
    } else if (p.sym !== f.sym) {
      return `expected "${show(p)}", but found "${show(f)}"`;
    } else {
      for (let i = p.children.length - 1; i >= 0; i--) stack.push([p.children[i]!, f.children[i]!]);
    }
  }
  return undefined;
}

// 其餘的 kernel 錯誤在前面就會先被擋下，走到這裡代表 elaborator 有 bug。
function describe(error: KernelError): string {
  switch (error.code) {
    case "DUPLICATE_NAME":
      return `"${error.name}" is already declared`;
    case "VAR_WITH_PARAMS":
      return `variable "${error.name}" cannot have parameters`;
    case "DVAR_VIOLATION": {
      const [a, b] = error.found;
      const reason = a === b ? `both contain "${a.name}"` : `"${a.name}" and "${b.name}" are not declared distinct`;
      return `"${error.pair[0].name}" and "${error.pair[1].name}" must be distinct, but ${reason}`;
    }
    case "CONCLUSION_MISMATCH":
      return `the proof shows "${show(error.actual)}", but the theorem states "${show(error.expected)}"`;
    default:
      return `internal error: rejected by the kernel (${error.code})`;
  }
}
