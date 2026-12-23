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

test("用法錯誤與讀不到的檔案", () => {
  assert.equal(run().status, 2);
  const { status, stdout, stderr } = run("nope.mmv3", invalid);
  assert.equal(status, 2);
  assert.match(stderr, /^nope\.mmv3: ENOENT/);
  assert.match(stdout, /failed \(2 errors\)/);      // 其他檔案仍會檢查
});
