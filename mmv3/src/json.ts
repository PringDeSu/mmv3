import type { CheckResult } from "./check.ts";
import type { Diagnostic } from "./diagnostic.ts";
import type { Declaration, LineDetail, StatementDetail } from "./elaborate.ts";
import type { Term } from "./kernel/index.ts";
import { show } from "./sentence.ts";
import type { Range } from "./syntax/parse.ts";

// CheckResult 的 JSON 版本。Term 以原始碼的寫法表示，太長時以 "…" 截斷；看不懂的部分是 null。

export interface JsonResult {
  ok: boolean;
  declarations: JsonDeclaration[];
  diagnostics: Diagnostic[];
}

export interface JsonDeclaration extends Omit<Declaration, "statement"> {
  statement?: JsonStatement;
}

export interface JsonStatement {
  dvars: string[][];
  hyps: (string | null)[];
  concl: string | null;
  proof: JsonLine[];
}

export interface JsonLine {
  range: Range;
  name: string | null;
  cite: string | null;
  args: string[];
  subst: { variable: string; term: string }[];
  result: string | null;
}

const MAX_SYMBOLS = 200;      // 每個 term 最多顯示的 symbol 數量

export function toJson({ ok, declarations, diagnostics }: CheckResult): JsonResult {
  return {
    ok,
    declarations: declarations.map(({ statement, ...rest }) => (statement ? { ...rest, statement: toStatement(statement) } : rest)),
    diagnostics,
  };
}

function toStatement({ dvars, hyps, concl, proof }: StatementDetail): JsonStatement {
  return {
    dvars: dvars.map((group) => group.map((sym) => sym.name)),
    hyps: hyps.map(text),
    concl: text(concl),
    proof: proof.map(toLine),
  };
}

function toLine({ range, name, cite, args, subst, result }: LineDetail): JsonLine {
  return {
    range,
    name: name ?? null,
    cite: cite ?? null,
    args,
    subst: subst.map(([variable, term]) => ({ variable: variable.name, term: show(term, MAX_SYMBOLS) })),
    result: text(result),
  };
}

function text(term: Term | undefined): string | null {
  return term ? show(term, MAX_SYMBOLS) : null;
}
