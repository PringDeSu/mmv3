import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkFrom, citableNames, declarationAt, searchDeclarations, visibleDeclarations } from '../src/check.ts'

const base = 'type wff #0000ff;\nvar wff ph() = "x";\n'

test('記住檢查時讀了哪些檔案，包括沒有內容的檔案', () => {
  const files = new Map([['book.mmv3', 'include "./a.mmv3", "./empty.mmv3", "./missing.mmv3";'], ['a.mmv3', base], ['empty.mmv3', ''], ['other.mmv3', '']])
  assert.deepEqual([...checkFrom(files, 'book.mmv3').loaded].sort(), ['a.mmv3', 'book.mmv3', 'empty.mmv3'])
})

test('游標所在的宣告', () => {
  const source = `// 註解\n${base}\ntheorem t() { ph } = ph: by {\n  \n`
  const { result } = checkFrom(new Map([['a.mmv3', source]]), 'a.mmv3')
  const nameAt = (cursor: number) => declarationAt(result, 'a.mmv3', cursor)?.name
  assert.equal(nameAt(0), 'wff')
  assert.equal(nameAt(source.indexOf('var')), 'ph')
  assert.equal(nameAt(source.indexOf('var') - 1), 'wff')
  assert.equal(nameAt(source.length), 't')      // 寫到一半，游標在最後一個字後面
  assert.equal(declarationAt(result, 'b.mmv3', 0), undefined)
})

test('列出看得到的宣告，最近的在最前面', () => {
  const { result } = checkFrom(new Map([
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
  const { result } = checkFrom(new Map([['a.mmv3', source]]), 'a.mmv3')
  const all = visibleDeclarations(result, 'a.mmv3')
  assert.deepEqual(searchDeclarations(all, 'aX').map(({ name }) => name), ['Ax', 'ax-2', 'ax-10'])
  assert.deepEqual(searchDeclarations(all, 'zz'), [])
  assert.equal(searchDeclarations(all, ''), all)
})

test('可以引用的 statement', () => {
  const { result } = checkFrom(new Map([
    ['book.mmv3', 'include "./base.mmv3", "./hidden.mmv3", "./chapter.mmv3";'],
    ['chapter.mmv3', 'import "./a.mmv3";'],
    ['base.mmv3', `${base} var wff ax() = "a"; axiom ax-10() {} = ph; axiom ax-2() {} = ph; axiom ax-bad() {} = nope; axiom b() {} = ph;`],
    ['hidden.mmv3', 'import "./base.mmv3"; axiom ax-hidden() {} = ph;'],
    ['a.mmv3', 'import "./base.mmv3"; axiom ax-3() {} = ph; theorem ax-t() {} = ph: by { qed: ax; } axiom ax-later() {} = ph;'],
  ]), 'book.mmv3')
  const theorem = result.declarations.find(({ name }) => name === 'ax-t')!
  // 不包括變數、有錯的、自己、後面的，和看不到的檔案裡的
  assert.deepEqual(citableNames(result, theorem, 'ax'), ['ax-2', 'ax-3', 'ax-10'])
  assert.deepEqual(citableNames(result, theorem, 'zz'), [])
})
