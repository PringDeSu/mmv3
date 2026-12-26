import assert from "node:assert/strict";
import { test } from "node:test";
import * as api from "../src/index.ts";

// 其他 repo 會用到這些名稱，增減時要一併考慮它們
test("對外的 API", () => {
  assert.deepEqual(Object.keys(api).sort(), [
    "bookEntry", "builtinMacros", "check", "checkBook", "checkProject", "codeBlocks", "expandDerive", "fileLinks", "isBookSettings", "normalizePath", "parser", "resolvePath", "show", "syntaxTree", "toJson",
  ]);
});
