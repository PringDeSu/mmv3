import { NodeType, Tree, type SyntaxNode } from "@lezer/common";
import { parser } from "./parser.gen.ts";

// offset 是 UTF-16 的絕對位置，和 Lezer / CodeMirror 相同。
export interface Range {
  from: number;
  to: number;
}

export interface Token extends Range {
  text: string;
}

export interface Sentence extends Range {
  tokens: Token[];            // symbol 和 "("、")"，括號由 grammar 保證成對
}

// 語法有錯時仍會盡量產生 AST，缺少的部分是 undefined，並且 hasError 為 true。
interface DeclBase extends Range {
  hasError: boolean;
  name?: Token;
}

export interface TypeDecl extends DeclBase {
  kind: "type";
  color?: Token;
}

export interface SymbolDecl extends DeclBase {
  kind: "symbol";
  type?: Token;
  params: Token[];
  isVar: boolean;
  display?: Token;            // 不含引號
}

export interface StatementDecl extends DeclBase {
  kind: "statement";
  isAxiom: boolean;
  dvars: Token[][];
  hyps: Sentence[];
  concl?: Sentence;
  proof: ProofLine[];         // axiom 一定是空的
}

/** 用 macro 產生的定理。 */
export interface DeriveDecl extends DeclBase {
  kind: "derive";
  macro?: Token;
  sources: Token[];
}

export interface ProofLine extends Range {
  name?: Token;
  cite?: Token;
  subst: SubstEntry[];
  rest: boolean;              // 中括號裡有 ".."
  args: Token[];              // 含開頭的 ! 或 @
}

export interface SubstEntry extends Range {
  variable?: Token;
  term?: Sentence;
}

export type Decl = TypeDecl | SymbolDecl | StatementDecl | DeriveDecl;

/** 名稱的種類，每一種各自不可重複。 */
export type NameKind = "type" | "symbol" | "statement";

export function nameKind({ kind }: Decl): NameKind {
  return kind === "derive" ? "statement" : kind;
}

/** Markdown 說明文字裡的 term 或引用。寫錯時沒有 term 或 cite，錯誤在 errors。 */
export type InlineNode =
  | { kind: "term"; term: Sentence | undefined }
  | { kind: "cite"; cite: Token | undefined };

export interface Program {
  includes: Token[];          // 路徑，不含引號。不是空的就是章節檔
  imports: Token[];           // 同上
  decls: Decl[];
  inlines: InlineNode[];      // 每個 InlineTerm 和 InlineCite 一個，順序相同
  errors: Range[];            // 整份檔案的語法錯誤，包含宣告之外的
}

/** 檔案裡要讀的一個部分，可以分成很多段。top 是 grammar 裡的 @top。 */
export interface Part {
  top: "Program" | "InlineTerm" | "InlineCite";
  ranges: readonly Range[];
}

const parsers = {
  Program: parser,
  InlineTerm: parser.configure({ top: "InlineTerm" }),
  InlineCite: parser.configure({ top: "InlineCite" }),
};

/**
 * parts 要依書寫順序，而且不能重疊。各自 parse，寫到一半的不會影響後面的。
 * 結果合成同一棵樹，位置都是在 source 裡的位置。
 */
export function toTree(source: string, parts: readonly Part[]): Tree {
  const used = parts.filter(({ ranges }) => ranges.length !== 0);
  return new Tree(
    NodeType.none,
    used.map(({ top, ranges }) => parsers[top].parse(source, [], ranges)),
    used.map(({ ranges }) => ranges[0]!.from),      // 每棵樹的位置是從它自己的開頭算起
    source.length,
  );
}

/** 所有的 Program 依順序視為同一份檔案，但宣告不能跨越兩個。parts 省略時是整個 source。 */
export function parse(source: string, parts: readonly Part[] = [{ top: "Program", ranges: [{ from: 0, to: source.length }] }]): Program {
  const tree = toTree(source, parts);
  const tops = tree.topNode.getChildren("Program");
  return {
    includes: tops.flatMap((top) => paths(source, top, "IncludeDef")),
    imports: tops.flatMap((top) => paths(source, top, "ImportDef")),
    decls: tops.flatMap((top) => top.getChildren("Declaration")).flatMap((node) => {
      const child = node.firstChild;
      return (child && parseDecl(source, child)) ?? [];
    }),
    inlines: inlines(source, tree),
    errors: collectErrors(tree),
  };
}

/** 能不能在原始碼裡當作名稱，保留字不行。 */
export function isName(text: string): boolean {
  const { inlines: [inline], errors } = parse(text, [{ top: "InlineCite", ranges: [{ from: 0, to: text.length }] }]);
  // 前後的空白和註解會被略過，所以要和整個 text 比對
  return errors.length === 0 && inline?.kind === "cite" && inline.cite?.text === text;
}

function inlines(source: string, tree: Tree): InlineNode[] {
  const result: InlineNode[] = [];
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === "InlineTerm") result.push({ kind: "term", term: hasError(node) ? undefined : sentence(source, node) });
    if (node.name === "InlineCite") result.push({ kind: "cite", cite: hasError(node) ? undefined : token(source, node, "Cite") });
  }
  return result;
}

function paths(source: string, top: SyntaxNode, name: string): Token[] {
  return top.getChildren(name).flatMap((node) => node.getChildren("RawString").map((raw) => unquote(source, raw)));
}

function parseDecl(source: string, node: SyntaxNode): Decl | undefined {
  const base = { ...rangeOf(node), hasError: hasError(node), name: token(source, node, "Name") };
  switch (node.name) {
    case "TypeDef":
      return { kind: "type", ...base, color: token(source, node, "ColorCode") };
    case "SymbolDef":
      return {
        kind: "symbol",
        ...base,
        type: token(source, node, "Type"),
        params: tokens(source, node, "Parameter"),
        isVar: node.getChild("VarKeyword") !== null,
        display: displayString(source, node),
      };
    case "AxiomDef":
    case "TheoremDef":
      return {
        kind: "statement",
        ...base,
        isAxiom: node.name === "AxiomDef",
        dvars: node.getChildren("DvarRule").map((rule) => tokens(source, rule, "Var")),
        hyps: node.getChildren("Hypothesis").map((hyp) => sentence(source, hyp)),
        concl: optionalSentence(source, node, "Assertion"),
        proof: node.getChildren("ProofLine").map((line) => parseProofLine(source, line)),
      };
    case "DeriveDef":
      return { kind: "derive", ...base, macro: token(source, node, "Macro"), sources: tokens(source, node, "Cite") };
  }
  return undefined;
}

function parseProofLine(source: string, node: SyntaxNode): ProofLine {
  return {
    ...rangeOf(node),
    name: token(source, node, "Name"),
    cite: token(source, node, "Cite"),
    subst: node.getChildren("VarTableEntry").map((entry) => ({
      ...rangeOf(entry),
      variable: token(source, entry, "Var"),
      term: optionalSentence(source, entry, "Replacement"),
    })),
    rest: node.getChild("Rest") !== null,
    args: tokens(source, node, "Arg"),
  };
}

function rangeOf({ from, to }: Range): Range {
  return { from, to };
}

function toToken(source: string, { from, to }: Range): Token {
  return { from, to, text: source.slice(from, to) };
}

function token(source: string, node: SyntaxNode, name: string): Token | undefined {
  const child = node.getChild(name);
  return child ? toToken(source, child) : undefined;
}

function tokens(source: string, node: SyntaxNode, name: string): Token[] {
  return node.getChildren(name).map((child) => toToken(source, child));
}

function sentence(source: string, node: SyntaxNode): Sentence {
  const result: Token[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    // 句子中間可能有註解，語法有錯時還會有 error node
    if (!child.type.isError && child.name !== "Comment") result.push(toToken(source, child));
  }
  return { ...rangeOf(node), tokens: result };
}

function optionalSentence(source: string, node: SyntaxNode, name: string): Sentence | undefined {
  const child = node.getChild(name);
  return child ? sentence(source, child) : undefined;
}

function displayString(source: string, node: SyntaxNode): Token | undefined {
  const raw = node.getChild("RawString");
  return raw ? unquote(source, raw) : undefined;
}

function unquote(source: string, { from, to }: Range): Token {
  return toToken(source, { from: from + 1, to: to - 1 });
}

function hasError(node: SyntaxNode): boolean {
  let found = false;
  node.cursor().iterate((n) => {
    if (n.type.isError) found = true;
    return !found;
  });
  return found;
}

function collectErrors(tree: Tree): Range[] {
  const errors: Range[] = [];
  tree.iterate({
    enter: (node) => {
      if (node.type.isError) errors.push(rangeOf(node));
    },
  });
  return errors;
}
