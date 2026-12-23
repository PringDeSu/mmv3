import { readFileSync } from "node:fs";
import { check } from "./check.ts";

// exit code：0 全部通過、1 有檔案沒通過、2 用法錯誤或讀不到檔案

function checkFile(path: string): boolean {
  const source = readFileSync(path, "utf8");
  const { ok, declarations, diagnostics } = check(source);

  const lineStarts = [0, ...Array.from(source.matchAll(/\n/g), (newline) => newline.index + 1)];
  for (const { code, message, range } of diagnostics) {
    const line = lineStarts.findLastIndex((start) => start <= range.from);
    console.log(`${path}:${line + 1}:${range.from - lineStarts[line]! + 1}: ${code}: ${message}`);
  }

  const count = (kind: string) => declarations.filter((decl) => decl.kind === kind && decl.ok).length;
  console.log(ok
    ? `${path}: ok (${count("theorem")} theorems from ${count("axiom")} axioms)`
    : `${path}: failed (${diagnostics.length} errors)`);
  return ok;
}

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error("usage: node src/cli.ts <file.mmv3>...");
  process.exitCode = 2;
}
for (const path of paths) {
  try {
    if (!checkFile(path)) process.exitCode ??= 1;
  } catch (error) {
    if (!(error instanceof Error && "syscall" in error)) throw error;
    console.error(`${path}: ${error.message}`);
    process.exitCode = 2;
  }
}
