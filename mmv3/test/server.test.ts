import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { check } from "../src/check.ts";
import { toJson } from "../src/json.ts";
import { createVerifyServer, MAX_BODY } from "../src/server.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const server = createVerifyServer();
let base: string;

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const post = (body: string | Uint8Array<ArrayBuffer>) => fetch(`${base}/verify`, { method: "POST", body });

test("通過與沒通過的檔案都回 200，內容和 toJson(check()) 相同", async () => {
  for (const [path, ok] of [["fixtures/valid/prop.mmv3", true], ["fixtures/invalid/first-operand.mmv3", false]] as const) {
    const source = read(path);
    const response = await post(JSON.stringify({ source }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
    const result = await response.json() as { ok: boolean };
    assert.equal(result.ok, ok);
    assert.deepEqual(result, JSON.parse(JSON.stringify(toJson(check(source)))));
  }
});

test("多個檔案一起送出", async () => {
  const files = {
    "main.mmv3": 'import "./lib/base.mmv3"; axiom a() {} = ph;',
    "lib/base.mmv3": 'type wff #000000; var wff ph() = "p";',
  };
  const response = await post(JSON.stringify({ entry: "./main.mmv3", files }));
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { ok: boolean }).ok, true);
});

test("entry 可以是設定檔，也只從 files 裡找", async () => {
  const verify = async (files: object) => {
    const response = await post(JSON.stringify({ entry: "a/book.settings.json", files }));
    return [response.status, ((await response.json()) as { diagnostics?: { file: string; code: string }[] }).diagnostics?.map(({ file, code }) => [file, code])];
  };
  assert.deepEqual(await verify({ "a/book.settings.json": '{ "entry": "./b.mmv3" }', "a/b.mmv3": "" }), [200, []]);
  assert.deepEqual(await verify({ "a/book.settings.json": '{ "entry": "../test/fixtures/valid/prop.mmv3" }' }), [200, [["a/book.settings.json", "FILE_NOT_FOUND"]]]);
  assert.deepEqual(await verify({ "a/b.mmv3": "" }), [400, undefined]);
});

test("import 不會讀到 server 硬碟上的檔案", async () => {
  const files = { "test/main.mmv3": 'import "./fixtures/valid/prop.mmv3", "../../../../../../../../etc/passwd";' };
  const { diagnostics } = await (await post(JSON.stringify({ entry: "test/main.mmv3", files }))).json() as { diagnostics: { code: string }[] };
  assert.deepEqual(diagnostics.map((d) => d.code), ["FILE_NOT_FOUND", "FILE_NOT_FOUND"]);
});

test("請求格式不對回 400", async () => {
  const bodies = [
    "", "{", "null", "[]", '"source"', "{}", '{ "source": 1 }', Uint8Array.of(0x22, 0xff, 0x22),
    '{ "entry": "a" }', '{ "entry": "a", "files": null }', '{ "entry": "a", "files": {} }', '{ "entry": 1, "files": { "1": "" } }',
    '{ "entry": "a", "files": { "a": "", "b": 1 } }', '{ "entry": "toString", "files": {} }',
  ];
  for (const body of bodies) assert.equal((await post(body)).status, 400);
});

test("body 太大回 413，之後仍可正常使用", async () => {
  const body = (size: number) => JSON.stringify({ source: "" }) + " ".repeat(size - 13);
  assert.equal(body(MAX_BODY).length, MAX_BODY);
  assert.equal((await post(body(MAX_BODY + 1))).status, 413);
  assert.equal((await post(body(MAX_BODY))).status, 200);
});

test("路徑與 method", async () => {
  assert.equal((await fetch(base)).status, 404);
  const response = await fetch(`${base}/verify`);
  assert.deepEqual([response.status, response.headers.get("allow")], [405, "POST"]);
});
