import type { CheckResult } from "./check.ts";
import type { Diagnostic } from "./diagnostic.ts";
import type { ArgCheck, Declaration, LineDetail, StatementDetail } from "./elaborate.ts";
import type { Sym, Term } from "./kernel/index.ts";
import type { Notation } from "./latex.ts";
import { show } from "./sentence.ts";
import type { Range } from "./syntax/parse.ts";

// CheckResult 的 JSON 版本。看不懂的部分是 null。

export interface JsonResult {
  ok: boolean;
  declarations: JsonDeclaration[];
  diagnostics: Diagnostic[];
}

export interface JsonDeclaration extends Pick<Declaration, "file" | "kind" | "name" | "range" | "nameRange" | "ok" | "derived"> {
  type?: { color: string };
  symbol?: JsonSymbol;
  statement?: JsonStatement;
}

export interface JsonSymbol {
  type: string;
  params: string[];
  isVar: boolean;
  latex: string;              // 參數以 "\cdot" 代替
}

/** text 是原始碼的寫法，latex 用於 math mode。太長時兩者都會截斷，以 "…" 和 "\cdots" 結尾。 */
export interface JsonTerm {
  text: string;
  latex: string;
}

export interface JsonStatement {
  dvars: JsonTerm[][];
  hyps: (JsonTerm | null)[];
  concl: JsonTerm | null;
  proof: JsonLine[];
}

export interface JsonLine {
  range: Range;
  name: string | null;
  cite: string | null;
  args: string[];
  subst: { variable: JsonTerm; term: JsonTerm }[];
  /**
   * 被引用的 statement 代入 subst 後的樣子。還沒有代入內容的變數，在 text 中前面加上 "?"，在 latex 中是半透明的。
   * cited 和 checks 用來說明為什麼沒有結果，所以有 result 時是 null 和空的。
   */
  cited: { hyps: JsonTerm[]; concl: JsonTerm } | null;
  checks: { status: ArgCheck["status"]; term: JsonTerm | null }[];    // 每個 arg 一個
  result: JsonTerm | null;
}

const MAX_SYMBOLS = 200;      // 每個 term 最多顯示的 symbol 數量

export function toJson({ ok, declarations, notation, diagnostics }: CheckResult): JsonResult {
  return { ok, declarations: declarations.map((decl) => toDeclaration(decl, notation)), diagnostics };
}

function toDeclaration({ type, symbol, statement, ...rest }: Declaration, notation: Notation): JsonDeclaration {
  const result: JsonDeclaration = rest;
  if (type) result.type = { color: notation.color(type)! };
  if (symbol) {
    result.symbol = {
      type: symbol.type.name,
      params: symbol.params.map((param) => param.name),
      isVar: symbol.isVar,
      latex: notation.symbol(symbol),
    };
  }
  if (statement) result.statement = toStatement(statement, notation);
  return result;
}

function toStatement({ dvars, hyps, concl, proof }: StatementDetail, notation: Notation): JsonStatement {
  const variable = (sym: Sym): JsonTerm => ({ text: sym.name, latex: notation.symbol(sym) });
  const known = (term: Term, pattern?: ReadonlyMap<Sym, Term>): JsonTerm =>
    ({ text: show(term, MAX_SYMBOLS, pattern), latex: notation.term(term, MAX_SYMBOLS, pattern) });
  const maybe = (term: Term | undefined): JsonTerm | null => (term ? known(term) : null);
  const line = ({ range, name, cite, args, subst, cited, checks, result }: LineDetail): JsonLine => {
    const pattern = new Map(subst);
    return {
      range,
      name: name ?? null,
      cite: cite ?? null,
      args,
      subst: subst.map(([sym, term]) => ({ variable: variable(sym), term: known(term) })),
      cited: cited && !result
        ? { hyps: cited.hyps.map((hyp) => known(hyp, pattern)), concl: known(cited.concl, pattern) }
        : null,
      checks: result ? [] : checks.map(({ status, term }) => ({ status, term: maybe(term) })),
      result: maybe(result),
    };
  };
  return { dvars: dvars.map((group) => group.map(variable)), hyps: hyps.map(maybe), concl: maybe(concl), proof: proof.map(line) };
}
