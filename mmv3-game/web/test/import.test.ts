import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { submit } from '../../src/index.ts'
import { UserError } from '../src/errors.ts'
import { decode, findGames, fromZip, isUseful, openFiles, startGame, toZip, type Book, type Files } from '../src/import.ts'
import { en, zh } from '../src/i18n.ts'

function readFolder(folder: URL): Files {
  const paths = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(isUseful).map((path) => path.replaceAll('\\', '/'))
  return new Map(paths.sort().map((path) => [path, readFileSync(join(fileURLToPath(folder), path), 'utf8')]))
}

const MAP = readFolder(new URL('../src/maps/macro-book/', import.meta.url))
const put = (folder: string, files: Files) => [...files].map(([path, content]) => [folder + path, content] as const)

function books(files: Iterable<readonly [string, string]>, name = 'zip'): Pick<Book, 'name' | 'path' | 'entry'>[] {
  const found = findGames(new Map(files), name)
  assert.ok(found.kind === 'books')
  return found.books.map(({ name, path, entry }) => ({ name, path, entry }))
}

function failure(run: () => unknown): UserError {
  try {
    run()
  } catch (error) {
    assert.ok(error instanceof UserError)
    return error
  }
  assert.fail('要有問題')
}

test('內建的地圖和核心的相同', () => {
  assert.deepEqual(MAP, readFolder(new URL('../../../mmv3/test/fixtures/valid/macro-book/', import.meta.url)))
})

test('內建的教學和 mmv3-web 的範例相同', () => {
  assert.deepEqual(readFolder(new URL('../src/maps/tutorial/', import.meta.url)), readFolder(new URL('../../../mmv3-web/src/example/', import.meta.url)))
})

test('內建的地圖都可以玩', () => {
  const maps = new URL('../src/maps/', import.meta.url)
  for (const name of readdirSync(maps)) {
    const files = readFolder(new URL(`${name}/`, maps))
    assert.doesNotThrow(() => startGame({ name, path: name, entry: 'book.settings.json', files }), name)
  }
})

test('找到書，名稱是它的資料夾', () => {
  const settings = 'book.settings.json'
  assert.deepEqual(books(MAP), [{ name: 'zip', path: settings, entry: settings }])
  assert.deepEqual(books(put('one/', MAP)), [{ name: 'one', path: `one/${settings}`, entry: settings }])
  assert.deepEqual(books([...put('all/b/', MAP), ...put('all/a/', MAP), ['all/readme.mmv3.md', '']]), [
    { name: 'a', path: `all/a/${settings}`, entry: settings },
    { name: 'b', path: `all/b/${settings}`, entry: settings },
  ])
})

test('沒有設定檔時從最外層的章節檔開始', () => {
  const files = { 'all.mmv3.md': '```mmv3\ninclude "./x/in.mmv3";\n```', 'x/in.mmv3': 'include "../y.mmv3";', 'y.mmv3': '', 'alone.mmv3': '' }
  assert.deepEqual(books(Object.entries(files)), [{ name: 'zip', path: 'all.mmv3.md', entry: 'all.mmv3.md' }])
  assert.deepEqual(books(put('f/', new Map(Object.entries({ ...files, 'other.mmv3': 'include "./alone.mmv3";' })))), [
    { name: 'all', path: 'f/all.mmv3.md', entry: 'all.mmv3.md' },
    { name: 'other', path: 'f/other.mmv3', entry: 'other.mmv3' },
  ])
  assert.deepEqual(books([['f/a.mmv3', ''], ['f/b.mmv3', '']]).map(({ name }) => name), ['a', 'b'])
})

test('不能當作地圖時列出位置和原因', () => {
  const book = (files: Files): Book => ({ name: 'x', path: 'x', entry: 'x.mmv3', files })
  const error = failure(() => startGame(book(new Map([['x.mmv3', 'type wff #0000ff;\naxiom a() {} = foo;']]))))
  assert.equal(error.describe(zh), zh.brokenMap)
  assert.match(error.errors[0]!, /^x\.mmv3:2: .*foo/)
  assert.equal(error.hidden, 0)

  const many = failure(() => startGame(book(new Map([['x.mmv3', `type wff #0000ff;\n${'axiom a() {} = foo;\n'.repeat(50)}`]]))))
  assert.equal(many.errors.length, 20)
  assert.ok(many.hidden >= 30)
})

test('匯出的存檔可以再匯入，內容相同', () => {
  const { save, files } = startGame({ name: 'x', path: '', entry: 'book.settings.json', files: MAP })
  const { session } = submit(save.session, 'x.mmv3', 'theorem a1i() { ph } = imp ps ph: by { 0: ax-1[..]; qed: ax-mp !0 @0; }')
  const played = openFiles(new Map([...files, ['accepted.mmv3', `${session.accepted[0]!.source}\n`], ['work/ch1/id.mmv3.md', '還沒寫完'], ['my/a.mmv3', '']])).files

  const found = findGames(fromZip(toZip('遊戲', played)), 'zip')
  assert.ok(found.kind === 'save')
  assert.equal(found.name, '遊戲')
  const opened = openFiles(found.files)
  assert.deepEqual(opened.save.session.accepted, session.accepted)
  assert.deepEqual(new Map([...opened.files].sort()), new Map([...played].sort()))
})

test('存檔的地圖不會當作書，留下備份，不留下不需要的檔案', () => {
  const { files } = startGame({ name: 'x', path: '', entry: 'book.settings.json', files: MAP })
  const found = findGames(new Map([...put('game/', files), ...put('game/backup/', files), ['game/map/unused.mmv3', '']]), 'zip')
  assert.ok(found.kind === 'save')
  assert.deepEqual(new Map([...openFiles(found.files).files].sort()), new Map([...files, ...put('backup/', files)].sort()))
})

test('不能使用的存檔說明原因', () => {
  const { files } = startGame({ name: 'x', path: '', entry: 'book.settings.json', files: MAP })
  const open = (path: string, content?: string) => failure(() => {
    const changed = new Map(files)
    if (content === undefined) changed.delete(path)
    else changed.set(path, content)
    openFiles(changed)
  })
  assert.equal(open('map/book.settings.json').describe(en), en.missingInSave('map/book.settings.json'))
  assert.equal(open('game.json', '{}').describe(en), en.invalidSave('game.json'))
  assert.equal(open('game.json', '{ "version": 99 }').describe(en), en.newerSave)
  assert.equal(open('map/ch2/syl.mmv3', 'x').describe(en), en.brokenMap)
  const record = open('accepted.mmv3', 'theorem a1i() { ph } = imp ps ph: by { qed: ax-1; }')
  assert.equal(record.describe(en), en.brokenRecord)
  assert.match(record.errors[0]!, /^accepted\.mmv3:1: /)
})

test('讀取 ZIP', () => {
  const zip = zipSync({ 'a\\b.mmv3': strToU8('x\r\ny'), 'a/../../out.mmv3': strToU8(''), '/etc.mmv3': strToU8(''), '__MACOSX/b.mmv3': new Uint8Array([255]), 'c.png': new Uint8Array([255]) })
  assert.deepEqual(fromZip(zip), new Map([['a/b.mmv3', 'x\ny']]))
  assert.equal(failure(() => fromZip(strToU8('not a zip'))).describe(en), en.unreadableZip)
  assert.equal(failure(() => decode('a.mmv3', new Uint8Array([255]))).describe(en), en.notText('a.mmv3'))
})
