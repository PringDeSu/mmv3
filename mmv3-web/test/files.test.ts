import assert from 'node:assert/strict'
import { test } from 'node:test'
import { zipSync } from 'fflate'
import { createFile, deleteFiles, FileError, mergeFiles, moveFiles, splitExtension, toFilePath, toFolderPath, toNewPath, toTree, type Files } from '../src/files.ts'
import { fromZip, toZip } from '../src/zip.ts'

const files: Files = new Map([['book.mmv3', 'b'], ['ch1/a.mmv3', '1'], ['ch1/x/b.mmv3', '2'], ['ch10.mmv3', '3']])
const rejects = (run: () => unknown) => assert.throws(run, FileError)
const bytes = (text: string) => new TextEncoder().encode(text)

test('輸入的路徑會正規化並補上副檔名', () => {
  assert.equal(toFilePath(' ./ch1//a1i '), 'ch1/a1i.mmv3.md')
  assert.equal(toFilePath('nat.add'), 'nat.add.mmv3.md')
  assert.equal(toFilePath('ch1/a1i', '.mmv3'), 'ch1/a1i.mmv3')
  for (const path of ['nat.add.mmv3', 'nat.add.mmv3.md']) assert.equal(toFilePath(path), path)
  assert.equal(toFolderPath('ch1/'), 'ch1')
  for (const input of ['', ' ', 'ch1/', '..', '../a', 'a/../../b', '/a', 'a"b']) rejects(() => toFilePath(input))
})

test('設定檔不用補上副檔名，只能移動', () => {
  for (const path of ['book.settings.json', 'ch1/book.settings.json']) assert.equal(toFilePath(path), path)
  assert.equal(toFilePath('my.settings.json'), 'my.settings.json.mmv3.md')
  assert.equal(toNewPath('book.settings.json', 'logic/book.settings.json'), 'logic/book.settings.json')
  for (const input of ['a', 'a.mmv3', 'logic/', 'logic/settings.json']) rejects(() => toNewPath('book.settings.json', input))
  assert.deepEqual([toNewPath('a.mmv3', 'b'), toNewPath('a.mmv3.md', 'b'), toNewPath('a.mmv3', 'b.mmv3.md')], ['b.mmv3', 'b.mmv3.md', 'b.mmv3.md'])
})

test('分開名稱和副檔名', () => {
  assert.deepEqual(['ch1/a.mmv3', 'ch1/a.mmv3.md', 'a.md'].map(splitExtension), [['ch1/a', '.mmv3'], ['ch1/a', '.mmv3.md'], ['a.md', '']])
})

test('新增檔案不會覆蓋既有的檔案', () => {
  assert.equal(createFile(files, 'ch2/a.mmv3').get('ch2/a.mmv3'), '')
  rejects(() => createFile(files, 'book.mmv3'))
  rejects(() => createFile(files, 'book.mmv3/a.mmv3'))
})

test('移動檔案和資料夾', () => {
  assert.deepEqual([...moveFiles(files, 'ch1', 'part/ch1').keys()], ['book.mmv3', 'part/ch1/a.mmv3', 'part/ch1/x/b.mmv3', 'ch10.mmv3'])
  assert.deepEqual([...moveFiles(files, 'ch1', 'ch1/x').keys()], ['book.mmv3', 'ch1/x/a.mmv3', 'ch1/x/x/b.mmv3', 'ch10.mmv3'])
  assert.deepEqual(moveFiles(files, 'ch1', 'ch1'), files)
  rejects(() => moveFiles(files, 'ch1/a.mmv3', 'book.mmv3'))
  rejects(() => moveFiles(files, 'ch1/a.mmv3', 'ch10.mmv3'))
})

test('刪除資料夾時不影響名稱開頭相同的檔案', () => {
  assert.deepEqual([...deleteFiles(files, 'ch1').keys()], ['book.mmv3', 'ch10.mmv3'])
  assert.deepEqual([...deleteFiles(files, 'ch1/a.mmv3').keys()], ['book.mmv3', 'ch1/x/b.mmv3', 'ch10.mmv3'])
})

test('檔案樹依數字排序', () => {
  const tree = toTree(['ch10/a.mmv3', 'ch2/a.mmv3', 'b.mmv3', 'a.mmv3'])
  assert.deepEqual(tree.files.map(({ name }) => name), ['a.mmv3', 'b.mmv3'])
  assert.deepEqual(tree.folders.map(({ path }) => path), ['ch2', 'ch10'])
})

test('匯出再匯入，內容不變', () => {
  const original: Files = new Map([...files, ['第一章/三段論.mmv3', '// 註解 🎉\n'], ['第一章/前言.mmv3.md', '# 前言\n'], ['第一章/book.settings.json', '{}\n']])
  assert.deepEqual(fromZip(toZip(original)), original)
  assert.equal(mergeFiles(files, original).size, files.size + 3)
  const settings: Files = new Map([['book.settings.json', '{}']])
  assert.deepEqual(fromZip(toZip(settings)), settings)
})

test('匯入時統一換行，略過不是 mmv3 的檔案', () => {
  const zip = zipSync({
    'a.mmv3': bytes('\uFEFF1\r\n2\r3\n'), 'b.mmv3.md': bytes('# b\r\n'), 'README.md': bytes('x'), 'package.json': bytes('{}'),
    '__MACOSX/._a.mmv3': new Uint8Array([0xff]), '__MACOSX/._b.mmv3.md': new Uint8Array([0xff]),
  })
  assert.deepEqual([...fromZip(zip)], [['a.mmv3', '1\n2\n3\n'], ['b.mmv3.md', '# b\n']])
})

test('不能用的 ZIP 會說明原因', () => {
  rejects(() => fromZip(bytes('not a zip')))
  rejects(() => fromZip(zipSync({ 'README.md': bytes('x') })))
  rejects(() => fromZip(zipSync({ '../a.mmv3': bytes('x') })))
  rejects(() => fromZip(zipSync({ 'a.mmv3': new Uint8Array([0xff]) })))
})
