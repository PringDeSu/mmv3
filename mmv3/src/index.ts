// 對外的 API。這裡沒有匯出的東西都是內部細節，隨時可能改變。
// 這個檔案用到的模組不能依賴 Node 或 DOM，由 tsconfig.core.json 檢查。

export { check, checkBook, checkProject, fileLinks, syntaxTree, type CheckResult, type FileLink, type Inline, type ReadFile } from "./check.ts";
export type { Diagnostic } from "./diagnostic.ts";
export type { ArgCheck, Declaration, LineDetail, StatementDetail } from "./elaborate.ts";
export { expandDerive } from "./expand.ts";
export { toJson } from "./json.ts";
export type { JsonDeclaration, JsonLine, JsonResult, JsonStatement, JsonSymbol, JsonTerm } from "./json.ts";
export type { Sym, Term, Type } from "./kernel/index.ts";
export type { Notation } from "./latex.ts";
export type { DerivedLine, DerivedTheorem, Macro, MacroContext, SourceTheorem } from "./macro.ts";
export { builtinMacros } from "./macros/index.ts";
export { codeBlocks, type CodeBlock } from "./markdown.ts";
export { normalizePath, resolvePath } from "./path.ts";
export { show } from "./sentence.ts";
export { bookEntry, isBookSettings } from "./settings.ts";
export type { Range } from "./syntax/parse.ts";
/** Lezer parser，給 CodeMirror 之類的編輯器上色用。 */
export { parser } from "./syntax/parser.gen.ts";
