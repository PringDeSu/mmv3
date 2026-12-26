import type { Tree } from "@lezer/common";
import type { Diagnostic } from "./diagnostic.ts";
import { Elaborator, type Declaration, type Scope } from "./elaborate.ts";
import type { Term } from "./kernel/index.ts";
import { Notation } from "./latex.ts";
import type { Macro, MacroTable } from "./macro.ts";
import { builtinMacros } from "./macros/index.ts";
import { readDocument, toParts, type Document } from "./markdown.ts";
import { normalizePath, resolvePath } from "./path.ts";
import { readSettings } from "./settings.ts";
import { nameKind, parse, toTree, type Program, type Range, type Token } from "./syntax/parse.ts";

/** 含有 Term，不能直接 JSON.stringify（共用的子樹展開後可能指數成長），請用 toJson。 */
export interface CheckResult {
  ok: boolean;                // 所有檔案都沒有任何錯誤
  declarations: Declaration[];
  inlines: Inline[];          // 同一個檔案的排在一起，依位置排序
  notation: Notation;         // 把 Term 轉成 LaTeX
  diagnostics: Diagnostic[];  // 設定檔和章節檔在最前，接著依檔案檢查的順序；同一個檔案內依位置排序
  /** 這個檔案看得到哪些檔案，包含它自己。章節檔和沒有檢查到的檔案是 undefined。 */
  visibleFiles(path: string): ReadonlySet<string> | undefined;
}

/** Markdown 說明文字裡的 term 或引用，規則見 docs/markdown.md。text 相同的，結果也相同。 */
export type Inline = {
  file: string;
  range: Range;               // 包含反引號
  text: string;               // 排版後的內容，包含開頭的 $ 或 @，連續的空白合併成一個
} & (
  | { kind: "term"; term: Term | undefined }                      // 有錯時是 undefined
  | { kind: "cite"; statement: Declaration | undefined }          // 找不到時是 undefined。它本身不一定通過，要看 ok。沒通過的 derive 可能沒有 statement
);

/** 讀取正規化後的路徑，讀不到時回傳 undefined。 */
export type ReadFile = (path: string) => string | undefined;

/** 驗證單獨一份原始碼，不能使用其他檔案。任何輸入都不會 throw，問題一律放在 diagnostics。 */
export function check(source: string): CheckResult {
  const entry = "main.mmv3";
  return checkProject(entry, (path) => (path === entry ? source : undefined));
}

/**
 * 驗證 entry 和它用到的所有檔案。entry 可以是普通檔或章節檔，規則見 docs/import.md。
 * 只有讀不到 entry 時會 throw，其餘問題一律放在 diagnostics。
 */
export function checkProject(entry: string, read: ReadFile): CheckResult {
  const path = normalizePath(entry);
  return checkFiles(path, read, new Map()) ?? unreadable(path);
}

/**
 * 驗證一本書，從設定檔的 entry 開始，可以使用設定檔列出的 macro，規則見 docs/macro.md。
 * macros 是所有可以啟用的 macro，省略時是內建的。它們的程式會在這裡執行，所以只能放信任的。
 * 只有讀不到設定檔時會 throw，其餘問題一律放在 diagnostics。
 */
export function checkBook(settingsPath: string, read: ReadFile, { macros: available = builtinMacros }: { macros?: readonly Macro[] } = {}): CheckResult {
  const path = normalizePath(settingsPath);
  const source = read(path) ?? unreadable(path);
  const { entry, macros, diagnostics } = readSettings(path, source, available);
  const result = entry === undefined ? undefined : checkFiles(entry, read, macros);
  if (entry !== undefined && !result) {
    diagnostics.push({ file: path, code: "FILE_NOT_FOUND", message: `cannot read "${entry}"`, range: { from: 0, to: 0 } });
  }
  if (!result) return { ok: false, declarations: [], inlines: [], notation: new Notation(), diagnostics, visibleFiles: () => undefined };
  return { ...result, ok: result.ok && diagnostics.length === 0, diagnostics: [...diagnostics, ...result.diagnostics] };
}

function unreadable(path: string): never {
  throw new Error(`cannot read "${path}"`);
}

/** entry 是正規化後的路徑，讀不到時回傳 undefined。 */
function checkFiles(entry: string, read: ReadFile, macros: MacroTable): CheckResult | undefined {
  const load = (path: string): File | undefined => {
    const source = read(path);
    return source === undefined ? undefined : new File(path, source);
  };
  const root = load(entry);
  if (!root) return undefined;

  const { chapters, listed } = expand(root, load);
  const files = [...chapters];
  const declarations: Declaration[] = [];
  const elaborator = new Elaborator(macros);
  const declaredIn = indexNames(listed);

  const dependencies: Map<string, string[]> = new Map();    // 已經開始處理的檔案，和它依賴的檔案
  const done: Set<string> = new Set();
  let previous: string | undefined;

  // 依章節的順序處理；章節等於替每個檔案自動 import 它的前一個檔案
  for (const start of listed.values()) {
    dependencies.set(start.path, previous === undefined ? [] : [previous]);
    previous = start.path;

    // 用 stack 而不是遞迴，避免很長的 import 鏈造成 stack overflow
    const stack = [{ file: start, next: 0 }];
    while (stack.length !== 0) {
      const top = stack[stack.length - 1]!;
      const { file } = top;
      const token = file.program.imports[top.next++];
      if (token) {
        const target = file.resolve(token);
        if (target === undefined) continue;
        if (dependencies.has(target) && !done.has(target)) {
          file.report("IMPORT_CYCLE", token, `import cycle: "${target}" already depends on this file`);
          continue;
        }
        if (listed.has(target) && !done.has(target)) {
          file.report("IMPORT_ORDER", token, `"${target}" comes after "${start.path}" in the chapter order`);
          continue;
        }
        if (!done.has(target)) {
          const imported = load(target);
          if (!imported) {
            file.report("FILE_NOT_FOUND", token, `cannot read "${target}"`);
            continue;
          }
          if (imported.isChapter) {
            file.report("IMPORT_CHAPTER", token, `"${target}" is a chapter file and can only be included by another chapter file`);
            continue;
          }
          dependencies.set(target, []);
          stack.push({ file: imported, next: 0 });
        }
        dependencies.get(file.path)!.push(target);
        continue;
      }

      // import 的檔案都處理完了，輪到這個檔案自己
      stack.pop();
      done.add(file.path);
      // 章節裡的檔案看得到之前處理過的所有檔案；其他檔案只看得到自己 import 的
      let visible: ReadonlySet<string> | undefined;     // 用到別的檔案的名稱時才計算
      const isVisible = (target: string) => file === start || (visible ??= reachable(file.path, dependencies)).has(target);
      const result = elaborator.elaborate(file.path, file.program.decls, { isVisible, declaredIn });
      file.add(result.diagnostics);
      files.push(file);
      for (const item of result.declarations) declarations.push(item);
    }
  }

  const inlines = readInlines(files, elaborator, declarations);
  const diagnostics = files.flatMap((file) => file.sortedDiagnostics());
  return {
    ok: diagnostics.length === 0,
    declarations,
    inlines,
    notation: elaborator.notation,
    diagnostics,
    visibleFiles: (path) => (done.has(path) ? reachable(path, dependencies) : undefined),
  };
}

/** 檔案裡的一個 include 或 import。 */
export interface FileLink {
  kind: "include" | "import";
  path: string | undefined;   // 正規化後的路徑，不管檔案存不存在。寫法不合法時是 undefined
  range: Range;               // 引號裡的路徑
}

/** 檔案直接 include 或 import 的檔案，依書寫順序。用來找出檔案屬於哪個章節檔，或在編輯器裡顯示連結。 */
export function fileLinks(path: string, source: string): FileLink[] {
  const { program: { includes, imports } } = new File(path, source);
  const toLinks = (kind: FileLink["kind"], tokens: readonly Token[]) =>
    tokens.map(({ text, from, to }): FileLink => ({ kind, path: resolvePath(path, text), range: { from, to } }));
  return [...toLinks("include", includes), ...toLinks("import", imports)].sort((a, b) => a.range.from - b.range.from);
}

/**
 * 檔案的語法樹，位置都是在檔案裡的位置。包含所有要檢查的區塊，以及說明文字裡的 term 和引用。
 * node 的名稱見 syntax/mmv3.grammar。給編輯器尋找某個位置是什麼名稱用。
 */
export function syntaxTree(path: string, source: string): Tree {
  return toTree(source, toParts(readDocument(path, source)));
}

/** 所有檔案都處理完後才呼叫，因為說明文字可以提到後面才宣告的名稱。 */
function readInlines(files: readonly File[], elaborator: Elaborator, declarations: readonly Declaration[]): Inline[] {
  const statements: Map<string, Declaration> = new Map();
  for (const declaration of declarations) {
    const { name, kind, ok } = declaration;
    // 沒通過的 derive 可能沒有 statement，但仍然找得到
    if ((kind !== "axiom" && kind !== "theorem") || name === undefined) continue;
    const known = statements.get(name);
    if (!known || (!known.ok && ok)) statements.set(name, declaration);     // 名稱重複時，選通過的那一個
  }
  return files.flatMap((file) => file.program.inlines.map((node, i): Inline => {
    const { range, text } = file.document.inlines[i]!;
    const base = { file: file.path, range, text };
    if (node.kind === "term") {
      const result = node.term && elaborator.readTerm(file.path, node.term);
      if (result) file.add(result.diagnostics);
      return { ...base, kind: "term", term: result?.term };
    }
    const { cite } = node;
    const statement = cite && statements.get(cite.text);
    if (cite && !statement) file.report("UNKNOWN_STATEMENT", cite, `unknown statement "${cite.text}"`);
    return { ...base, kind: "cite", statement };
  }));
}

class File {
  readonly path: string;
  readonly document: Document;
  readonly program: Program;
  readonly diagnostics: Diagnostic[] = [];

  constructor(path: string, source: string) {
    this.path = path;
    this.document = readDocument(path, source);
    this.program = parse(source, toParts(this.document));
    for (const { extra } of this.document.blocks) {
      if (extra) this.report("BLOCK_OPTION", extra, `unexpected "${source.slice(extra.from, extra.to)}" after "mmv3"`);
    }
    for (const range of this.program.errors) {
      const found = source.slice(range.from, Math.min(range.to, range.from + 40));
      this.report("SYNTAX_ERROR", range, found ? `unexpected "${found}"` : "something is missing here");
    }
    const { imports, decls } = this.program;
    const extra = imports[0] ?? decls[0]?.name ?? decls[0];
    if (this.isChapter && extra) this.report("CHAPTER_CONTENT", extra, "a chapter file can only contain include");
    // 同一個區塊裡的順序由 grammar 保證。照樣載入，才不會多出找不到名稱的錯誤
    const [first] = decls;
    const late = first && imports.find(({ from }) => from > first.from);
    if (late && !this.isChapter) this.report("IMPORT_POSITION", late, "import must come before the first declaration of the file");
  }

  get isChapter(): boolean {
    return this.program.includes.length !== 0;
  }

  report(code: string, { from, to }: Range, message: string): void {
    this.diagnostics.push({ file: this.path, code, message, range: { from, to } });
  }

  add(diagnostics: readonly Diagnostic[]): void {
    for (const item of diagnostics) this.diagnostics.push(item);
  }

  // 解析 import 或 include 的路徑，不合法時 report 並回傳 undefined
  resolve(token: Token): string | undefined {
    const target = resolvePath(this.path, token.text);
    if (target === undefined) this.report("PATH_INVALID", token, `path must start with "./" or "../": "${token.text}"`);
    return target;
  }

  sortedDiagnostics(): Diagnostic[] {
    return this.diagnostics.sort((a, b) => a.range.from - b.range.from);
  }
}

/** 把章節樹展開成有順序的普通檔。root 是普通檔時，結果就只有它自己。 */
function expand(root: File, load: (path: string) => File | undefined): { chapters: File[]; listed: Map<string, File> } {
  const chapters: Map<string, File> = new Map();
  const listed: Map<string, File> = new Map();
  const pending: { from: File; token: Token }[] = [];

  const add = (file: File) => {
    (file.isChapter ? chapters : listed).set(file.path, file);
    // 反過來放，pop 時才會依書寫順序，而且先走完巢狀的章節
    for (const token of file.program.includes.toReversed()) pending.push({ from: file, token });
  };

  add(root);
  while (pending.length !== 0) {
    const { from, token } = pending.pop()!;
    const target = from.resolve(token);
    if (target === undefined) continue;
    if (chapters.has(target) || listed.has(target)) {
      from.report("INCLUDE_DUPLICATE", token, `"${target}" is already included`);
      continue;
    }
    const file = load(target);
    if (file) add(file);
    else from.report("FILE_NOT_FOUND", token, `cannot read "${target}"`);
  }
  return { chapters: [...chapters.values()], listed };
}

/** 查某個名稱宣告在章節的哪個檔案，用來說明「還沒宣告就使用」的錯誤。 */
function indexNames(listed: ReadonlyMap<string, File>): Scope["declaredIn"] {
  let index: Map<string, string> | undefined;       // 真的有錯誤時才建立
  return (kind, name) => {
    index ??= new Map([...listed.values()].flatMap(({ path, program }) =>
      program.decls.map((decl) => [`${nameKind(decl)} ${decl.name?.text}`, path] as const)));
    return index.get(`${kind} ${name}`);
  };
}

/**
 * 從 path 看得到哪些檔案：自己，以及直接或間接依賴的。
 * 否則一個檔案漏寫 import 時，會不會通過要看別的檔案有沒有剛好先載入。
 */
function reachable(path: string, dependencies: ReadonlyMap<string, readonly string[]>): ReadonlySet<string> {
  const visible = new Set([path]);
  // Set 在走訪途中加入的元素也會被走訪到
  for (const seen of visible) for (const target of dependencies.get(seen) ?? []) visible.add(target);
  return visible;
}
