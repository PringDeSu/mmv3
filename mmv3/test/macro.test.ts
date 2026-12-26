import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkProject } from "../src/check.ts";

const prop = readFileSync(new URL("fixtures/valid/prop.mmv3", import.meta.url), "utf8");

/** 從 entry 開始檢查，回傳每個錯誤的 [檔案, code, 標示的文字]。 */
function run(files: Record<string, string>, entry = "main.mmv3") {
  const { declarations, inlines, diagnostics } = checkProject(entry, (path) => files[path]);
  return {
    declarations, inlines,
    messages: diagnostics.map(({ message }) => message),
    errors: diagnostics.map(({ file, code, range }) => [file, code, files[file]!.slice(range.from, range.to)]),
  };
}

test("沒有設定檔時，derive 都不能使用", () => {
  const { declarations, errors, messages } = run({ "main.mmv3": `${prop}derive a2i = inference ax-2;` });
  const { kind, name, ok, statement } = declarations.at(-1)!;
  assert.deepEqual([kind, name, ok, statement], ["theorem", "a2i", false, undefined]);
  assert.deepEqual(errors, [["main.mmv3", "MACRO_DISABLED", "inference"]]);
  assert.match(messages[0]!, /not enabled/);
});

test("引用沒通過的 derive，訊息和一般的定理相同", () => {
  const use = "theorem t() {} = ph: by { qed: x[..]; }";
  const { errors, messages } = run({
    "book.mmv3": 'include "./base.mmv3", "./a.mmv3", "./b.mmv3";',
    "base.mmv3": prop,
    "a.mmv3": use,
    "b.mmv3": `derive x = inference ax-1; ${use}`,
  }, "book.mmv3");
  assert.deepEqual(errors, [["a.mmv3", "UNKNOWN_STATEMENT", "x"], ["b.mmv3", "MACRO_DISABLED", "inference"], ["b.mmv3", "UNKNOWN_STATEMENT", "x"]]);
  assert.match(messages[0]!, /cannot be used before its declaration in "b\.mmv3"/);
  assert.match(messages[2]!, /has errors and cannot be used/);
});

test("說明文字可以引用沒通過的 derive", () => {
  const { inlines, errors } = run({ "main.mmv3.md": "`@x` `@y`\n\n```mmv3\nderive x = inference ax-1;\n```\n" }, "main.mmv3.md");
  assert.deepEqual(errors, [["main.mmv3.md", "UNKNOWN_STATEMENT", "y"], ["main.mmv3.md", "MACRO_DISABLED", "inference"]]);
  const [x] = inlines;
  assert.ok(x?.kind === "cite");
  assert.deepEqual([x.statement?.name, x.statement?.ok, x.statement?.statement], ["x", false, undefined]);
});

test("寫到一半的 derive 只回報語法錯誤", () => {
  assert.deepEqual(run({ "main.mmv3": "derive x = inference\naxiom" }).errors.map(([, code]) => code), ["SYNTAX_ERROR", "SYNTAX_ERROR"]);
});
