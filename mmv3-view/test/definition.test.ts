import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkFrom } from '../src/checker.ts'
import { findDefinition } from '../src/definition.ts'

const files: Record<string, string> = {
  '/book.mmv3.md': '從 `@t` 開始\n\n```mmv3\ninclude "./base.mmv3", "./nope.mmv3",\n  "./a.mmv3.md", "./derived.mmv3";\n```\n',
  '/base.mmv3': 'type wff #0000ff; // wff\nvar wff ph() = "wff";\nwff imp(wff, wff) = "$0 $1";\naxiom ax(ph) { ph } = imp ph ph;\n',
  '/a.mmv3.md': `說明 \`$imp ph (ph)\`，一般的 \`ph\`

> \`\`\`mmv3
> theorem t() { ph, imp ph ph } = imp ph ph: by {
>   0: ax[ph: imp ph ph] !1;
>   qed: ax !0 @0 @later;
>   later: t;
> }
> \`\`\`
`,
}
files['/derived.mmv3'] = 'derive d = m ax t;\naxiom e() { ph } = ph;\ntheorem f() { ph } = ph: by { qed: d !0; }'
const check = checkFrom('/book.mmv3.md', (path) => files[path])!

/** 游標在 path 裡 before 後面時，跳到哪裡：檔案:行 宣告裡的名稱。 */
function jump(path: string, before: string): string | undefined {
  const at = files[path]!.indexOf(before)
  assert.notEqual(at, -1, before)
  const found = findDefinition(check, path, at + before.length)
  if (!found) return undefined
  const target = files[found.path]!
  assert.ok(found.range.from <= found.selection.from && found.selection.to <= found.range.to)
  return `${found.path}:${target.slice(0, found.selection.from).split('\n').length} ${target.slice(found.selection.from, found.selection.to)}`
}

test('type、symbol、statement 跳到宣告的名稱', () => {
  assert.equal(jump('/base.mmv3', 'var w'), '/base.mmv3:1 wff')
  assert.equal(jump('/base.mmv3', 'imp(wff, '), '/base.mmv3:1 wff')
  assert.equal(jump('/base.mmv3', 'ax('), '/base.mmv3:2 ph')
  assert.equal(jump('/a.mmv3.md', '} = im'), '/base.mmv3:3 imp')
  assert.equal(jump('/a.mmv3.md', '0: '), '/base.mmv3:4 ax')
  assert.equal(jump('/a.mmv3.md', '0: ax'), '/base.mmv3:4 ax')              // 名稱的結尾
  assert.equal(jump('/a.mmv3.md', '['), '/base.mmv3:2 ph')
  assert.equal(jump('/a.mmv3.md', 'theorem '), '/a.mmv3.md:4 t')            // 宣告本身
})

test('derive 的來源，以及跳到 derive', () => {
  assert.equal(jump('/derived.mmv3', '= m '), '/base.mmv3:4 ax')
  assert.equal(jump('/derived.mmv3', '= m ax '), '/a.mmv3.md:4 t')
  assert.equal(jump('/derived.mmv3', 'qed: '), '/derived.mmv3:1 d')
  assert.equal(jump('/derived.mmv3', 'derive '), '/derived.mmv3:1 d')
  assert.equal(jump('/derived.mmv3', '= '), undefined)                      // macro 沒有定義
})

test('說明文字裡的 term 和引用', () => {
  assert.equal(jump('/a.mmv3.md', '`$'), '/base.mmv3:3 imp')
  assert.equal(jump('/a.mmv3.md', '$imp ph (ph'), '/base.mmv3:2 ph')
  assert.equal(jump('/book.mmv3.md', '`@t'), '/a.mmv3.md:4 t')
  assert.equal(jump('/a.mmv3.md', '一般的 `p'), undefined)
})

test('同一個證明裡的 hypothesis 和某一行', () => {
  assert.equal(jump('/a.mmv3.md', '] !'), '/a.mmv3.md:4 imp ph ph')
  assert.equal(jump('/a.mmv3.md', '!0 @'), '/a.mmv3.md:5 0')
  assert.equal(jump('/a.mmv3.md', '@0 @'), '/a.mmv3.md:7 later')
})

test('include 的檔案', () => {
  assert.equal(jump('/book.mmv3.md', '"./ba'), '/base.mmv3:1 ')
  assert.equal(jump('/book.mmv3.md', '"./no'), undefined)
})

test('不是名稱的地方', () => {
  for (const before of ['// w', '"w', 'typ', ' #00', 'imp ph ph;\n']) assert.equal(jump('/base.mmv3', before), undefined)
  assert.equal(jump('/a.mmv3.md', '說'), undefined)
  assert.equal(findDefinition(check, '/x.mmv3', 0), undefined)
})
