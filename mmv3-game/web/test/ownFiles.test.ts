import assert from 'node:assert/strict'
import { test } from 'node:test'
import { UserError } from '../src/errors.ts'
import { en } from '../src/i18n.ts'
import { checkUnused, isOwn, listOwn, ownName, toOwnPath } from '../src/ownFiles.ts'

function problem(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    assert.ok(error instanceof UserError)
    return error.describe(en)
  }
  assert.fail('要有問題')
}

test('名稱變成路徑，沒有副檔名時補上', () => {
  assert.equal(toOwnPath(' tmp '), '/my/tmp.mmv3')
  assert.equal(toOwnPath('a/./b.mmv3.md'), '/my/a/b.mmv3.md')
  assert.equal(toOwnPath('tmp', '.mmv3.md'), '/my/tmp.mmv3.md')
  assert.equal(toOwnPath('mp.2'), '/my/mp.2.mmv3')
  assert.equal(ownName('/my/a/b.mmv3'), 'a/b.mmv3')
  assert.ok(isOwn('/my/a.mmv3'))
  assert.ok(!isOwn('my/a.mmv3'))
  // CLI 自己建的
  assert.ok(isOwn('/work/a.mmv3'))
  assert.equal(ownName('/work/a.mmv3'), 'work/a.mmv3')
})

test('不能使用的名稱', () => {
  for (const input of ['', '  ', 'a/']) assert.equal(problem(() => toOwnPath(input)), en.noFileName)
  for (const input of ['../a', '/a', '.', 'a/../..', '.a', 'a/.b', 'a:b', 'a\\b', 'a?', 'a\nb', 'a./b', 'a.']) assert.equal(problem(() => toOwnPath(input)), en.invalidPath(input))
})

test('不能和其他檔案衝突', () => {
  const others = ['/my/a.mmv3', '/my/b.mmv3/c.mmv3']
  assert.equal(problem(() => checkUnused('/my/a.mmv3', others)), en.alreadyExists('a.mmv3'))
  assert.equal(problem(() => checkUnused('/my/a.mmv3/x.mmv3', others)), en.fileAndFolder('a.mmv3'))
  assert.equal(problem(() => checkUnused('/my/b.mmv3', others)), en.fileAndFolder('b.mmv3'))
  // macOS 和 Windows 不分大小寫
  assert.equal(problem(() => checkUnused('/my/A.mmv3', others)), en.alreadyExists('a.mmv3'))
  assert.equal(problem(() => checkUnused('/my/A.mmv3/x.mmv3', others)), en.fileAndFolder('a.mmv3'))
  checkUnused('/my/a.mmv3.md', others)
})

test('只列出自己的，依名稱排序', () => {
  assert.deepEqual(listOwn(['/my/t10.mmv3', 'a.mmv3', '/work/x.mmv3', '/my/t9.mmv3', 'my/x.mmv3', '/my/z.mmv3']), ['/my/t9.mmv3', '/my/t10.mmv3', '/work/x.mmv3', '/my/z.mmv3'])
})
