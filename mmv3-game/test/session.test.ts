import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBook } from 'mmv3'
import { environment, exportBook, loadMap, loadSession, newSession, progress, remove, saveSession, submit, type Session } from '../src/index.ts'
import { readFixture } from './files.ts'
import { a1i, a2i, base, macros, makeMap, play, syl, sylAlone } from './maps.ts'

const map = makeMap([base, a1i, a2i, syl])
const names = (session: Session) => session.accepted.map(({ name }) => name)

test('核心的 macro-book 可以玩到 100%，匯出的書能通過檢查', () => {
  const loaded = loadMap('book.settings.json', readFixture('macro-book'))
  assert.ok(loaded.ok)
  let session = newSession(loaded.map)
  assert.deepEqual([progress(session).proved, progress(session).total], [0, 3])

  // a1d 由 deduction 產生，要先有 syl
  const source = (name: string) => loaded.map.theorems.get(name)!.source
  assert.deepEqual(submit(session, 'draft.mmv3', source('a1d')).accepted, [])
  session = play(loaded.map, sylAlone, source('a1d'), source('a2i'))
  assert.equal(progress(session).proved, 1)
  for (const name of ['a1i', 'id']) session = submit(session, 'draft.mmv3', source(name)).session

  const { proved, total, chapters } = progress(session)
  assert.deepEqual([proved, total], [3, 3])
  assert.deepEqual(chapters.map(({ path, proved, total, theorems }) => [path, proved, total, theorems.length]), [
    ['ch1/chapter.mmv3.md', 2, 2, 3],
    ['book.mmv3.md', 1, 1, 2],
  ])
  const files = exportBook(session)
  const checked = checkBook('book.settings.json', (path) => files.get(path))
  assert.ok(checked.ok)
  assert.deepEqual(checked.declarations.filter(({ kind }) => kind === 'theorem').map(({ name }) => name), ['syl', 'a1d', 'a2i', 'a1i', 'id'])
})

test('附證明的定理不計入完成度，自己證明它也可以', () => {
  const given = makeMap([base, a1i, a2i, `// @given\n${syl}`])
  for (const [source, isGiven] of [[syl, true], [sylAlone, false]] as const) {
    const session = play(given, a1i, a2i, source)
    const { proved, total, chapters } = progress(session)
    assert.deepEqual([proved, total, session.accepted[2]!.given], [2, 2, isGiven])
    assert.deepEqual(chapters[0]!.theorems.map(({ name, given, accepted }) => [name, given, accepted]), [['a1i', false, true], ['a2i', false, true], ['syl', true, true]])
  }
})

test('移除沒有人依賴的宣告', () => {
  const session = play(map, a1i, a2i, syl, 'theorem my.t() { ph } = imp ch ph: by { qed: a1i[ps: ch, ..] !0; }')
  assert.deepEqual(remove(session, 'a1i'), { ok: false, reason: 'used', names: ['syl', 'my.t'] })
  assert.deepEqual(remove(session, 'nope'), { ok: false, reason: 'not-found', names: [] })
  const removed = remove(session, 'syl')
  assert.ok(removed.ok)
  assert.deepEqual(names(removed.session), ['a1i', 'a2i', 'my.t'])
  assert.equal(names(session).length, 4)
})

test('讀取存檔後內容相同', () => {
  const given = makeMap([base, a1i, 'derive a2i = inference ax-2;', syl], { macros })
  const session = play(given, 'wff my.f(wff) = "$0";', a1i, 'theorem my.t() { ph } = imp (my.f ph) ph: by { qed: a1i[ps: my.f ph, ..] !0; }', 'derive a2i = inference ax-2;')
  const changed = submit(session, 'f.mmv3', 'wff my.f(wff, wff) = "$0";')
  assert.equal(changed.waiting.length, 1)
  const loaded = loadSession(given, saveSession(changed.session))
  assert.ok(loaded.ok)
  assert.deepEqual(loaded.session, changed.session)
  const empty = loadSession(given, saveSession(newSession(given)))
  assert.ok(empty.ok)
  assert.deepEqual(empty.session, newSession(given))
})

test('存檔受同樣的規則限制，有問題時不讀取', () => {
  const codes = (accepted: string, pending = '') => {
    const loaded = loadSession(map, { accepted, pending })
    return loaded.ok ? [] : loaded.diagnostics.map(({ file, code }) => [file, code])
  }
  assert.deepEqual(codes(`${a1i} axiom my.c() {} = ph;`), [['accepted.mmv3', 'GAME_AXIOM']])
  assert.deepEqual(codes(syl), [['accepted.mmv3', 'UNKNOWN_STATEMENT'], ['accepted.mmv3', 'UNKNOWN_STATEMENT']])
  assert.ok(codes(a1i, 'theorem my.t(').every(([file, code]) => file === 'pending.mmv3' && code === 'SYNTAX_ERROR'))
  assert.notEqual(codes(a1i, 'theorem my.t(').length, 0)
  assert.deepEqual(codes(a1i, syl), [])
  // 提交時不算錯誤的，在存檔裡也不能有，否則會不見
  assert.deepEqual(codes(a1i.replace(/0: .*;/, 'qed: ;')), [['accepted.mmv3', 'SYNTAX_ERROR']])
  const given = loadSession(makeMap([base, a1i, a2i, `// @given\n${syl}`]), { accepted: syl, pending: '' })
  assert.ok(!given.ok && given.diagnostics.length !== 0)
})

test('可以使用的宣告：地圖的基礎，再加上已接受的', () => {
  const list = environment(play(map, a1i, 'var wff my.x() = "x";'))
  assert.deepEqual(list.map(({ declaration }) => declaration.name), ['wff', 'ph', 'ps', 'ch', 'imp', 'ax-mp', 'ax-1', 'ax-2', 'a1i', 'my.x'])
  assert.deepEqual(list.slice(-2).map(({ source }) => source), [a1i, 'var wff my.x() = "x";'])
})
