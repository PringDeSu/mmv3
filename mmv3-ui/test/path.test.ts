import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitExtension } from '../src/path.ts'

test('分開名稱和副檔名', () => {
  assert.deepEqual(['ch1/a.mmv3', 'ch1/a.mmv3.md', 'a.md'].map(splitExtension), [['ch1/a', '.mmv3'], ['ch1/a', '.mmv3.md'], ['a.md', '']])
})
