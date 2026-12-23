import type { Diagnostic } from "./diagnostic.ts";
import { elaborate, type Declaration } from "./elaborate.ts";
import { parse } from "./syntax/parse.ts";

export interface CheckResult {
  ok: boolean;                // 整份檔案沒有任何錯誤
  declarations: Declaration[];
  diagnostics: Diagnostic[];  // 依位置排序
}

/** 驗證一份 .mmv3 原始碼。任何輸入都不會 throw，問題一律放在 diagnostics。 */
export function check(source: string): CheckResult {
  const program = parse(source);
  const { declarations, diagnostics } = elaborate(program.decls);
  for (const { from, to } of program.errors) {
    const found = source.slice(from, Math.min(to, from + 40));
    diagnostics.push({
      code: "SYNTAX_ERROR",
      message: found ? `unexpected "${found}"` : "something is missing here",
      range: { from, to },
    });
  }
  for (const { from, to, text } of program.imports) {
    diagnostics.push({ code: "IMPORT_UNSUPPORTED", message: `import is not supported yet: "${text}"`, range: { from, to } });
  }
  diagnostics.sort((a, b) => a.range.from - b.range.from);
  return { ok: diagnostics.length === 0, declarations, diagnostics };
}
