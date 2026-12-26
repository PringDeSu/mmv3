#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { checkBook, checkProject } from "./check.ts";
import { isBookSettings } from "./settings.ts";

// exit code：0 全部通過、1 有檔案沒通過、2 用法錯誤或讀不到檔案

function checkFile(path: string): boolean {
  readFileSync(path);       // entry 讀不到要直接報錯；被 import 的檔案讀不到則是 diagnostic
  const lineStarts: Map<string, number[]> = new Map();
  const { ok, declarations, diagnostics } = (isBookSettings(path) ? checkBook : checkProject)(path, (file) => {
    const source = tryRead(file);
    if (source !== undefined) {
      lineStarts.set(file, [0, ...Array.from(source.matchAll(/\n/g), (newline) => newline.index + 1)]);
    }
    return source;
  });

  for (const { file, code, message, range } of diagnostics) {
    const starts = lineStarts.get(file)!;
    const line = starts.findLastIndex((start) => start <= range.from);
    console.log(`${file}:${line + 1}:${range.from - starts[line]! + 1}: ${code}: ${message}`);
  }

  const count = (kind: string) => declarations.filter((decl) => decl.kind === kind && decl.ok).length;
  console.log(ok
    ? `${path}: ok (${count("theorem")} theorems from ${count("axiom")} axioms)`
    : `${path}: failed (${diagnostics.length} errors)`);
  return ok;
}

function tryRead(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (isSystemError(error)) return undefined;
    throw error;
  }
}

function isSystemError(error: unknown): error is Error {
  return error instanceof Error && "syscall" in error;
}

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error("usage: mmv3 <file.mmv3 | book.settings.json>...");
  process.exitCode = 2;
}
for (const path of paths) {
  try {
    if (!checkFile(path)) process.exitCode ??= 1;
  } catch (error) {
    if (!isSystemError(error)) throw error;
    console.error(`${path}: ${error.message}`);
    process.exitCode = 2;
  }
}
