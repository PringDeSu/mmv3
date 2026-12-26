import type { Env, KernelError, Result, Sym, Term, Thm } from "./kernel/index.ts";
import { isName } from "./syntax/parse.ts";

// Macro 由已經成立的 statement 產生一個定理，見 docs/macro.md。
// 它不受信任：產生的定理和手寫的一樣要通過 kernel，寫錯時只會不通過。

/** 同樣的輸入要得到同樣的結果，不能依賴時間、亂數、網路或之前的呼叫。S 是設定的型別。 */
export interface Macro<S = unknown> {
  /** 沒有前綴的名稱保留給內建的 macro，其他的用「作者.名稱」。 */
  readonly name: string;
  /** 檢查並轉換設定。只檢查 JSON 的形狀，不檢查名稱是否存在。 */
  readSettings(json: unknown): { ok: true; value: S } | { ok: false; message: string };
  derive(sources: readonly SourceTheorem[], settings: S, context: MacroContext): DerivedTheorem;
}

export interface SourceTheorem {
  readonly name: string;
  readonly hyps: readonly Term[];
  readonly concl: Term;
  readonly vars: readonly Sym[];                  // 出現在 hyps 或 concl 的變數
}

/** 由核心提供。Term 只能由核心建立，所以 macro 不需要 import 核心的程式。 */
export interface MacroContext {
  /** 建立 term，變數沒有 args。找不到 symbol 或型別不符時，中止並回報。 */
  app(symbol: string, ...args: Term[]): Term;
  /** subst 的 key 是變數的名稱。沒有列出的變數維持原樣。 */
  substitute(term: Term, subst: ReadonlyMap<string, Term>): Term;
  /** 中止並回報，來源的形狀不對時使用。message 要說出是哪個定理、哪裡不符合。 */
  fail(message: string): never;
}

export interface DerivedTheorem {
  readonly hyps: readonly Term[];
  readonly concl: Term;
  readonly proof: readonly DerivedLine[];
}

/** 和手寫的一行證明相同。Distinct variables 由核心計算。 */
export interface DerivedLine {
  readonly name: string;                          // 最後一行是 "qed"。要能寫在原始碼裡，否則不能展開
  readonly cite: string;
  readonly subst?: ReadonlyMap<string, Term>;     // 沒有寫的由 args 推得，再沒有就代入自己，等同 ".."
  readonly args: readonly string[];               // "!0"、"@1"
}

/** 設定檔列出的 macro。設定有錯、不能使用的是 undefined。 */
export type MacroTable = ReadonlyMap<string, EnabledMacro | undefined>;

export interface EnabledMacro {
  macro: Macro;
  settings: unknown;          // readSettings 的結果
}

/** 執行 macro 時需要的東西，由 elaborator 提供。 */
interface Host {
  env: Env;
  findSymbol(name: string): Sym | undefined;      // 找不到時自己 report
  report(code: string, message: string): void;
}

/** 已經回報過錯誤，只用來中止 macro。 */
class Stop extends Error {}

/**
 * 執行 macro。有錯時 report 並回傳 undefined，macro 丟出的任何例外都不會傳出去。
 * 回傳的 term 都屬於 env，但內容不一定正確，由呼叫者檢查。
 */
export function runMacro({ macro, settings }: EnabledMacro, sources: readonly Thm[], { env, findSymbol, report }: Host): DerivedTheorem | undefined {
  const stop = (code: string, message: string): never => {
    report(code, message);
    throw new Stop();
  };
  const unwrap = (result: Result<Term>): Term => {
    if (result.ok) return result.value;
    const { code } = result.error;
    return stop(code === "FOREIGN_OBJECT" || code === "SUBST_FOREIGN" ? "MACRO_FAILED" : code, describe(result.error));
  };

  const context: MacroContext = {
    app(name, ...args) {
      const sym = findSymbol(name);
      if (!sym) throw new Stop();
      return unwrap(env.mkTerm(sym, args));
    },
    substitute(term, subst) {
      const full = new Map(term.vars.map((variable) => [variable, subst.get(variable.name) ?? unwrap(env.mkTerm(variable, []))]));
      return unwrap(env.substitute(term, full));
    },
    fail: (message) => stop("MACRO_FAILED", message),
  };

  // 自己組出來的 object 不是 term，之後顯示時可能出錯
  const own = (term: Term): Term => {
    const result = env.substitute(term, new Map());
    return !result.ok && result.error.code === "FOREIGN_OBJECT" ? stop("MACRO_FAILED", describe(result.error)) : term;
  };

  try {
    const { hyps, concl, proof } = macro.derive(
      sources.map(({ name, hyps, concl, vars }) => ({ name, hyps, concl, vars })), settings, Object.freeze(context));
    // 複製一份，形狀不對時才會在這裡丟出例外
    return {
      hyps: hyps.map(own),
      concl: own(concl),
      proof: proof.map(({ name, cite, subst, args }) => ({
        name: isName(name) ? name : stop("MACRO_FAILED", `"${name}" cannot be the name of a proof line`), cite, args: [...args],
        subst: new Map([...subst ?? []].map(([variable, term]) => [variable, own(term)])),
      })),
    };
  } catch (error) {
    if (!(error instanceof Stop)) report("MACRO_FAILED", `unexpected error: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

function describe(error: KernelError): string {
  switch (error.code) {
    case "TERM_ARITY":
      return `"${error.sym.name}" takes ${error.expected} argument(s), but ${error.actual} given`;
    case "TERM_TYPE":
      return `argument ${error.index + 1} of "${error.sym.name}" must be ${error.expected.name}, but this is ${error.actual.name}`;
    case "SUBST_TYPE":
      return `"${error.variable.name}" must be ${error.expected.name}, but this is ${error.actual.name}`;
    case "FOREIGN_OBJECT":
    case "SUBST_FOREIGN":
      return "a term must be made by the context or come from a source";
    default:
      return `rejected by the kernel (${error.code})`;
  }
}
