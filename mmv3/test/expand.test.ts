import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { checkBook, checkProject, type CheckResult } from "../src/check.ts";
import { expandDerive } from "../src/expand.ts";
import { toJson } from "../src/json.ts";

const prop = readFileSync(new URL("fixtures/valid/prop.mmv3", import.meta.url), "utf8");
const base = `${prop}
var wff th() = "t"; var setvar x() = "x"; wff neg(wff) = "-$0";
axiom con4() {} = imp (imp (neg ph) (neg ps)) (imp ps ph);
axiom ax-5(x ph) {} = imp ph (all x ph);
derive a2i = inference ax-2;
theorem syl() { imp ph ps, imp ps ch } = imp ph ch: by { 0: a1i[ps: ph] !1; 1: a2i @0; qed: ax-mp !0 @1; }
`;
const settings = JSON.stringify({
  entry: "./book.mmv3",
  macros: { inference: { imp: "imp", mp: "ax-mp" }, deduction: { imp: "imp", syl: "syl", variables: ["ph", "ps", "ch", "th"] } },
});

type Files = Record<string, string>;
const statements = (result: CheckResult) => toJson(result).declarations.map(({ file, kind, name, ok, statement }) =>
  ({ file, kind, name, ok, ...statement, proof: statement?.proof.map(({ range, ...line }) => line) }));

/** 展開所有的 derive，並確認不用 macro 也能檢查，而且每個定理和原本相同。 */
function expand(files: Files): Files {
  const before = checkBook("book.settings.json", (path) => files[path]);
  assert.deepEqual(before.diagnostics, []);
  const expanded = { ...files };
  for (const declaration of before.declarations.toReversed()) {
    if (!declaration.derived) continue;
    const { file, range: { from, to } } = declaration;
    expanded[file] = expanded[file]!.slice(0, from) + expandDerive(declaration, files[file]!) + expanded[file]!.slice(to);
  }
  const { entry } = JSON.parse(files["book.settings.json"]!) as { entry: string };
  const after = checkProject(entry.slice(2), (path) => expanded[path]);
  assert.deepEqual(after.diagnostics, []);
  assert.deepEqual(statements(after), statements(before));
  return expanded;
}

/** 在 base 後面的檔案寫 source，回傳展開後的內容。 */
function one(source: string, path = "a.mmv3"): string {
  return expand({ "base.mmv3": base, [path]: source, "book.mmv3": `include "./base.mmv3", "./${path}";`, "book.settings.json": settings })[path]!;
}

test("寫法和手寫的相同：只寫沒辦法推得的 substitution", () => {
  assert.equal(one("derive t = inference ax-1;"), "theorem t() { ph } = imp ps ph: by {\n  0: ax-1[..];\n  qed: ax-mp !0 @0;\n}");
  assert.equal(one("derive t = inference a2i;"),
    "theorem t() { imp ph (imp ps ch), imp ph ps } = imp ph ch: by {\n  0: a2i !0;\n  qed: ax-mp !1 @0;\n}");
  assert.equal(one("derive con4d = deduction con4;"),
    "theorem con4d() { imp ph (imp (neg ps) (neg ch)) } = imp ph (imp ch ps): by {\n  0: con4[ph: ps, ps: ch];\n  qed: syl !0 @0;\n}");
  assert.equal(one("derive t = deduction ax-5;"),
    "theorem t(x ps) { imp ph ps } = imp ph (all x ps): by {\n  0: ax-5[ph: ps, ..];\n  qed: syl !0 @0;\n}");
});

test("範例書展開之後，不用設定檔也能通過", () => {
  const folder = new URL("fixtures/valid/macro-book/", import.meta.url);
  const paths = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((path) => /\.(mmv3|mmv3\.md|json)$/.test(path));
  const files = expand(Object.fromEntries(paths.map((path) => [path, readFileSync(new URL(path, folder), "utf8")])));
  assert.match(files["ch2/syl.mmv3"]!, /theorem a1d\(\)/);
  assert.doesNotMatch(Object.values(files).join(""), /^derive /m);
});

test("縮排和所在的那一行相同，其他內容不變", () => {
  assert.equal(one("  derive t =\n    inference ax-1; // 註解\n"), "  theorem t() { ph } = imp ps ph: by {\n    0: ax-1[..];\n    qed: ax-mp !0 @0;\n  } // 註解\n");
  assert.equal(one("axiom a() {} = ph; derive t = inference ax-1;").split("\n")[1], "  0: ax-1[..];");
  assert.equal(one("axiom a() {} = ph;\r\nderive t = inference ax-1;\r\naxiom b() {} = ph;").split("\r\n").length, 3);
});

test("Markdown 的引用和清單裡，每一行都在同一個區塊", () => {
  assert.equal(one("> 1. x\n>\n>    ```mmv3\n>    derive t = inference ax-1;\n>    ```\n", "a.mmv3.md"),
    "> 1. x\n>\n>    ```mmv3\n>    theorem t() { ph } = imp ps ph: by {\n>      0: ax-1[..];\n>      qed: ax-mp !0 @0;\n>    }\n>    ```\n");
  assert.equal(one("```mmv3\nderive t = inference ax-1;\n```\n", "a.mmv3.md"), "```mmv3\ntheorem t() { ph } = imp ps ph: by {\n  0: ax-1[..];\n  qed: ax-mp !0 @0;\n}\n```\n");
});

test("不能展開的是 undefined", () => {
  const long = `axiom long() {} = imp ph ${"(imp ph ".repeat(1200)}ph${")".repeat(1200)};`;
  const source = `${base} ${long}\nderive wrong = inference ax-mp; derive big = inference long; axiom written() {} = ph;`;
  const { declarations } = checkBook("book.settings.json", (path) => ({ "book.mmv3": source, "book.settings.json": settings })[path]);
  assert.deepEqual(declarations.slice(-3).map((declaration) => [declaration.name, declaration.ok, expandDerive(declaration, source)]),
    [["wrong", false, undefined], ["big", true, undefined], ["written", true, undefined]]);
});
