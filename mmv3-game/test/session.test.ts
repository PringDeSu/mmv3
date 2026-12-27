import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBook } from 'mmv3'
import { add, exportBook, loadMap, loadSession, newSession, progress, remove, replace, saveSession, submit, type Session } from '../src/index.ts'
import { readFixture } from './files.ts'
import { a1i, a2i, base, macros, makeMap, play, syl, sylAlone } from './maps.ts'

const map = makeMap([base, a1i, a2i, syl])
const names = (session: Session) => session.accepted.map(({ name }) => name)
const waiting = (session: Session) => session.pending.map(({ name }) => name)

test('核心的 macro-book 可以玩到 100%，匯出的書能通過檢查', () => {
  const loaded = loadMap('book.settings.json', readFixture('macro-book'))
  assert.ok(loaded.ok)
  let session = newSession(loaded.map)
  assert.deepEqual([progress(session).proved, progress(session).total], [0, 3])

  assert.deepEqual(add(session, 'a1d'), { ok: false, reason: 'missing', names: ['syl'] })
  assert.deepEqual(add(session, 'syl'), { ok: false, reason: 'not-given', names: [] })
  assert.deepEqual(add(session, 'nope'), { ok: false, reason: 'not-given', names: [] })
  session = play(loaded.map, sylAlone)
  for (const name of ['a1d', 'a2i']) {
    const added = add(session, name)
    assert.ok(added.ok)
    assert.deepEqual([added.accepted, added.diagnostics], [[name], []])
    session = added.session
    assert.deepEqual(add(session, name), { ok: false, reason: 'accepted', names: [] })
  }
  assert.equal(progress(session).proved, 1)
  for (const name of ['a1i', 'id']) session = submit(session, 'draft.mmv3', loaded.map.theorems.get(name)!.source).session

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

test('進度列出附證明的定理還缺少什麼，但不透露目標的證明', () => {
  const given = makeMap([base, a1i, a2i, `// @given\n${syl}`])
  const theorems = (session: Session) => progress(session).chapters.flatMap((chapter) => chapter.theorems).map(({ name, accepted, missing }) => [name, accepted, missing])
  assert.deepEqual(theorems(newSession(given)), [['a1i', false, undefined], ['a2i', false, undefined], ['syl', false, ['a1i', 'a2i']]])
  assert.deepEqual(theorems(play(given, a1i)), [['a1i', true, undefined], ['a2i', false, undefined], ['syl', false, ['a2i']]])
  // 自己證明附證明的定理
  const own = play(given, sylAlone)
  assert.deepEqual([own.accepted[0]!.given, progress(own).proved, progress(own).total], [false, 0, 2])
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

test('替換中間的宣告，不成立的放進 pending，補上之後自動恢復', () => {
  const session = play(map, 'var wff my.x() = "x"; wff my.f(wff, wff) = "$0 $1";', a1i, 'theorem my.t() { my.f my.x ph } = imp ps (my.f my.x ph): by { qed: a1i[..] !0; }', a2i)
  const changed = replace(session, 'my.f', 'f.mmv3', 'wff my.f(wff) = "$0";')
  assert.ok(changed.ok)
  assert.deepEqual([names(changed.session), waiting(changed.session), changed.waiting], [['my.x', 'my.f', 'a1i', 'a2i'], ['my.t'], ['my.t']])

  // 有新的宣告加入時再試一次
  const back = replace(changed.session, 'my.f', 'f.mmv3', 'wff my.f(wff, wff) = "$1 $0";')
  assert.ok(back.ok)
  assert.deepEqual([names(back.session), waiting(back.session), back.waiting], [['my.x', 'my.f', 'a1i', 'a2i', 'my.t'], [], []])

  // 也可以移除，或用同名的宣告代替
  const removed = remove(changed.session, 'my.t')
  assert.ok(removed.ok)
  assert.deepEqual([names(removed.session), waiting(removed.session)], [names(changed.session), []])
  const other = submit(changed.session, 'd.mmv3', a1i.replace('a1i', 'my.t'))
  assert.deepEqual([other.accepted, other.restored, waiting(other.session)], [['my.t'], [], []])
})

test('替換的宣告留在原本的位置，只能引用前面的', () => {
  const session = play(map, a1i.replace('a1i', 'my.h'), a1i, a2i, syl)
  const earlier = replace(session, 'a1i', 'd.mmv3', `${a2i} theorem a1i() { ph } = imp ps ph: by { qed: my.h[..] !0; }`)
  assert.ok(earlier.ok)
  assert.deepEqual([names(earlier.session), earlier.waiting], [['my.h', 'a1i', 'a2i', 'syl'], []])

  const source = `# 循環\n\n\`\`\`mmv3\ntheorem a1i() { ph } = imp ps ph: by {\n  0: syl[ph: ps, ps: ps, ch: ps] !0 !0;\n  qed: ax-1[..];\n}\n\`\`\`\n`
  const later = replace(session, 'a1i', 'd.mmv3.md', source)
  assert.ok(!later.ok && later.reason === 'rejected')
  assert.deepEqual(later.diagnostics.map(({ file, code, message, range }) => [file, code, message, source.slice(range.from, range.to)]), [
    ['d.mmv3.md', 'UNKNOWN_STATEMENT', '"syl" cannot be used here, because it was accepted after "a1i"', 'syl'],
  ])
  for (const [name, reason] of [['a1i', 'not-in-source'], ['nope', 'not-found']] as const) {
    const result = replace(session, name, 'd.mmv3', a2i)
    assert.ok(!result.ok && result.reason === reason)
  }
})

test('讀取存檔後內容相同', () => {
  const given = makeMap([base, a1i, 'derive a2i = inference ax-2;', syl], { macros })
  const added = add(play(given, 'wff my.f(wff) = "$0";', a1i, 'theorem my.t() { ph } = imp (my.f ph) ph: by { qed: a1i[ps: my.f ph, ..] !0; }'), 'a2i')
  assert.ok(added.ok)
  const changed = replace(added.session, 'my.f', 'f.mmv3', 'wff my.f(wff, wff) = "$0";')
  assert.ok(changed.ok && changed.waiting.length === 1)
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
})
