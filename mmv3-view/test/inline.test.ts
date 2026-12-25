import assert from 'node:assert/strict'
import { posix } from 'node:path'
import { test } from 'node:test'
import { relativePath } from '../src/inline.ts'

test('相對路徑和 Node 的結果相同', () => {
  const names = ['a', 'b', 'a.mmv3.md']
  const paths = names.flatMap((x) => [`/${x}`, ...names.flatMap((y) => [`/d/${x}/${y}`, `/d${x}/${y}`, `/d/e/${x}/f/${y}`])])
  for (const from of paths) {
    for (const to of paths) {
      // 檔案不會同時是資料夾
      if (from === to || `${from}/`.startsWith(`${to}/`) || `${to}/`.startsWith(`${from}/`)) continue
      assert.equal(relativePath(from, to), posix.relative(posix.dirname(from), to), `${from} → ${to}`)
    }
  }
  // 瀏覽器裡的檔案沒有開頭的 "/"
  assert.equal(relativePath('book.mmv3.md', 'ch1/a.mmv3.md'), 'ch1/a.mmv3.md')
  assert.equal(relativePath('ch1/a.mmv3.md', 'base.mmv3'), '../base.mmv3')
  assert.equal(relativePath('ch1/a.mmv3.md', 'ch2/b.mmv3'), '../ch2/b.mmv3')
})
