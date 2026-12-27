import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check } from 'mmv3'
import { toPlain, writeStatement } from '../src/source.ts'
import { base } from './maps.ts'

test('.mmv3 的內容不變', () => {
  const source = '// 說明\ntype wff #000000;\n'
  assert.equal(toPlain('a.mmv3', source), source)
})

test('.mmv3.md 只留下區塊的內容，位置不變', () => {
  const source = '# 標題\r\n\r\n```mmv3\r\ntype a #000000;\r\n```\r\n\r\n```text\ntype b #000000;\n```\n\n~~~mmv3\ntype c #000000;\n~~~\n<!--\n```mmv3\ntype d #000000;\n```\n-->\n'
  const plain = toPlain('a.mmv3.md', source)
  assert.equal(plain.length, source.length)
  assert.deepEqual(plain.match(/\r?\n/g), source.match(/\r?\n/g))
  assert.deepEqual(plain.trim().split(/\s*\n\s*/), ['type a #000000;', 'type c #000000;'])
  assert.equal(plain.indexOf('type a'), source.indexOf('type a'))
  assert.equal(plain.indexOf('type c'), source.indexOf('type c'))
})

test('引用和清單裡的區塊不會留下 ">"', () => {
  const source = '> ```mmv3\n> type a\n>   #000000;\n> ```\n\n- 清單\n\n  ```mmv3\n  type b #000000;\n  ```\n'
  const plain = toPlain('a.mmv3.md', source)
  assert.equal(plain.length, source.length)
  assert.equal(plain.replace(/\s+/g, ' ').trim(), 'type a #000000; type b #000000;')
  assert.equal(plain.indexOf('#000000'), source.indexOf('#000000'))
})

test('敘述寫成原始碼，再檢查一次會得到相同的敘述', () => {
  const setvar = 'type setvar #ff0000; var setvar x() = "x"; var setvar y() = "y"; var setvar z() = "z"; wff eq(setvar, setvar) = "$0 = $1";'
  const statements = ['ax-5(x ph, x y z) { ph, imp ph (eq x y) } = imp (eq x z) (imp ph ps)', 'ax-6() {} = ph']
  for (const expected of statements) {
    const declaration = check(`${base}${setvar} axiom ${expected};`).declarations.at(-1)!
    assert.equal(writeStatement(declaration.name!, declaration.statement!), expected)
  }
  const long = check(`${base} axiom a() {} = imp ph (imp ps (imp ph ps));`).declarations.at(-1)!
  assert.equal(writeStatement('a', long.statement!, 3), 'a() {} = imp ph (imp … (…))')
})
