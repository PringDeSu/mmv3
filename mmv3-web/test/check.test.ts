import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkFrom, declarationAt } from '../src/check.ts'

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
