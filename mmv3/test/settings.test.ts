import assert from "node:assert/strict";
import { test } from "node:test";
import { checkBook } from "../src/check.ts";
import type { Macro } from "../src/macro.ts";
import { bookEntry, isBookSettings } from "../src/settings.ts";

const base = `type wff #000000; var wff ph() = "p"; var wff ps() = "q"; wff imp(wff, wff) = "$0$1";
axiom ax-mp() { ph, imp ph ps } = ps; axiom ax-1() {} = imp ph (imp ps ph);`;
const inference = { imp: "imp", mp: "ax-mp" };

/** settings 是字串時直接當作內容。回傳通過的定理，以及每個錯誤的 [檔案, code, 訊息]。 */
function run(settings: unknown, files: Record<string, string> = { "book.mmv3": `${base} derive a1i = inference ax-1;` }, path = "book.settings.json", macros?: Macro[]) {
  const all: Record<string, string> = { ...files, [path]: typeof settings === "string" ? settings : JSON.stringify(settings) };
  const reads: string[] = [];
  const read = (path: string) => {
    reads.push(path);
    return all[path];
  };
  const { ok, declarations, diagnostics } = checkBook(path, read, { macros });
  assert.equal(ok, diagnostics.length === 0);
  return {
    reads, diagnostics,
    passed: declarations.filter(({ ok, kind }) => ok && kind === "theorem").map(({ name }) => name),
    errors: diagnostics.map(({ file, code }) => [file, code]),
    messages: diagnostics.map(({ message }) => message),
  };
}

test("從 entry 開始檢查，可以使用列出的 macro", () => {
  const { passed, errors, reads } = run({ entry: "./book.mmv3", macros: { inference } });
  assert.deepEqual([passed, errors, reads], [["a1i"], [], ["book.settings.json", "book.mmv3"]]);
});

test("沒有列出的 macro 不能使用", () => {
  for (const settings of [{ entry: "./book.mmv3" }, { entry: "./book.mmv3", macros: {} }]) {
    const { errors, messages } = run(settings);
    assert.deepEqual(errors, [["book.mmv3", "MACRO_DISABLED"]]);
    assert.match(messages[0]!, /not enabled/);
  }
});

test("entry 相對於設定檔，可以是章節檔", () => {
  const files = { "logic/ch1/book.mmv3": 'include "../../base.mmv3", "./a.mmv3";', "base.mmv3": base, "logic/ch1/a.mmv3": "derive a1i = inference ax-1;" };
  assert.deepEqual(run({ entry: "./ch1/book.mmv3", macros: { inference } }, files, "logic/book.settings.json").passed, ["a1i"]);
});

test("只使用一份設定，include 的書有自己的設定時不讀它", () => {
  const { reads, errors, passed } = run({ entry: "./book.mmv3", macros: { inference } }, {
    "book.mmv3": 'include "./lib/book.mmv3";',
    "lib/book.mmv3": 'include "./all.mmv3";',
    "lib/all.mmv3": `${base} derive a1i = inference ax-1;`,
    "lib/book.settings.json": '{ "entry": "./book.mmv3" }',
  });
  assert.deepEqual([errors, passed], [[], ["a1i"]]);
  assert.ok(!reads.includes("lib/book.settings.json"));
});

test("不知道 entry 時，只回報設定檔的錯誤", () => {
  const cases: [settings: unknown, code: string, message: RegExp][] = [
    ["", "SETTINGS_INVALID", /not valid JSON/],
    ['{ "entry": "./book.mmv3", }', "SETTINGS_INVALID", /not valid JSON/],
    ["[]", "SETTINGS_INVALID", /expected an object/],
    ["null", "SETTINGS_INVALID", /expected an object/],
    ["{}", "SETTINGS_INVALID", /"entry" must be/],
    [{ entry: 1 }, "SETTINGS_INVALID", /"entry" must be/],
    [{ entry: "book.mmv3" }, "PATH_INVALID", /must start with/],
    [{ entry: "./nope.mmv3" }, "FILE_NOT_FOUND", /cannot read "nope\.mmv3"/],
  ];
  for (const [settings, code, message] of cases) {
    const { errors, messages, diagnostics, passed } = run(settings);
    assert.deepEqual([errors, passed], [[["book.settings.json", code]], []]);
    assert.match(messages[0]!, message);
    assert.deepEqual(diagnostics[0]!.range, { from: 0, to: 0 });
  }
});

test("其他地方有錯時，仍然檢查整本書", () => {
  const cases: [settings: object, code: string, message: RegExp, disabled: RegExp][] = [
    [{ macros: { nope: {}, inference } }, "MACRO_UNKNOWN", /no macro "nope"/, /^$/],
    [{ macros: { inference: { imp: "imp" } } }, "MACRO_SETTINGS", /^inference: "mp" must be a name$/, /its settings have errors/],
    [{ macros: [] }, "SETTINGS_INVALID", /"macros" must be/, /not enabled/],
    [{ macros: null }, "SETTINGS_INVALID", /"macros" must be/, /not enabled/],
    [{ macro: { inference } }, "SETTINGS_INVALID", /unknown setting "macro"/, /not enabled/],
  ];
  for (const [settings, code, message, disabled] of cases) {
    const { errors, messages, passed } = run({ entry: "./book.mmv3", ...settings });
    assert.deepEqual(errors[0], ["book.settings.json", code]);
    assert.match(messages[0]!, message);
    if (errors.length === 1) assert.deepEqual(passed, ["a1i"]);
    else assert.deepEqual([errors.length, errors[1]], [2, ["book.mmv3", "MACRO_DISABLED"]]);
    assert.match(messages[1] ?? "", disabled);
  }
});

test("Macro 讀設定時丟出例外，只有它不能使用", () => {
  const bad: Macro = { name: "bad", readSettings: () => { throw new Error("oops"); }, derive: () => assert.fail() };
  const { errors, messages } = run({ entry: "./book.mmv3", macros: { bad } }, { "book.mmv3": `${base} derive t = bad ax-1;` }, undefined, [bad]);
  assert.deepEqual(errors, [["book.settings.json", "MACRO_SETTINGS"], ["book.mmv3", "MACRO_DISABLED"]]);
  assert.match(messages[0]!, /^bad: unexpected error: oops$/);
});

test("讀不到設定檔時 throw", () => {
  assert.throws(() => checkBook("./x/../book.settings.json", () => undefined), /cannot read "book\.settings\.json"/);
});

test("分辨設定檔，以及取得 entry", () => {
  for (const path of ["book.settings.json", "a/book.settings.json", "/a/b/book.settings.json"]) assert.equal(isBookSettings(path), true);
  for (const path of ["mybook.settings.json", "book.settings.json/a", "settings.json", "book.settings.json.mmv3", ""]) assert.equal(isBookSettings(path), false);

  assert.equal(bookEntry("a/book.settings.json", '{ "entry": "../b/./book.mmv3", "macros": 1, "x": 1 }'), "b/book.mmv3");
  assert.equal(bookEntry("book.settings.json", '\uFEFF{ "entry": "./book.mmv3" }'), "book.mmv3");
  for (const source of ["", "{}", "[]", '{ "entry": "book.mmv3" }']) assert.equal(bookEntry("book.settings.json", source), undefined);
});
