import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Books, checkOpen } from 'mmv3-view'
import { SETTINGS, startOf } from '../src/files.ts'

const base = 'type wff #0000ff;\nvar wff ph() = "x";\n'

test('有設定檔時從它開始，沒有時使用以前的起點', () => {
  const files = new Map([
    ['a.mmv3', 'include "./c.mmv3";'], ['b.mmv3', 'include "./c.mmv3";'],
    ['c.mmv3', `${base}axiom ax() {} = ph;`],
  ])
  const start = (files: Map<string, string>) => {
    const books = new Books()
    const read = (path: string) => files.get(path)
    books.update(files.keys(), read)
    return checkOpen(['c.mmv3'], books, read, () => startOf(files, 'b.mmv3')).get('c.mmv3')!.entry
  }
  assert.equal(start(files), 'b.mmv3')
  assert.equal(start(new Map([...files, [SETTINGS, '{ "entry": "./a.mmv3" }']])), 'a.mmv3')
})
