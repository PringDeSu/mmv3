import type { Declaration, LineDetail, StatementDetail } from "./elaborate.ts";
import type { Term } from "./kernel/index.ts";
import { codeBlocks } from "./markdown.ts";
import { show } from "./sentence.ts";

// 把 derive 寫成一般的定理，見 docs/macro.md。只產生文字，不修改檔案，也不影響檢查

const MAX_SYMBOLS = 1000;     // 每個 term 最多有幾個 symbol。Term 展開後可能指數成長

/**
 * 可以取代 declaration.range 的原始碼，結果和原本的 derive 相同，但不需要 macro。
 * source 是檢查時 declaration.file 的內容。換行是 "\n"，縮排和所在的那一行相同。
 *
 * 通過的 derive 都可以展開，除非有 term 太大。不能展開，或不是 derive 時是 undefined。
 */
export function expandDerive({ file, name, ok, range, derived, statement }: Declaration, source: string): string | undefined {
  if (!derived || !ok || name === undefined || !statement) return undefined;
  const text = toTheorem(name, statement);
  // 只有被截斷的 term 才有，名稱裡不能用
  if (text.includes("…")) return undefined;
  return text.replaceAll("\n", `\n${linePrefix(file, source, range.from)}`);
}

function toTheorem(name: string, { dvars, hyps, concl, proof }: StatementDetail): string {
  const distinct = dvars.map((group) => group.map((variable) => variable.name).join(" ")).join(", ");
  const premises = hyps.length === 0 ? "{}" : `{ ${hyps.map((hyp) => write(hyp!)).join(", ")} }`;
  return `theorem ${name}(${distinct}) ${premises} = ${write(concl!)}: by {\n${proof.map((line) => `  ${toLine(line)}\n`).join("")}}`;
}

function toLine({ name, cite, cited, subst, args }: LineDetail): string {
  // 在 hypotheses 裡的變數由 args 推得，不用寫
  const inferred = new Set(cited!.hyps.flatMap((hyp) => hyp.vars));
  const rest = subst.filter(([variable]) => !inferred.has(variable));
  const entries = rest.filter(([variable, term]) => term.sym !== variable).map(([variable, term]) => `${variable.name}: ${write(term)}`);
  if (entries.length < rest.length) entries.push("..");
  return `${[`${name}: ${cite}${entries.length === 0 ? "" : `[${entries.join(", ")}]`}`, ...args].join(" ")};`;
}

function write(term: Term): string {
  return show(term, MAX_SYMBOLS);
}

/** 接在後面的每一行開頭要有的內容：Markdown 的引用和清單的 ">" 或縮排，再加上這一行自己的縮排。 */
function linePrefix(path: string, source: string, offset: number): string {
  const line = source.lastIndexOf("\n", offset - 1) + 1;
  const content = codeBlocks(path, source).flatMap(({ content }) => content).find(({ from, to }) => from <= offset && offset < to);
  const start = Math.max(line, content?.from ?? line);
  return source.slice(line, start) + /^[ \t]*/.exec(source.slice(start, offset))![0];
}
