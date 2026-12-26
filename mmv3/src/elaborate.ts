import type { Diagnostic, Report } from "./diagnostic.ts";
import { Env, type KernelError, type Statement, type Step, type Sym, type Term, type Thm, type Type } from "./kernel/index.ts";
import { Notation, parseDisplay } from "./latex.ts";
import { runMacro, type DerivedLine, type MacroTable } from "./macro.ts";
import { readSentence, show } from "./sentence.ts";
import {
  nameKind, type Decl, type DeriveDecl, type NameKind, type ProofLine, type Range, type Sentence, type StatementDecl, type SymbolDecl, type Token,
  type TypeDecl,
} from "./syntax/parse.ts";

export interface Declaration {
  file: string;
  kind: "type" | "symbol" | "axiom" | "theorem";
  name?: string;
  range: Range;
  nameRange?: Range;          // 名稱的位置，有 name 時才有
  ok: boolean;                // theorem 為 true 時，代表 kernel 已接受它的證明
  // 依 kind 只會有其中一個。type、symbol 和 derive 有錯、沒進 Env 時可能沒有
  type?: Type;
  symbol?: Sym;
  statement?: StatementDetail;
  derived?: { macro: string; sources: string[] };   // 由 macro 產生的 theorem
}

/**
 * Statement 的內容，供顯示用。看不懂的部分是 undefined，原因在 diagnostics。
 * 這是 elaborator 算出來的，有內容不代表證明正確，要看 Declaration.ok。
 */
export interface StatementDetail {
  dvars: Sym[][];             // 依原始碼的分組
  hyps: (Term | undefined)[];
  concl: Term | undefined;
  proof: LineDetail[];        // axiom 和沒通過的 derive 一定是空的
}

export interface LineDetail {
  range: Range;               // 由 macro 產生的行沒有自己的位置，是整個 derive
  name: string | undefined;
  cite: string | undefined;
  args: string[];             // 例如 "!0"、"@1"
  subst: [Sym, Term][];       // 包含自動補上的。這一行有錯時可能不完整
  cited: { readonly hyps: readonly Term[]; readonly concl: Term } | undefined;    // 被引用的 statement，還沒代入
  checks: ArgCheck[];         // 每個 arg 一個。找不到被引用的 statement 時是空的
  result: Term | undefined;
}

/** 一個 arg 是否符合被引用的 statement 中對應的 hypothesis。 */
export interface ArgCheck {
  /**
   * - unknown：沒有這個 hypothesis 或前面的行
   * - unproved：有，但它本身有錯，不知道內容
   * - extra：被引用的 statement 沒有這麼多 hypothesis
   */
  status: "ok" | "mismatch" | "unknown" | "unproved" | "extra";
  term: Term | undefined;     // arg 的內容，不知道時是 undefined
}

/** 目前的檔案和其他檔案的關係，由呼叫者提供。 */
export interface Scope {
  isVisible(file: string): boolean;
  /** 名稱最後會宣告在哪個檔案，只影響錯誤訊息。 */
  declaredIn(kind: NameKind, name: string): string | undefined;
}

// proof 裡可以被引用的一行。term 是 undefined 代表那一行有錯，錯誤已經回報過。
interface Fact {
  index: number;
  term: Term | undefined;
}

interface StatementReading {
  detail: StatementDetail;
  // 有錯時是 undefined
  pairs: [Sym, Sym][] | undefined;
  steps: Step[] | undefined;
}

/**
 * 依序把宣告轉成 kernel 物件並加入 Env，所有檔案共用同一個 Env。
 * 這一層不受信任：它可以猜錯或漏報，但定理是否成立只由 kernel 決定。
 */
export class Elaborator {
  readonly notation = new Notation();
  readonly #env = new Env();
  // 每個名稱宣告在哪個檔案
  readonly #origin = { type: new Map<string, string>(), symbol: new Map<string, string>(), statement: new Map<string, string>() };
  readonly #broken: Set<string> = new Set();    // 宣告有錯、沒進 Env 的名稱，只影響錯誤訊息
  readonly #macros: MacroTable;

  // 目前的檔案
  #file = "";
  #scope: Scope = { isVisible: () => true, declaredIn: () => undefined };
  #diagnostics: Diagnostic[] = [];

  /** macros 是可以使用的 macro。 */
  constructor(macros: MacroTable = new Map()) {
    this.#macros = macros;
  }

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

  /** 說明文字裡的 term，不影響任何宣告。可以使用所有檔案的 symbol，所以要在它們都處理完之後才呼叫。 */
  readTerm(file: string, sentence: Sentence): { term: Term | undefined; diagnostics: Diagnostic[] } {
    this.#file = file;
    this.#scope = { isVisible: () => true, declaredIn: () => undefined };
    this.#diagnostics = [];
    return { term: this.#readSentence(sentence), diagnostics: this.#diagnostics };
  }

  #declare(decl: Decl): Declaration {
    const kind = decl.kind === "derive" ? "theorem" : decl.kind !== "statement" ? decl.kind : decl.isAxiom ? "axiom" : "theorem";
    const before = this.#diagnostics.length;
    const reading = decl.kind === "statement" ? this.#readStatement(decl) : undefined;
    let detail = reading?.detail;
    let complete = false;
    if (decl.hasError) {
      // 可能缺了東西，所以內容只供顯示：不加入 Env，也不回報由此而來的錯誤。語法錯誤本身由 parser 回報
      this.#diagnostics.length = before;
    } else if (decl.kind === "derive") {
      ({ complete, detail } = this.#addDerived(decl));
    } else {
      complete = decl.kind === "type" ? this.#addType(decl)
        : decl.kind === "symbol" ? this.#addSymbol(decl)
        : this.#addStatement(decl, reading!);
    }
    const ok = complete && this.#diagnostics.length === before;
    if (decl.name) {
      if (complete) this.#origin[nameKind(decl)].set(decl.name.text, this.#file);
      else this.#broken.add(`${nameKind(decl)} ${decl.name.text}`);
    }
    const name = decl.name?.text;
    const declaration: Declaration = { file: this.#file, kind, name, range: { from: decl.from, to: decl.to }, ok };
    if (decl.name) declaration.nameRange = { from: decl.name.from, to: decl.name.to };
    if (decl.kind === "derive" && decl.macro) declaration.derived = { macro: decl.macro.text, sources: decl.sources.map(({ text }) => text) };
    if (detail) declaration.statement = detail;
    else if (complete && kind === "type") declaration.type = this.#env.findType(name!);
    else if (complete && kind === "symbol") declaration.symbol = this.#env.findSymbol(name!);
    return declaration;
  }

  readonly #report: Report = (code, { from, to }, message) => {
    this.#diagnostics.push({ file: this.#file, code, message, range: { from, to } });
  };

  // 以下的 add 都回傳是否已加入 Env

  #addType({ name, color }: TypeDecl): boolean {
    if (!name || !color) return false;
    const result = this.#env.addType(name.text);
    if (result.ok) this.notation.addType(result.value, color.text);
    else this.#reportKernel(result.error, name, "type");
    return result.ok;
  }

  #addSymbol({ name, type, params, isVar, display }: SymbolDecl): boolean {
    if (!name || !type || !display) return false;
    const [symType, ...paramTypes] = [type, ...params].map((token) => this.#findType(token));
    if (!symType || !paramTypes.every((t) => t !== undefined)) return false;
    const result = this.#env.addSymbol(name.text, symType, paramTypes, isVar);
    // display 只影響顯示，寫錯不妨礙後面使用這個 symbol
    const { template, invalid } = parseDisplay(display.text, params.length);
    if (result.ok) this.notation.addSymbol(result.value, template);
    else this.#reportKernel(result.error, name, "symbol");
    for (const part of invalid) {
      this.#report("DISPLAY_INDEX", display, `"${part}" does not refer to a parameter of "${name.text}"`);
    }
    return result.ok;
  }

  #addStatement(decl: StatementDecl, { detail, pairs, steps }: StatementReading): boolean {
    const { name } = decl;
    const { hyps, concl } = detail;
    if (!name || !pairs || !concl || !steps || !hyps.every((hyp) => hyp !== undefined)) return false;

    const statement: Statement = { hyps, concl, dvars: pairs };
    const result = decl.isAxiom
      ? this.#env.addAxiom(name.text, statement)
      : this.#env.addTheorem(name.text, statement, steps);
    if (!result.ok) {
      const { error } = result;
      const line = "step" in error ? decl.proof[error.step] : decl.proof[decl.proof.length - 1];
      this.#reportKernel(error, error.code === "DUPLICATE_NAME" ? name : line ?? name);
    }
    return result.ok;
  }

  // 有敘述時，即使證明有錯也回傳 detail，供顯示用
  #addDerived({ name, macro, sources, from, to }: DeriveDecl): { complete: boolean; detail: StatementDetail | undefined } {
    const failed = { complete: false, detail: undefined };
    if (!name || !macro) return failed;
    const enabled = this.#macros.get(macro.text);
    if (!enabled) {
      this.#report("MACRO_DISABLED", macro, this.#macros.has(macro.text)
        ? `macro "${macro.text}" cannot be used because its settings have errors`
        : `macro "${macro.text}" is not enabled; add it to "macros" in book.settings.json`);
      return failed;
    }
    const theorems = sources.map((source) => this.#findStatement(source));
    if (!theorems.every((theorem) => theorem !== undefined)) return failed;

    // 產生的內容在原始碼裡沒有位置，錯誤都標在整個 derive
    const before = this.#diagnostics.length;
    const whole = { from, to };
    const token = (text: string): Token => ({ ...whole, text });
    const cited = sources.length === 0 ? macro : { from: sources[0]!.from, to: sources.at(-1)!.to };
    const derived = runMacro(enabled, theorems, {
      env: this.#env,
      findSymbol: (text) => this.#findSymbol(token(text)),
      report: (code, message) => this.#report(code, code === "MACRO_FAILED" ? cited : whole, message),
    });
    const toLine = ({ name, cite, args }: DerivedLine): ProofLine =>
      ({ ...whole, name: token(name), cite: token(cite), subst: [], rest: true, args: args.map(token) });
    const reading = derived && this.#readProof({ ...whole, proof: derived.proof.map(toLine) }, derived.hyps, derived.proof);
    const steps = reading?.steps;
    const pairs = this.#distinctPairs(steps ?? []);
    const complete = derived !== undefined && steps !== undefined && this.#diagnostics.length === before;
    const result = complete ? this.#env.addTheorem(name.text, { hyps: derived.hyps, concl: derived.concl, dvars: pairs }, steps) : undefined;
    if (result && !result.ok) this.#reportKernel(result.error, result.error.code === "DUPLICATE_NAME" ? name : whole);
    for (const diagnostic of this.#diagnostics.slice(before)) {
      if (diagnostic.code !== "DUPLICATE_NAME") diagnostic.message = `${macro.text}: ${diagnostic.message}`;
    }
    if (!derived) return failed;
    const { hyps, concl } = derived;
    const vars = new Set([...hyps, concl].flatMap((term) => term.vars));
    const dvars = pairs.filter((pair) => pair.every((variable) => vars.has(variable)));
    const ok = result?.ok ?? false;
    // 錯誤標在整個 derive，看不出是哪一行，所以有錯時不提供證明，否則每一行都會顯示同一個錯誤
    return { complete: ok, detail: { dvars, hyps: [...hyps], concl, proof: ok ? reading!.lines : [] } };
  }

  /**
   * 證明的每一行需要哪些變數不同，所以產生的定理要有這些 distinct variables。
   * 兩邊有同一個變數時怎麼宣告都沒有用，不列出，由 kernel 回報。
   */
  #distinctPairs(steps: readonly Step[]): [Sym, Sym][] {
    const pairs: Map<string, [Sym, Sym]> = new Map();
    for (const { cite, subst } of steps) {
      for (const [left, right] of this.#env.findStatement(cite)!.dvars) {
        for (const a of subst.get(left)!.vars) {
          for (const b of subst.get(right)!.vars) {
            const key = a.id < b.id ? `${a.id} ${b.id}` : `${b.id} ${a.id}`;
            if (a !== b && !pairs.has(key)) pairs.set(key, [a, b]);
          }
        }
      }
    }
    return [...pairs.values()];
  }

  // 即使敘述有錯也繼續看 proof，一次回報所有問題
  #readStatement(decl: StatementDecl): StatementReading {
    const { groups, pairs } = this.#readDvars(decl.dvars);
    const hyps = decl.hyps.map((hyp) => this.#readSentence(hyp));
    const concl = decl.concl && this.#readSentence(decl.concl);
    const { lines, steps } = decl.isAxiom ? { lines: [], steps: [] } : this.#readProof(decl, hyps);
    return { detail: { dvars: groups, hyps, concl, proof: lines }, pairs, steps };
  }

  // 把每組 "x y z" 展開成變數對
  #readDvars(source: readonly Token[][]): { groups: Sym[][]; pairs: [Sym, Sym][] | undefined } {
    const groups: Sym[][] = [];
    const pairs: [Sym, Sym][] = [];
    let ok = true;
    for (const group of source) {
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
      groups.push([...seen]);
    }
    return { groups, pairs: ok ? pairs : undefined };
  }

  // given 是每一行已經決定的 substitution，key 是變數的名稱，由 macro 產生時才有
  #readProof(decl: Pick<StatementDecl, "name" | "proof" | "from" | "to">, hyps: readonly (Term | undefined)[], given?: readonly Pick<DerivedLine, "subst">[]): {
    lines: LineDetail[];
    steps: Step[] | undefined;
  } {
    const facts: Map<string, Fact> = new Map(hyps.map((term, index) => [`!${index}`, { index, term }]));
    const lines: LineDetail[] = [];
    const steps: Step[] = [];
    let ok = true;
    for (const [i, line] of decl.proof.entries()) {
      const { detail, step } = this.#readLine(line, facts, given?.[i]?.subst);
      lines.push(detail);
      if (step) steps.push(step);
      else ok = false;
      if (!line.name) continue;
      const tag = `@${line.name.text}`;
      if (facts.has(tag)) {
        this.#report("DUPLICATE_TAG", line.name, `proof line "${line.name.text}" already exists`);
        ok = false;
      } else {
        facts.set(tag, { index: hyps.length + i, term: detail.result });
      }
    }
    // 最後一行就是結論，而且必須叫 qed
    const last = decl.proof[decl.proof.length - 1];
    if (last?.name?.text !== "qed") {
      this.#report("QED_MISSING", last?.name ?? decl.name ?? decl, 'the last proof line must be named "qed"');
      ok = false;
    }
    return { lines, steps: ok ? steps : undefined };
  }

  // 補上省略的 substitution，並算出這一行的結果供後面的行使用
  #readLine(line: ProofLine, facts: ReadonlyMap<string, Fact>, given?: DerivedLine["subst"]): { detail: LineDetail; step: Step | undefined } {
    const { cite } = line;
    const cited = cite && this.#findStatement(cite);
    const subst: Map<Sym, Term> = new Map((cited?.vars ?? []).flatMap((variable) => {
      const term = given?.get(variable.name);
      return term ? [[variable, term] as const] : [];
    }));
    const { step, checks } = this.#readStep(line, cited, subst, facts);
    const result = step && cited && this.#env.substitute(cited.concl, subst);
    if (result && !result.ok) this.#reportKernel(result.error, line);
    return {
      detail: {
        range: { from: line.from, to: line.to },
        name: line.name?.text,
        cite: cite?.text,
        args: line.args.map((arg) => arg.text),
        // 依變數在被引用的 statement 中出現的順序
        subst: (cited?.vars ?? []).flatMap((variable) => {
          const term = subst.get(variable);
          return term ? [[variable, term] as [Sym, Term]] : [];
        }),
        cited,
        checks,
        result: result?.ok ? result.value : undefined,
      },
      step: result?.ok ? step : undefined,
    };
  }

  // 把找到的 substitution 放進 subst。有錯時 report，而且沒有 step，但 subst 和 checks 仍會盡量提供，供顯示用
  #readStep(line: ProofLine, cited: Thm | undefined, subst: Map<Sym, Term>, facts: ReadonlyMap<string, Fact>): {
    step: Step | undefined;
    checks: ArgCheck[];
  } {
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

    if (!cited) return { step: undefined, checks: [] };
    if (args.length !== cited.hyps.length) {
      error("ARG_COUNT", line.cite!, `"${cited.name}" needs ${cited.hyps.length} argument(s), but ${args.length} given`);
    }
    // 前面有錯時 substitution 可能不完整，比對的結果只供顯示，不回報，否則會是誤導的訊息
    const complete = ok && args.every((fact) => fact?.term !== undefined);
    const checks = args.map((fact, i): ArgCheck => {
      const hyp = cited.hyps[i];
      const term = fact?.term;
      if (!hyp) return { status: "extra", term };
      if (!fact) return { status: "unknown", term };
      if (!term) return { status: "unproved", term };
      const mismatch = match(hyp, term, subst);
      if (!mismatch) return { status: "ok", term };
      // 只回報第一個，後面的可能是由它引起的
      if (complete && ok) {
        error("ARG_MISMATCH", line.args[i]!,
          `"${line.args[i]!.text}" does not match hypothesis "${show(hyp)}" of "${cited.name}": ${mismatch}`);
      }
      return { status: "mismatch", term };
    });
    if (!complete || !ok) return { step: undefined, checks };

    const missing = cited.vars.filter((variable) => !subst.has(variable));
    if (line.rest) {
      for (const variable of missing) {
        const self = this.#env.mkTerm(variable, []);
        if (self.ok) subst.set(variable, self.value);
      }
    } else if (missing.length !== 0) {
      error("SUBST_MISSING", line.cite!, `missing substitution for ${missing.map((v) => `"${v.name}"`).join(", ")}`);
      return { step: undefined, checks };
    }

    return { step: { cite: cited.name, subst, args: args.map((fact) => fact!.index) }, checks };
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
  #visible<T>(kind: NameKind, token: Token, found: T | undefined): T | undefined {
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

  #reportKernel(error: KernelError, range: Range, kind: NameKind = "statement"): void {
    const origin = error.code === "DUPLICATE_NAME" ? this.#origin[kind].get(error.name) : undefined;
    this.#report(error.code, range, describe(error) + (origin !== undefined && origin !== this.#file ? ` in "${origin}"` : ""));
  }
}

/** 用 fact 補上 pattern 中還沒決定的變數。不相符時回傳原因，而且不會改變 subst。 */
function match(pattern: Term, fact: Term, subst: Map<Sym, Term>): string | undefined {
  const found: Map<Sym, Term> = new Map();
  const stack: [Term, Term][] = [[pattern, fact]];
  while (stack.length !== 0) {
    const [p, f] = stack.pop()!;
    if (p.sym.isVar) {
      const bound = subst.get(p.sym) ?? found.get(p.sym);
      if (bound && bound !== f) return `variable "${p.sym.name}" stands for "${show(bound)}", but here it would be "${show(f)}"`;
      if (p.sym.type !== f.sym.type) return `"${p.sym.name}" must be ${p.sym.type.name}, but "${show(f)}" is ${f.sym.type.name}`;
      found.set(p.sym, f);
    } else if (p.sym !== f.sym) {
      return `expected "${show(p)}", but found "${show(f)}"`;
    } else {
      for (let i = p.children.length - 1; i >= 0; i--) stack.push([p.children[i]!, f.children[i]!]);
    }
  }
  for (const [variable, term] of found) subst.set(variable, term);
  return undefined;
}

// 其餘的 kernel 錯誤在前面就會先被擋下，走到這裡代表 elaborator 有 bug。
function describe(error: KernelError): string {
  switch (error.code) {
    case "DUPLICATE_NAME":
      return `"${error.name}" is already declared`;
    case "VAR_WITH_PARAMS":
      return `variable "${error.name}" cannot have parameters`;
    case "SUBST_TYPE":        // 只會發生在 macro 決定的 substitution
      return `"${error.variable.name}" must be ${error.expected.name}, but this is ${error.actual.name}`;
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
