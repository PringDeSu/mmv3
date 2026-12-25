import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkFrom } from 'mmv3-view'
import { searchDeclarations, visibleDeclarations } from '../src/check.ts'

const base = 'type wff #0000ff;\nvar wff ph() = "x";\n'
const check = (files: Map<string, string>, entry: string) => checkFrom(entry, (path) => files.get(path))!

test('列出看得到的宣告，最近的在最前面', () => {
  const { result } = check(new Map([
    ['book.mmv3', 'include "./base.mmv3", "./a.mmv3", "./b.mmv3";'],
    ['base.mmv3', base],
    ['a.mmv3', 'import "./extra.mmv3"; axiom a() {} = ph;'],
    ['b.mmv3', 'axiom b1() {} = ph; axiom b2() {} = nope; axiom'],
    ['extra.mmv3', 'import "./base.mmv3"; axiom extra() {} = ph;'],
  ]), 'book.mmv3')
  const names = (file: string) => visibleDeclarations(result, file).map(({ name }) => name)
  assert.deepEqual(names('a.mmv3'), ['a', 'extra', 'ph', 'wff'])
  assert.deepEqual(names('extra.mmv3'), ['extra', 'ph', 'wff'])
  assert.deepEqual(names('b.mmv3'), ['b2', 'b1', 'a', 'extra', 'ph', 'wff'])
  assert.deepEqual(names('book.mmv3'), names('b.mmv3'))
})

test('依名稱的開頭搜尋', () => {
  const source = `${base}axiom ax-10() {} = ph; axiom ax-2() {} = ph; axiom Ax() {} = ph; axiom max() {} = ph;`
  const { result } = check(new Map([['a.mmv3', source]]), 'a.mmv3')
  const all = visibleDeclarations(result, 'a.mmv3')
  assert.deepEqual(searchDeclarations(all, 'aX').map(({ name }) => name), ['Ax', 'ax-2', 'ax-10'])
  assert.deepEqual(searchDeclarations(all, 'zz'), [])
  assert.equal(searchDeclarations(all, ''), all)
})
