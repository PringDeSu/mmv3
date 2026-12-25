import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkProject } from "../src/check.ts";
import { codeBlocks } from "../src/markdown.ts";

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

test("寫到一半的 Markdown 不會 throw，位置都在檔案裡", () => {
  const read = (path: string) => readFileSync(new URL(`fixtures/${path}`, import.meta.url), "utf8");
  for (const source of [read("valid/markdown-book/base.mmv3.md"), read("invalid/markdown.mmv3.md")]) {
    for (let end = 0; end <= source.length; end++) {
      const { declarations, diagnostics } = checkProject("a.mmv3.md", () => source.slice(0, end));
      for (const { range } of [...declarations, ...diagnostics]) assert.ok(0 <= range.from && range.from <= range.to && range.to <= end);
    }
  }
});
