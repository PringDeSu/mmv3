import assert from "node:assert/strict";
import { test } from "node:test";
import { checkProject, fileLinks } from "../src/check.ts";
import { normalizePath, resolvePath } from "../src/path.ts";

const base = 'type wff #000000; var wff ph() = "p"; axiom ax() {} = ph;';

/** 從 main.mmv3 開始檢查，回傳每個錯誤的 [檔案, code, 標示的文字]。 */
function errors(files: Record<string, string>, entry = "main.mmv3") {
  const reads: string[] = [];
  const { ok, diagnostics, declarations } = checkProject(entry, (path) => {
    reads.push(path);
    return files[path];
  });
  assert.equal(ok, diagnostics.length === 0);
  return {
    reads,
    declarations,
    messages: diagnostics.map((d) => d.message),
    order: [...new Set(declarations.map((d) => d.file))],
    errors: diagnostics.map(({ file, code, range }) => [file, code, files[file]!.slice(range.from, range.to)]),
  };
}

test("路徑正規化", () => {
  const cases = { "a/./b//c": "a/b/c", "a/../b": "b", "../a": "../a", "a/../../b": "../b", "/a/../../b": "/b", "./a": "a" };
  for (const [path, expected] of Object.entries(cases)) assert.equal(normalizePath(path), expected);
  assert.equal(resolvePath("x/y/main.mmv3", "../base.mmv3"), "x/base.mmv3");
  assert.equal(resolvePath("main.mmv3", "./lib/a.mmv3"), "lib/a.mmv3");
  assert.equal(resolvePath("/x/main.mmv3", "../a.mmv3"), "/a.mmv3");
  for (const specifier of ["a.mmv3", "/a.mmv3", ".../a", "", ".", "@std/a"]) assert.equal(resolvePath("main.mmv3", specifier), undefined);
});

test("diamond：共同的檔案只載入一次，順序是被 import 的在前", () => {
  const result = errors({
    "main.mmv3": 'import "./a.mmv3", "./b.mmv3"; theorem t() {} = ph: by { 0: a; qed: b; }',
    "a.mmv3": 'import "./base.mmv3"; theorem a() {} = ph: by { qed: ax[ph: ph]; }',
    "b.mmv3": 'import "./x/../base.mmv3"; theorem b() {} = ph: by { qed: ax[ph: ph]; }',
    "base.mmv3": base,
  });
  // a、b 的結論都含有變數 ph，所以引用時要寫出 substitution
  assert.deepEqual(result.errors, [["main.mmv3", "SUBST_MISSING", "a"], ["main.mmv3", "SUBST_MISSING", "b"]]);
  assert.deepEqual(result.reads, ["main.mmv3", "a.mmv3", "base.mmv3", "b.mmv3"]);
  assert.deepEqual(result.order, ["base.mmv3", "a.mmv3", "b.mmv3", "main.mmv3"]);
});

test("看得到間接 import 的內容", () => {
  assert.deepEqual(errors({
    "main.mmv3": 'import "./a.mmv3"; theorem t() {} = ph: by { qed: ax[ph: ph]; }',
    "a.mmv3": 'import "./base.mmv3";',
    "base.mmv3": base,
  }).errors, []);
});

test("看不到沒有 import 的檔案，即使它已經先載入", () => {
  const { errors: found, messages } = errors({
    "main.mmv3": 'import "./base.mmv3", "./b.mmv3";',
    "b.mmv3": "axiom b() {} = ph;",
    "base.mmv3": base,
  });
  assert.deepEqual(found, [["b.mmv3", "UNKNOWN_SYMBOL", "ph"]]);
  assert.match(messages[0]!, /declared in "base\.mmv3", which this file does not import/);
});

test("不同檔案宣告同一個名稱", () => {
  const { errors: found, messages } = errors({
    "main.mmv3": 'import "./a.mmv3", "./b.mmv3";',
    "a.mmv3": base,
    "b.mmv3": "type wff #000000;",
  });
  assert.deepEqual(found, [["b.mmv3", "DUPLICATE_NAME", "wff"]]);
  assert.match(messages[0]!, /already declared in "a\.mmv3"/);
});

test("循環 import", () => {
  assert.deepEqual(errors({ "main.mmv3": 'import "./main.mmv3";' }).errors, [["main.mmv3", "IMPORT_CYCLE", "./main.mmv3"]]);
  assert.deepEqual(errors({
    "main.mmv3": 'import "./a.mmv3";',
    "a.mmv3": 'import "./b.mmv3";',
    "b.mmv3": 'import "./a.mmv3";',
  }, "./main.mmv3").errors, [["b.mmv3", "IMPORT_CYCLE", "./a.mmv3"]]);
});

test("找不到的檔案與不合法的路徑", () => {
  assert.deepEqual(errors({ "main.mmv3": 'import "./nope.mmv3", "base.mmv3";', "base.mmv3": base }).errors, [
    ["main.mmv3", "FILE_NOT_FOUND", "./nope.mmv3"], ["main.mmv3", "PATH_INVALID", "base.mmv3"],
  ]);
  assert.throws(() => checkProject("nope.mmv3", () => undefined), /cannot read "nope\.mmv3"/);
});

test("被 import 的檔案有錯時，其他宣告仍可使用，但不能引用沒通過的定理", () => {
  const files = { "a.mmv3": `${base} theorem bad() {} = ph: by { qed: nope; }` };
  assert.deepEqual(errors({ ...files, "main.mmv3": 'import "./a.mmv3"; theorem t() {} = ph: by { qed: ax[ph: ph]; }' }).errors, [
    ["a.mmv3", "UNKNOWN_STATEMENT", "nope"],
  ]);
  assert.deepEqual(errors({ ...files, "main.mmv3": 'import "./a.mmv3"; theorem t() {} = ph: by { qed: bad[ph: ph]; }' }).errors, [
    ["a.mmv3", "UNKNOWN_STATEMENT", "nope"], ["main.mmv3", "UNKNOWN_STATEMENT", "bad"],
  ]);
});

// 章節檔

/** 用一個 statement 證明另一個，兩者的命題都是 ph。 */
const theorem = (name: string, cite: string) => `theorem ${name}() {} = ph: by { qed: ${cite}[ph: ph]; }`;

test("章節裡的檔案看得到前面所有檔案，不用寫 import", () => {
  const result = errors({
    "book.mmv3": 'include "./base.mmv3", "./c1/chapter.mmv3"; include "./c2/chapter.mmv3";',
    "base.mmv3": base,
    "c1/chapter.mmv3": 'include "./a.mmv3", "./b.mmv3";',
    "c1/a.mmv3": theorem("a", "ax"),
    "c1/b.mmv3": theorem("b", "a"),
    "c2/chapter.mmv3": 'include "./c.mmv3";',
    "c2/c.mmv3": theorem("c", "b"),
  }, "book.mmv3");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.order, ["base.mmv3", "c1/a.mmv3", "c1/b.mmv3", "c2/c.mmv3"]);
});

test("用到章節中排在後面的定理", () => {
  const { errors: found, messages } = errors({
    "book.mmv3": 'include "./base.mmv3", "./a.mmv3", "./b.mmv3";',
    "base.mmv3": base,
    "a.mmv3": theorem("a", "b"),
    "b.mmv3": theorem("b", "ax"),
  }, "book.mmv3");
  assert.deepEqual(found, [["a.mmv3", "UNKNOWN_STATEMENT", "b"]]);
  assert.match(messages[0]!, /cannot be used before its declaration in "b\.mmv3"/);
});

test("章節裡的檔案可以 import 前面的檔案，不能 import 後面的或自己", () => {
  const book = {
    "book.mmv3": 'include "./base.mmv3", "./a.mmv3", "./b.mmv3";',
    "base.mmv3": base,
    "b.mmv3": theorem("b", "ax"),
  };
  assert.deepEqual(errors({ ...book, "a.mmv3": 'import "./base.mmv3";' }, "book.mmv3").errors, []);
  assert.deepEqual(errors({ ...book, "a.mmv3": 'import "./b.mmv3", "./a.mmv3";' }, "book.mmv3").errors, [
    ["a.mmv3", "IMPORT_ORDER", "./b.mmv3"], ["a.mmv3", "IMPORT_CYCLE", "./a.mmv3"],
  ]);
  // 透過沒列在章節裡的檔案間接 import 也一樣
  assert.deepEqual(errors({ ...book, "a.mmv3": 'import "./x.mmv3";', "x.mmv3": 'import "./b.mmv3";' }, "book.mmv3").errors, [
    ["x.mmv3", "IMPORT_ORDER", "./b.mmv3"],
  ]);
});

test("章節裡的檔案 import 沒列出的檔案時，那個檔案只看得到自己 import 的", () => {
  const book = {
    "book.mmv3": 'include "./base.mmv3", "./a.mmv3", "./b.mmv3";',
    "base.mmv3": base,
    "a.mmv3": `import "./x.mmv3"; ${theorem("a", "x")}`,
    "b.mmv3": theorem("b", "x"),        // 看得到 a，所以也看得到 a import 的 x
  };
  const good = errors({ ...book, "x.mmv3": `import "./base.mmv3"; ${theorem("x", "ax")}` }, "book.mmv3");
  assert.deepEqual([good.errors, good.order], [[], ["base.mmv3", "x.mmv3", "a.mmv3", "b.mmv3"]]);
  const bad = errors({ ...book, "x.mmv3": "axiom x() {} = ph;" }, "book.mmv3");
  assert.deepEqual(bad.errors[0], ["x.mmv3", "UNKNOWN_SYMBOL", "ph"]);
});

test("visibleFiles 和驗證時看得到的檔案相同", () => {
  const files: Record<string, string> = {
    "book.mmv3": 'include "./base.mmv3", "./a.mmv3", "./b.mmv3", "./c.mmv3";',
    "base.mmv3": base,
    "a.mmv3": "axiom a() {} = ph;",
    "b.mmv3": 'import "./extra.mmv3"; axiom b() {} = ph;',
    "c.mmv3": "",
    "extra.mmv3": 'import "./base.mmv3"; axiom extra() {} = ph;',
  };
  const { ok, visibleFiles } = checkProject("book.mmv3", (path) => files[path]);
  const sees = (path: string) => { const found = visibleFiles(path); return found && [...found].sort(); };
  assert.equal(ok, true);
  assert.deepEqual(sees("base.mmv3"), ["base.mmv3"]);
  assert.deepEqual(sees("a.mmv3"), ["a.mmv3", "base.mmv3"]);
  assert.deepEqual(sees("extra.mmv3"), ["base.mmv3", "extra.mmv3"]);      // 看不到先處理過的 a
  assert.deepEqual(sees("c.mmv3"), ["a.mmv3", "b.mmv3", "base.mmv3", "c.mmv3", "extra.mmv3"]);
  assert.deepEqual([sees("book.mmv3"), sees("nope.mmv3")], [undefined, undefined]);
});

test("include 的錯誤", () => {
  assert.deepEqual(errors({
    "book.mmv3": 'include "./base.mmv3", "./ch.mmv3", "./x/../base.mmv3", "./nope.mmv3", "base.mmv3";',
    "ch.mmv3": 'include "./book.mmv3";',
    "base.mmv3": base,
  }, "book.mmv3").errors, [
    ["book.mmv3", "INCLUDE_DUPLICATE", "./x/../base.mmv3"],
    ["book.mmv3", "FILE_NOT_FOUND", "./nope.mmv3"],
    ["book.mmv3", "PATH_INVALID", "base.mmv3"],
    ["ch.mmv3", "INCLUDE_DUPLICATE", "./book.mmv3"],
  ]);
});

test("列出檔案裡的 include 和 import", () => {
  const links = (path: string, source: string) => fileLinks(path, source).map(({ kind, path, range }) => [kind, path, source.slice(range.from, range.to)]);
  assert.deepEqual(links("x/book.mmv3", 'include "./a.mmv3", "../b.mmv3.md"; include "nope", "./c/ch.mmv3";'), [
    ["include", "x/a.mmv3", "./a.mmv3"], ["include", "b.mmv3.md", "../b.mmv3.md"], ["include", undefined, "nope"], ["include", "x/c/ch.mmv3", "./c/ch.mmv3"],
  ]);
  assert.deepEqual(links("a.mmv3.md", '```mmv3\nimport "./a.mmv3";\n```\n```text\nimport "./b.mmv3";\n```\n```mmv3\ninclude "./c.mmv3";\n```'), [
    ["import", "a.mmv3", "./a.mmv3"], ["include", "c.mmv3", "./c.mmv3"],
  ]);
  assert.deepEqual(links("a.mmv3", `// include "./b.mmv3";\n${theorem("a", "ax")}`), []);
});

test("章節檔只能有 include，也不能被 import", () => {
  const files = { "base.mmv3": base };
  const content = (source: string) => errors({ ...files, "book.mmv3": source }, "book.mmv3").errors;
  assert.deepEqual(content(`include "./base.mmv3"; ${theorem("t", "ax")} ${theorem("u", "ax")}`), [["book.mmv3", "CHAPTER_CONTENT", "t"]]);
  assert.deepEqual(content('import "./base.mmv3"; include "./base.mmv3";'), [["book.mmv3", "CHAPTER_CONTENT", "./base.mmv3"]]);
  assert.deepEqual(errors({ ...files, "main.mmv3": 'import "./book.mmv3";', "book.mmv3": 'include "./base.mmv3";' }).errors, [
    ["main.mmv3", "IMPORT_CHAPTER", "./book.mmv3"],
  ]);
});

test("很長的章節", { timeout: 10_000 }, () => {
  const n = 20_000;
  const list = Array.from({ length: n }, (_, i) => `"./${i}"`).join();
  const { ok, declarations } = checkProject("book", (path) =>
    path === "book" ? `include "./base", ${list};`
    : path === "base" ? base
    : theorem(`t${path}`, path === "0" ? "ax" : `t${Number(path) - 1}`));
  assert.deepEqual([ok, declarations.length], [true, n + 3]);
});

test("很長的 import 鏈不會 stack overflow", { timeout: 10_000 }, () => {
  const n = 20_000;
  const { ok, declarations } = checkProject("0", (path) =>
    (Number(path) < n ? `import "./${Number(path) + 1}"; type t${path} #000000;` : base));
  assert.deepEqual([ok, declarations.length], [true, n + 3]);
});
