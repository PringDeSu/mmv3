import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("..", import.meta.url));
const valid = "test/fixtures/valid/prop.mmv3";
const invalid = "test/fixtures/invalid/first-operand.mmv3";

function run(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["src/cli.ts", ...args], { cwd, encoding: "utf8" });
  return { status, stdout, stderr };
}

test("通過的檔案", () => {
  assert.deepEqual(run(valid), { status: 0, stdout: `${valid}: ok (2 theorems from 3 axioms)\n`, stderr: "" });
});

test("沒通過的檔案會列出行號與欄號", () => {
  const { status, stdout } = run(valid, invalid);
  assert.equal(status, 1);
  assert.deepEqual(stdout.trimEnd().split("\n"), [
    `${valid}: ok (2 theorems from 3 axioms)`,
    `${invalid}:11:3: CONCLUSION_MISMATCH: the proof shows "imp ph ph", but the theorem states "imp ps ph"`,
    `${invalid}:16:6: UNKNOWN_STATEMENT: statement "bad" has errors and cannot be used`,
    `${invalid}: failed (2 errors)`,
  ]);
});

test("import 其他檔案，錯誤標在各自的檔案", () => {
  const main = "test/fixtures/valid/project/main.mmv3";
  assert.deepEqual(run(`./${main}`), { status: 0, stdout: `./${main}: ok (2 theorems from 3 axioms)\n`, stderr: "" });

  const broken = "test/fixtures/invalid/project";
  const { status, stdout } = run(`${broken}/main.mmv3`);
  assert.equal(status, 1);
  assert.deepEqual(stdout.trimEnd().split("\n"), [
    `${broken}/base.mmv3:2:13: UNKNOWN_TYPE: unknown type "wfff"`,
    `${broken}/main.mmv3:1:24: FILE_NOT_FOUND: cannot read "${broken}/missing.mmv3"`,
    `${broken}/main.mmv3:3:16: UNKNOWN_SYMBOL: symbol "ph" has errors and cannot be used`,
    `${broken}/main.mmv3: failed (3 errors)`,
  ]);
});

test("章節檔", () => {
  const book = "test/fixtures/valid/book/book.mmv3";
  assert.deepEqual(run(book), { status: 0, stdout: `${book}: ok (4 theorems from 3 axioms)\n`, stderr: "" });
});

test("Markdown 檔案，行號與欄號是原檔的位置", () => {
  const book = "test/fixtures/valid/markdown-book/book.mmv3.md";
  assert.deepEqual(run(book), { status: 0, stdout: `${book}: ok (4 theorems from 3 axioms)\n`, stderr: "" });

  const broken = "test/fixtures/invalid/markdown.mmv3.md";
  const { status, stdout } = run(broken);
  assert.equal(status, 1);
  assert.deepEqual(stdout.trimEnd().split("\n"), [
    `${broken}:6:17: UNKNOWN_SYMBOL: unknown symbol "nope"`,
    `${broken}:13:5: UNKNOWN_SYMBOL: unknown symbol "nope"`,
    `${broken}:20:29: SYNTAX_ERROR: something is missing here`,
    `${broken}:27:10: UNKNOWN_SYMBOL: unknown symbol "imp"`,
    `${broken}:27:25: UNKNOWN_STATEMENT: unknown statement "nope"`,
    `${broken}: failed (5 errors)`,
  ]);
});

test("設定檔", () => {
  const book = "test/fixtures/valid/macro-book";
  const settings = `./${book}/book.settings.json`;
  assert.deepEqual(run(settings), { status: 0, stdout: `${settings}: ok (5 theorems from 3 axioms)\n`, stderr: "" });
  // 不使用設定檔時，derive 都不能使用
  const { status, stdout } = run(`${book}/book.mmv3.md`);
  assert.equal(status, 1);
  assert.match(stdout, /inference\.mmv3\.md:15:14: MACRO_DISABLED: /);

  const broken = "test/fixtures/invalid/settings/book.settings.json";
  assert.deepEqual(run(broken).stdout.trimEnd().split("\n"), [
    `${broken}:1:1: FILE_NOT_FOUND: cannot read "test/fixtures/invalid/settings/nope.mmv3"`,
    `${broken}: failed (1 errors)`,
  ]);
  assert.match(run("nope/book.settings.json").stderr, /ENOENT/);
});

test("用法錯誤與讀不到的檔案", () => {
  assert.equal(run().status, 2);
  const { status, stdout, stderr } = run("nope.mmv3", invalid);
  assert.equal(status, 2);
  assert.match(stderr, /^nope\.mmv3: ENOENT/);
  assert.match(stdout, /failed \(2 errors\)/);      // 其他檔案仍會檢查
});
