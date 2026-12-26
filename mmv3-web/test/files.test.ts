import assert from 'node:assert/strict'
import { test } from 'node:test'
import { zipSync } from 'fflate'
import { createFile, deleteFiles, FileError, mergeFiles, moveFiles, setStart, SETTINGS, splitExtension, startOf, toFilePath, toFolderPath, toNewPath, toTree, type Files } from '../src/files.ts'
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

const settings = (entry: string) => `{ "macros": { "inference": {} }, "entry": "${entry}" }`

test('起點寫在設定檔裡，沒有設定檔時使用以前的起點', () => {
  assert.equal(startOf(files, undefined), undefined)
  assert.equal(startOf(files, 'book.mmv3'), 'book.mmv3')
  const created = setStart(files, 'ch1/a.mmv3')
  assert.equal(created.get(SETTINGS), '{\n  "entry": "./ch1/a.mmv3"\n}\n')
  assert.equal(startOf(created, 'book.mmv3'), 'ch1/a.mmv3')
  assert.deepEqual([...deleteFiles(created, SETTINGS)], [...files])

  // 其他設定保留
  const changed = setStart(new Map([...files, [SETTINGS, settings('./book.mmv3')]]), 'ch10.mmv3')
  assert.deepEqual(JSON.parse(changed.get(SETTINGS)!), { macros: { inference: {} }, entry: './ch10.mmv3' })
})

test('設定檔有錯時不會被覆蓋，也不會改用以前的起點', () => {
  for (const content of ['', '{', '[]', 'null', '"a"']) {
    const broken: Files = new Map([...files, [SETTINGS, content]])
    rejects(() => setStart(broken, 'book.mmv3'))
    assert.equal(startOf(broken, 'book.mmv3'), undefined)
    assert.equal(moveFiles(broken, 'book.mmv3', 'a.mmv3').get(SETTINGS), content)
  }
  // 只有 entry 有錯時可以修正
  assert.equal(startOf(setStart(new Map([...files, [SETTINGS, '{ "entry": 1 }']]), 'book.mmv3'), undefined), 'book.mmv3')
})

test('移動起點或設定檔時更新 entry', () => {
  const move = (path: string, entry: string, from: string, to: string) => {
    const [content] = [...moveFiles(new Map([...files, [path, settings(entry)]]), from, to)].filter(([path]) => path.endsWith(SETTINGS)).map(([, content]) => content)
    return content === settings(entry) ? 'same' : JSON.parse(content!).entry
  }
  assert.equal(move(SETTINGS, './book.mmv3', 'book.mmv3', 'logic/start.mmv3'), './logic/start.mmv3')
  assert.equal(move(SETTINGS, './ch1/a.mmv3', 'ch1', 'part/ch1'), './part/ch1/a.mmv3')
  assert.equal(move(SETTINGS, './book.mmv3', SETTINGS, `logic/${SETTINGS}`), '../book.mmv3')
  assert.equal(move(`ch1/${SETTINGS}`, './a.mmv3', 'ch1/a.mmv3', 'a.mmv3'), '../a.mmv3')
  // 不受影響，或一起移動時，排版也不變
  assert.equal(move(SETTINGS, './book.mmv3', 'ch1', 'ch2'), 'same')
  assert.equal(move(`ch1/${SETTINGS}`, './a.mmv3', 'ch1', 'part'), 'same')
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
