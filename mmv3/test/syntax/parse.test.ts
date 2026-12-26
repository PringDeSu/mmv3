import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildParserFile } from "@lezer/generator";
import { parse, type Range, type Sentence, type StatementDecl, type Token } from "../../src/syntax/parse.ts";
import { parser } from "../../src/syntax/parser.gen.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const prop = read("../fixtures/valid/prop.mmv3");

const texts = (tokens: Token[]) => tokens.map((token) => token.text);
const words = (sentence?: Sentence) => sentence && texts(sentence.tokens).join(" ");
const slice = (source: string, range?: Range) => range && source.slice(range.from, range.to);

function statement(source: string): StatementDecl {
  const decl = parse(source).decls[0];
  assert.ok(decl?.kind === "statement");
  return decl;
}

test("parser.gen.ts 和 grammar 同步（不同步時執行 npm run grammar）", () => {
  const generated = buildParserFile(read("../../src/syntax/mmv3.grammar"), { typeScript: true });
  assert.equal(read("../../src/syntax/parser.gen.ts").trim(), generated.parser.trim());
});

test("完整的範例檔", () => {
  const { imports, decls, errors } = parse(prop);
  assert.deepEqual([imports, errors], [[], []]);
  assert.ok(decls.every((decl) => !decl.hasError));
  assert.deepEqual(decls.map((decl) => decl.name?.text), [
    "wff", "setvar", "ph", "ps", "ch", "imp", "all", "ax-mp", "ax-1", "ax-2", "a1i", "id",
  ]);
});

test("type 與 symbol", () => {
  const { decls: [type, variable, symbol] } = parse(
    String.raw`type wff #0000ff; var wff ph() = "\varphi"; wff imp(wff, wff) = "( $0 \to $1 )";`);
  assert.ok(type?.kind === "type" && variable?.kind === "symbol" && symbol?.kind === "symbol");
  assert.equal(type.color?.text, "#0000ff");
  assert.deepEqual([variable.isVar, variable.type?.text, variable.params], [true, "wff", []]);
  assert.equal(variable.display?.text, "\\varphi");
  assert.deepEqual([symbol.isVar, texts(symbol.params)], [false, ["wff", "wff"]]);
  assert.equal(symbol.display?.text, "( $0 \\to $1 )");
});

test("theorem 的各個部分", () => {
  const source = "theorem t(x y) { ph, imp ph ps, } = ps: by { 0: a[ph: (imp ph) ps, x: y]; qed: ax-mp !0 @0; }";
  const decl = statement(source);
  assert.equal(decl.isAxiom, false);
  assert.deepEqual(decl.dvars.map(texts), [["x", "y"]]);
  assert.deepEqual(decl.hyps.map(words), ["ph", "imp ph ps"]);
  assert.equal(words(decl.concl), "ps");

  const [first, last] = decl.proof;
  assert.deepEqual([first?.name?.text, first?.cite?.text, first?.args], ["0", "a", []]);
  assert.deepEqual(first?.subst.map((entry) => [entry.variable?.text, words(entry.term)]), [["ph", "( imp ph ) ps"], ["x", "y"]]);
  assert.equal(slice(source, first?.subst[0]?.term), "(imp ph) ps");
  assert.deepEqual([last?.name?.text, last?.cite?.text, last?.subst], ["qed", "ax-mp", []]);
  assert.deepEqual(texts(last?.args ?? []), ["!0", "@0"]);
});

// 舊版 grammar 最多只接受兩組
test("dvar 可以有任意多組", () => {
  for (const comma of ["", ","]) {
    const decl = statement(`axiom a(x y, x z, y z w${comma}) {} = ph;`);
    assert.equal(decl.hasError, false);
    assert.deepEqual(decl.dvars.map(texts), [["x", "y"], ["x", "z"], ["y", "z", "w"]]);
  }
});

// 舊版會忽略 import
test("import 帶有位置", () => {
  const source = 'import "./foo.mmv3", "../b/bar.mmv3"; import "./baz.mmv3"; type wff #0000ff;';
  const { imports, decls, errors } = parse(source);
  assert.deepEqual(texts(imports), ["./foo.mmv3", "../b/bar.mmv3", "./baz.mmv3"]);
  assert.equal(slice(source, imports[1]), "../b/bar.mmv3");
  assert.deepEqual([decls.length, errors.length], [1, 0]);
});

test("include 帶有位置", () => {
  const source = 'include "./a.mmv3", "./b/chapter.mmv3",; include "./c.mmv3"; // 註解';
  const { includes, imports, decls, errors } = parse(source);
  assert.deepEqual(texts(includes), ["./a.mmv3", "./b/chapter.mmv3", "./c.mmv3"]);
  assert.equal(slice(source, includes[1]), "./b/chapter.mmv3");
  assert.deepEqual([imports, decls, errors], [[], [], []]);
});

// 舊版會忽略宣告之外的錯誤
test("宣告之外的錯誤也要回報，且不影響後面的宣告", () => {
  const source = "type a #000000; $$ type b #000000;";
  const { decls, errors } = parse(source);
  assert.deepEqual(decls.map((decl) => [decl.name?.text, decl.hasError]), [["a", false], ["b", false]]);
  assert.deepEqual(errors.map((error) => slice(source, error)), ["$$"]);
});

test("宣告裡的錯誤會標在該宣告上", () => {
  const { decls, errors } = parse("axiom a() {} = ph (ps;\ntype b #000000;");
  assert.deepEqual(decls.map((decl) => decl.hasError), [true, false]);
  assert.equal(errors.length, 1);
});

test("位置是 UTF-16 offset，註解裡可以有中文與 emoji", () => {
  const source = "// 註解 🎉\r\ntype wff #0000ff;";
  assert.equal(slice(source, parse(source).decls[0]?.name), "wff");
});

test("中括號最後可以寫 ..", () => {
  const line = (subst: string) => {
    const decl = statement(`theorem t() {} = ph: by { qed: a${subst} !0; }`);
    const { subst: entries, rest, args } = decl.proof[0]!;
    return [decl.hasError, entries.map((entry) => entry.variable?.text), rest, args.length];
  };
  for (const subst of ["", "[]"]) assert.deepEqual(line(subst), [false, [], false, 1]);
  for (const subst of ["[..]", "[..,]", "[ .. ]"]) assert.deepEqual(line(subst), [false, [], true, 1]);
  assert.deepEqual(line("[ph: ps, x: y,]"), [false, ["ph", "x"], false, 1]);
  for (const subst of ["[ph: ps, x: y, ..]", "[ph: ps, x: y,..,]"]) assert.deepEqual(line(subst), [false, ["ph", "x"], true, 1]);
  for (const subst of ["[.., ph: ps]", "[ph: ps ..]", "[.., ..]", "[ph: ..]"]) assert.equal(line(subst)[0], true);
});

test("derive 可以有任意多個來源", () => {
  const { decls, errors } = parse("derive a1i = inference ax-1; derive x = user.none; derive y = m a b.c 0;");
  assert.deepEqual(errors, []);
  assert.deepEqual(decls.map((decl) => decl.kind === "derive" && [decl.hasError, decl.name?.text, decl.macro?.text, texts(decl.sources)]), [
    [false, "a1i", "inference", ["ax-1"]], [false, "x", "user.none", []], [false, "y", "m", ["a", "b.c", "0"]],
  ]);
});

test("沒寫完的 derive 不影響下一個宣告，沒寫完的證明也不影響 derive", () => {
  for (const start of ["derive", "derive a", "derive a =", "derive a = m", "derive a = m b", "derive = m b;", "derive a = m !0;"]) {
    const { decls, errors } = parse(`${start}\naxiom b() {} = ph;`);
    assert.deepEqual(decls.map(({ kind, hasError }) => [kind, hasError]), [["derive", true], ["statement", false]], start);
    assert.notEqual(errors.length, 0);
  }
  const { decls } = parse("theorem t() {} = ph: by { 0: a[ph:\nderive x = m y;");
  assert.deepEqual(decls.map(({ kind, hasError }) => [kind, hasError]), [["statement", true], ["derive", false]]);
});

test("derive 是保留字", () => {
  assert.notEqual(parse("axiom derive() {} = ph;").errors.length, 0);
  assert.deepEqual(parse("axiom derive.x() {} = ph;").errors, []);
});

test("註解可以出現在任何地方，不影響內容", () => {
  const source = `import "./a.mmv3", // 為了 ph
    "./b.mmv3";
    axiom a(x // 變數
      y) { imp ph // 前提 (
      ps } = ( ph // 結論 )
      );`;
  const { imports, decls: [decl], errors } = parse(source);
  assert.ok(decl?.kind === "statement");
  assert.deepEqual([texts(imports), errors, decl.hasError], [["./a.mmv3", "./b.mmv3"], [], false]);
  assert.deepEqual(decl.dvars.map(texts), [["x", "y"]]);
  assert.deepEqual([decl.hyps.map(words), words(decl.concl)], [["imp ph ps"], "( ph )"]);

  // 編輯器靠語法樹替註解上色
  const comments: string[] = [];
  parser.parse(source).iterate({ enter: (node) => { if (node.name === "Comment") comments.push(slice(source, node)!); } });
  assert.deepEqual(comments, ["// 為了 ph", "// 變數", "// 前提 (", "// 結論 )"]);
});

test("輸入到一半的檔案不會 throw", () => {
  for (let end = 0; end < prop.length; end++) parse(prop.slice(0, end));
});
