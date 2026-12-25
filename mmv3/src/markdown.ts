import type { SyntaxNode } from "@lezer/common";
import { parser } from "@lezer/markdown";
import type { Part, Range } from "./syntax/parse.ts";

// 決定 .mmv3.md 裡哪些部分是 mmv3，規則見 docs/markdown.md

/** 一段連續的 mmv3 原始碼。 */
export interface CodeBlock {
  range: Range;               // 整個區塊，包含 ``` 那兩行
  /** 原始碼的位置。區塊在引用或清單裡時，每一行各一段，不含前面的 ">" 或縮排。沒有內容時是空的。 */
  content: Range[];
  extra?: Range;              // 語言 mmv3 後面多餘的文字，保留給以後使用
}

/** 說明文字裡的 `$imp ph ps` 或 `@syl`。 */
export interface InlineCode {
  kind: "term" | "cite";
  range: Range;               // 包含反引號
  content: Range[];           // $ 或 @ 後面的內容。在引用裡跨越很多行時分成很多段，不含 ">"
  text: string;               // 排版後的內容，包含 $ 或 @，連續的空白合併成一個
}

export interface Document {
  blocks: CodeBlock[];
  inlines: InlineCode[];
}

/** 檔案裡的 mmv3，依書寫順序。只有 .mmv3.md 是 Markdown，其他檔案整份就是一個區塊。 */
export function readDocument(path: string, source: string): Document {
  if (!path.endsWith(".mmv3.md")) {
    const range = { from: 0, to: source.length };
    return { blocks: [{ range, content: [range] }], inlines: [] };
  }
  const blocks: CodeBlock[] = [];
  const inlines: InlineCode[] = [];
  parser.parse(source).iterate({
    enter: ({ name, node }) => {
      if (name === "FencedCode") {
        const block = toBlock(source, node);
        if (block) blocks.push(block);
      } else if (name === "InlineCode") {
        const inline = toInline(source, node);
        if (inline) inlines.push(inline);
      }
    },
  });
  return { blocks, inlines };
}

/** 檔案裡要檢查的區塊，依書寫順序。 */
export function codeBlocks(path: string, source: string): CodeBlock[] {
  return readDocument(path, source).blocks;
}

/** 依書寫順序。區塊裡不會有行內程式碼，所以不會重疊。 */
export function toParts({ blocks, inlines }: Document): Part[] {
  return [
    ...blocks.map(({ content }): Part => ({ top: "Program", ranges: content })),
    ...inlines.map(({ kind, content }): Part => ({ top: kind === "term" ? "InlineTerm" : "InlineCite", ranges: content })),
  ].filter(({ ranges }) => ranges.length !== 0).sort((a, b) => a.ranges[0]!.from - b.ranges[0]!.from);
}

function toBlock(source: string, node: SyntaxNode): CodeBlock | undefined {
  const info = node.getChild("CodeInfo");
  const [, language, space] = /^(\S+)(\s*)/.exec(info ? source.slice(info.from, info.to) : "") ?? [];
  if (!info || language !== "mmv3") return undefined;
  const block: CodeBlock = {
    range: { from: node.from, to: node.to },
    content: node.getChildren("CodeText").map(({ from, to }) => ({ from, to })),
  };
  const from = info.from + language.length + space!.length;
  if (from < info.to) block.extra = { from, to: info.to };
  return block;
}

function toInline(source: string, node: SyntaxNode): InlineCode | undefined {
  // 扣掉前後的反引號，和跨行時每一行開頭的 ">"
  const content: Range[] = [];
  let from: number | undefined;
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (from !== undefined && from < child.from) content.push({ from, to: child.from });
    from = child.to;
  }
  const raw = content.map(({ from, to }) => source.slice(from, to)).join("").replace(/\r?\n/g, " ");
  // CommonMark 規定前後都有空白時，各去掉一個。所以只在前面多一個空白，就不是以 $ 或 @ 開頭
  const text = raw.startsWith(" ") && raw.endsWith(" ") && raw.trim() !== "" ? raw.slice(1, -1) : raw;
  if (!/^[$@]\s*\S/.test(text)) return undefined;
  const first = content.find(({ from, to }) => source.slice(from, to).trim() !== "")!;
  first.from = source.indexOf(text[0]!, first.from) + 1;
  return {
    kind: text.startsWith("$") ? "term" : "cite",
    range: { from: node.from, to: node.to },
    content: content.slice(content.indexOf(first)).filter(({ from, to }) => from < to),
    text: text.replace(/\s+/g, " ").trim(),
  };
}
