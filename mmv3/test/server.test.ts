import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { check } from "../src/check.ts";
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

test("通過與沒通過的檔案都回 200，內容和 check() 相同", async () => {
  for (const [path, ok] of [["fixtures/valid/prop.mmv3", true], ["fixtures/invalid/first-operand.mmv3", false]] as const) {
    const source = read(path);
    const response = await post(JSON.stringify({ source }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
    const result = await response.json() as { ok: boolean };
    assert.equal(result.ok, ok);
    assert.deepEqual(result, JSON.parse(JSON.stringify(check(source))));
  }
});

test("請求格式不對回 400", async () => {
  const bodies = ["", "{", "null", "[]", '"source"', "{}", '{ "source": 1 }', Uint8Array.of(0x22, 0xff, 0x22)];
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
