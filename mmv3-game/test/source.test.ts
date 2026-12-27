import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toPlain } from '../src/source.ts'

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
