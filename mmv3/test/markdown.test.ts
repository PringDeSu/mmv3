import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkProject, syntaxTree } from "../src/check.ts";
import { codeBlocks, readDocument } from "../src/markdown.ts";
import { show } from "../src/sentence.ts";

const base = 'type wff #000000; var wff ph() = "p"; axiom ax() {} = ph;';
const theorem = (name: string, cite: string) => `theorem ${name}() {} = ph: by { qed: ${cite}[ph: ph]; }`;
const block = (source: string, language = "mmv3") => `\`\`\`${language}\n${source}\n\`\`\`\n`;

/** 每個區塊的內容。引用和清單裡的每一行是分開的一段，這裡接在一起。 */
function contents(source: string, path = "a.mmv3.md"): string[] {
  return codeBlocks(path, source).map(({ content }) => content.map(({ from, to }) => source.slice(from, to)).join(""));
}

/** 從 main.mmv3.md 開始檢查，回傳通過的宣告，以及每個錯誤的 [檔案, code, 標示的文字]。 */
function check(files: Record<string, string>, entry = "main.mmv3.md") {
  const { declarations, diagnostics } = checkProject(entry, (path) => files[path]);
  return {
    passed: declarations.filter(({ ok }) => ok).map(({ name }) => name),
    errors: diagnostics.map(({ file, code, range }) => [file, code, files[file]!.slice(range.from, range.to)]),
  };
}

test("只有 .mmv3.md 是 Markdown，其他檔案整份是一個區塊", () => {
  const source = `# 標題\n${block("type a #000000;")}`;
  assert.deepEqual(contents(source), ["type a #000000;"]);
  for (const path of ["a.mmv3", "a.md", "mmv3.md", "a.mmv3.md.mmv3", "a"]) assert.deepEqual(contents(source, path), [source]);
  assert.deepEqual([contents(""), contents("只有說明")], [[], []]);
});

test("只讀語言是 mmv3 的區塊", () => {
  const others = ["", "text", "mmv", "mmv32", "MMV3", "js mmv3"].map((language) => block("x", language)).join("\n");
  assert.deepEqual(contents(`${others}\n    mmv3 縮排的程式碼\n\n行內的 \`mmv3\`\n\n${block("y")}`), ["y"]);
});

test("依 CommonMark 判斷什麼是區塊", () => {
  assert.deepEqual(contents("~~~mmv3\na\n~~~\n\n````mmv3\nb\n```\nc\n````\n\n```  mmv3  \nd\n```"), ["a", "b\n```\nc", "d"]);
  assert.deepEqual(contents("- 清單\n\n  ```mmv3\n  a\n    b\n  ```\n\n> > ```mmv3\n> > c\n> > d\n> > ```"), ["a\n  b", "c\nd"]);
  assert.deepEqual(contents("```mmv3\n```\n\n```mmv3\n沒有結尾"), ["", "沒有結尾"]);
  // 預覽時看不到，所以不能檢查
  assert.deepEqual(contents(`<!--\n${block("axiom hidden() {} = ph;")}-->`), []);
});

test("區塊的範圍包含前後的 ```", () => {
  const source = `前言\n\n${block("a")}\n後記`;
  assert.deepEqual(codeBlocks("a.mmv3.md", source).map(({ range }) => source.slice(range.from, range.to)), [block("a").trimEnd()]);
});

test("後面的區塊看得到前面的，說明文字不影響內容", () => {
  assert.deepEqual(check({ "main.mmv3.md": `# axiom fake() {} = ph;\n${block(base)}\n" // {\n\n${block(theorem("t", "ax"))}` }), {
    passed: ["wff", "ph", "ax", "t"], errors: [],
  });
  assert.deepEqual(check({ "main.mmv3.md": `${block(theorem("t", "ax"))}\n${block(base)}` }).errors[0], ["main.mmv3.md", "UNKNOWN_SYMBOL", "ph"]);
});

test("引用和清單裡的內容，每一行不會黏在一起，位置是原檔的位置", () => {
  const quoted = `${block(base)}\n> \`\`\`mmv3\n> axiom a() { ph // 註解\n> } =\n> ph;\n> axiom b() {} = nope;\n> \`\`\`\n`;
  for (const source of [quoted, quoted.replaceAll("\n", "\r\n")]) {
    assert.deepEqual(check({ "main.mmv3.md": source }), {
      passed: ["wff", "ph", "ax", "a"], errors: [["main.mmv3.md", "UNKNOWN_SYMBOL", "nope"]],
    });
  }
});

test("寫到一半的區塊不影響後面的，宣告不能跨越區塊", () => {
  const { passed, errors } = check({ "main.mmv3.md": `${block(base)}\n${block("theorem half() {} = ph: by {")}\n${block("qed: ax[ph: ph]; }")}\n${block(theorem("t", "ax"))}` });
  assert.deepEqual(passed, ["wff", "ph", "ax", "t"]);
  assert.deepEqual([...new Set(errors.map(([, code]) => code))], ["SYNTAX_ERROR"]);
});

test("mmv3 後面不能有其他文字，內容仍會檢查", () => {
  assert.deepEqual(check({ "main.mmv3.md": block(base, "mmv3  ignore this ") }), {
    passed: ["wff", "ph", "ax"], errors: [["main.mmv3.md", "BLOCK_OPTION", "ignore this"]],
  });
});

test("兩種格式可以互相 import", () => {
  assert.deepEqual(check({
    "main.mmv3.md": `說明\n${block('import "./a.mmv3";')}\n${block(theorem("t", "a"))}`,
    "a.mmv3": `import "./base.mmv3.md"; ${theorem("a", "ax")}`,
    "base.mmv3.md": block(base),
  }), { passed: ["wff", "ph", "ax", "a", "t"], errors: [] });
});

test("import 要在整個檔案的第一個宣告之前", () => {
  const files = { "base.mmv3": base, "main.mmv3.md": `${block("type nat #000000;")}\n${block(`import "./base.mmv3"; ${theorem("t", "ax")}`)}` };
  assert.deepEqual(check(files), {
    passed: ["wff", "ph", "ax", "nat", "t"], errors: [["main.mmv3.md", "IMPORT_POSITION", "./base.mmv3"]],
  });
});

test("章節檔可以分成很多區塊，也可以包含沒有區塊的檔案", () => {
  const files = { "preface.mmv3.md": "# 前言", "base.mmv3": base, "a.mmv3.md": block(theorem("a", "ax")) };
  const chapter = `# 書\n${block('include "./preface.mmv3.md", "./base.mmv3";')}\n第一章\n${block('include "./a.mmv3.md";')}`;
  assert.deepEqual(check({ ...files, "main.mmv3.md": chapter }), { passed: ["wff", "ph", "ax", "a"], errors: [] });
  assert.deepEqual(check({ ...files, "main.mmv3.md": `${chapter}\n${block(theorem("b", "a"))}` }).errors, [["main.mmv3.md", "CHAPTER_CONTENT", "b"]]);
});

// 說明文字裡的 term 和引用

/** 每個行內物件的 text，和它的內容在原檔的樣子。每一段以 | 分開。 */
function inlines(source: string, path = "a.mmv3.md"): [string, string][] {
  return readDocument(path, source).inlines.map(({ text, content }) => [text, content.map(({ from, to }) => source.slice(from, to)).join("|")]);
}

test("以 $ 或 @ 開頭的行內程式碼是 term 或引用", () => {
  assert.deepEqual(inlines("由 `@syl` 和 `$imp ph ps` 得到 `imp`"), [["@syl", "syl"], ["$imp ph ps", "imp ph ps"]]);
  assert.deepEqual(inlines("# `$a`\n\n- **`@b`** [`$c`](x)\n\n| `$d` |\n|---|").map(([text]) => text), ["$a", "@b", "$c", "$d"]);
  // 依 CommonMark，前後都有空白時各去掉一個，所以只在前面多一個空白的是一般的程式碼
  assert.deepEqual(inlines("`` $a `` ` @b ` ` $HOME` `  $c  `"), [["$a", "a "], ["@b", "b "]]);
  assert.deepEqual(inlines("`$` `@` `$ ` `a$b` \\`$a` <!-- `$a` --> $a$\n\n    `$a`\n\n```text\n`$a`\n```"), []);
  assert.deepEqual(inlines("`$a`", "a.mmv3"), []);
});

test("行內物件跨越很多行時，不包含引用的 >", () => {
  for (const newline of ["\n", "\r\n"]) {
    const source = ["> 由 `$imp ph", "> ps`", "", "- `@", "  ax`"].join(newline);
    assert.deepEqual(inlines(source), [["$imp ph ps", `imp ph${newline}| ps`], ["@ ax", `${newline}  ax`]]);
  }
});

const logic = `${base} var wff ps() = "q"; wff imp(wff, wff) = "$0 -> $1";`;

/** 每個行內物件的檔案、text 和結果，以及錯誤。 */
function checkInlines(files: Record<string, string>, entry = "main.mmv3.md") {
  const result = checkProject(entry, (path) => files[path]);
  return {
    ok: result.ok,
    inlines: result.inlines.map((inline) => [inline.file, inline.text,
      inline.kind === "term" ? inline.term && show(inline.term) : inline.statement && `${inline.statement.file} ${inline.statement.ok}`]),
    errors: result.diagnostics.map(({ file, code, range }) => [file, code, files[file]!.slice(range.from, range.to)]),
    failed: result.declarations.filter(({ ok }) => !ok).map(({ name }) => name),
  };
}

test("行內物件可以使用整本書的名稱，不受順序和 import 限制", () => {
  const files = {
    "main.mmv3.md": `目標是 \`@t\`\n${block('include "./a.mmv3.md", "./b.mmv3";')}`,
    "a.mmv3.md": `\`$imp ph (ps)\` 和 \`@late\`\n${block(`import "./lib.mmv3.md"; ${logic}`)}`,
    "b.mmv3": `${theorem("t", "ax")} axiom late() {} = ps;`,
    "lib.mmv3.md": `\`$ps\`\n${block("type nat #000000;")}`,
  };
  assert.deepEqual(checkInlines(files), {
    ok: true, errors: [], failed: [],
    inlines: [["main.mmv3.md", "@t", "b.mmv3 true"], ["lib.mmv3.md", "$ps", "ps"], ["a.mmv3.md", "$imp ph (ps)", "imp ph ps"], ["a.mmv3.md", "@late", "b.mmv3 true"]],
  });
});

test("行內物件有錯時，位置在原檔裡，不影響宣告", () => {
  const terms = ["$imp ph", "$imp ph ps ch", "$nope", "$(ph", "$ph;", "@nope", "@types/node", "@ax"];
  const source = `${terms.map((text) => `\`${text}\``).join("\n")}\n\n${block(logic)}\n> \`$imp ph\n> nope\``;
  const { ok, inlines, errors, failed } = checkInlines({ "main.mmv3.md": source });
  assert.deepEqual([ok, failed], [false, []]);
  assert.deepEqual(inlines.map(([, text, result]) => [text, result]), [
    ...terms.slice(0, -1).map((text) => [text, undefined]), ["@ax", "main.mmv3.md true"], ["$imp ph nope", undefined],
  ]);
  assert.deepEqual(errors.map(([, code, text]) => [code, text]), [
    ["TERM_ARITY", "imp"], ["TERM_EXTRA", "ch"], ["UNKNOWN_SYMBOL", "nope"], ["SYNTAX_ERROR", ""], ["SYNTAX_ERROR", ";"],
    ["UNKNOWN_STATEMENT", "nope"], ["SYNTAX_ERROR", "/"], ["UNKNOWN_SYMBOL", "nope"],
  ]);
});

test("引用還沒通過的定理不算錯，名稱重複時選通過的", () => {
  const bad = "theorem t() {} = ph: by { qed: nope; }";
  const mention = (source: string) => checkInlines({ "main.mmv3.md": `\`@t\`\n${block(`${logic} ${source}`)}` });
  assert.deepEqual(mention(bad).inlines, [["main.mmv3.md", "@t", "main.mmv3.md false"]]);
  assert.deepEqual(mention(bad).errors, [["main.mmv3.md", "UNKNOWN_STATEMENT", "nope"]]);
  assert.deepEqual(mention("theorem t() {} = ph: by {").inlines, [["main.mmv3.md", "@t", "main.mmv3.md false"]]);
  assert.deepEqual(mention(`${bad} ${theorem("t", "ax")}`).inlines, [["main.mmv3.md", "@t", "main.mmv3.md true"]]);
  // symbol 有錯時不知道它的內容，不能使用
  assert.deepEqual(checkInlines({ "main.mmv3.md": `\`$x\`\n${block('wff x() = "x";')}` }).errors.map(([, code]) => code), ["UNKNOWN_SYMBOL", "UNKNOWN_TYPE"]);
});

test("語法樹包含區塊和行內物件，位置是原檔的位置", () => {
  const source = `由 \`@syl\` 得到\n\n> \`\`\`mmv3\n> theorem t() {\n> } = imp ph: by { qed: ax !0; }\n> \`\`\`\n\n\`$(ps)\` ${block("x")}`;
  const names: string[] = [];
  syntaxTree("a.mmv3.md", source).iterate({
    enter: ({ name, from, to, node }) => { if (/^(Cite|Symbol|Arg)$/.test(name)) names.push(`${node.parent!.name}/${name} ${source.slice(from, to)}`); },
  });
  assert.deepEqual(names, ["InlineCite/Cite syl", "Assertion/Symbol imp", "Assertion/Symbol ph", "ProofLine/Cite ax", "ProofLine/Arg !0", "InlineTerm/Symbol ps"]);
  assert.equal(syntaxTree("a.mmv3", "type a #000000;").topNode.firstChild?.name, "Program");
});

test("寫到一半的 Markdown 不會 throw，位置都在檔案裡", () => {
  const read = (path: string) => readFileSync(new URL(`fixtures/${path}`, import.meta.url), "utf8");
  for (const source of [read("valid/markdown-book/base.mmv3.md"), read("invalid/markdown.mmv3.md")]) {
    for (let end = 0; end <= source.length; end++) {
      const { declarations, diagnostics, inlines } = checkProject("a.mmv3.md", () => source.slice(0, end));
      for (const { range } of [...declarations, ...diagnostics, ...inlines]) assert.ok(0 <= range.from && range.from <= range.to && range.to <= end);
      for (const { name, nameRange } of declarations) assert.equal(nameRange && source.slice(nameRange.from, nameRange.to), name);
    }
  }
});
