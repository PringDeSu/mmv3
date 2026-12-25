import { parser } from "@lezer/markdown";
import type { Range } from "./syntax/parse.ts";

/** 一段連續的 mmv3 原始碼。規則見 docs/markdown.md。 */
export interface CodeBlock {
  range: Range;               // 整個區塊，包含 ``` 那兩行
  /** 原始碼的位置。區塊在引用或清單裡時，每一行各一段，不含前面的 ">" 或縮排。沒有內容時是空的。 */
  content: Range[];
  extra?: Range;              // 語言 mmv3 後面多餘的文字，保留給以後使用
}

/** 檔案裡要檢查的區塊，依書寫順序。只有 .mmv3.md 是 Markdown，其他檔案整份就是一個區塊。 */
export function codeBlocks(path: string, source: string): CodeBlock[] {
  if (!path.endsWith(".mmv3.md")) {
    const range = { from: 0, to: source.length };
    return [{ range, content: [range] }];
  }
  const blocks: CodeBlock[] = [];
  parser.parse(source).iterate({
    enter: ({ name, node }) => {
      if (name !== "FencedCode") return;
      const info = node.getChild("CodeInfo");
      const [, language, space] = /^(\S+)(\s*)/.exec(info ? source.slice(info.from, info.to) : "") ?? [];
      if (!info || language !== "mmv3") return;
      const block: CodeBlock = {
        range: { from: node.from, to: node.to },
        content: node.getChildren("CodeText").map(({ from, to }) => ({ from, to })),
      };
      const from = info.from + language.length + space!.length;
      if (from < info.to) block.extra = { from, to: info.to };
      blocks.push(block);
    },
  });
  return blocks;
}
