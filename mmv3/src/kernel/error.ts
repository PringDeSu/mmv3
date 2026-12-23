import type { Sym, Term, Type } from "./term.ts";

export type Result<T> = { ok: true; value: T } | { ok: false; error: KernelError };

// kernel 只回報「哪裡錯、錯在哪個物件」，要怎麼寫成訊息由外層決定。
export type KernelError =
  // 宣告
  | { code: "DUPLICATE_NAME"; name: string }
  | { code: "FOREIGN_OBJECT" }                                  // 不是由這個 Env 建立的 Type / Sym / Term
  | { code: "VAR_WITH_PARAMS"; name: string }
  | { code: "DVAR_NOT_VAR"; sym: Sym }
  | { code: "DVAR_SAME"; sym: Sym }
  // term
  | { code: "TERM_ARITY"; sym: Sym; expected: number; actual: number }
  | { code: "TERM_TYPE"; sym: Sym; index: number; expected: Type; actual: Type }
  // proof
  | SubstError
  | { code: "EMPTY_PROOF" }
  | { code: "CONCLUSION_MISMATCH"; expected: Term; actual: Term }
  | ({ step: number } & StepError);

export type SubstError =
  | { code: "SUBST_MISSING"; variable: Sym }
  | { code: "SUBST_FOREIGN"; variable: Sym }
  | { code: "SUBST_TYPE"; variable: Sym; expected: Type; actual: Type };

export type StepError =
  | SubstError
  | { code: "UNKNOWN_STATEMENT"; name: string }
  | { code: "ARG_COUNT"; expected: number; actual: number }
  | { code: "ARG_UNKNOWN"; index: number; arg: number }
  | { code: "ARG_MISMATCH"; index: number; expected: Term; actual: Term }
  | { code: "DVAR_VIOLATION"; pair: readonly [Sym, Sym]; found: readonly [Sym, Sym] };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail(error: KernelError): { ok: false; error: KernelError } {
  return { ok: false, error };
}
