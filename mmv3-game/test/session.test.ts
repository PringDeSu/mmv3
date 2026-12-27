import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBook } from 'mmv3'
import { environment, exportBook, loadMap, loadSession, newSession, progress, readPage, remove, replace, saveSession, submit, type Session } from '../src/index.ts'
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
  const session = play(given, 'wff my.f(wff) = "$0";', a1i, 'theorem my.t() { ph } = imp (my.f ph) ph: by { qed: a1i[ps: my.f ph, ..] !0; }', 'derive a2i = inference ax-2;')
  const changed = replace(session, 'my.f', 'f.mmv3', 'wff my.f(wff, wff) = "$0";')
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

test('地圖的檔案不顯示還沒證明的目標的證明，其他內容不變', () => {
  const page = (first: string, second: string) => `# 書

\`\`\`mmv3
${base}\`\`\`

> 提示
>
> \`\`\`mmv3
> theorem a1i() { ph } = imp ps ph: by { ${first} }
> theorem a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch): by {
>   ${second}
> }
> \`\`\`

完
`
  const proofs = ['0: ax-1[..]; qed: ax-mp !0 @0;', '0: ax-2[..];\n>   qed: ax-mp !0 @0;'] as const
  const loaded = loadMap('book.mmv3.md', (path) => (path === 'book.mmv3.md' ? page(...proofs) : undefined))
  assert.ok(loaded.ok)
  assert.equal(readPage(newSession(loaded.map), 'book.mmv3.md'), page('…', '…'))
  assert.equal(readPage(play(loaded.map, a1i), 'book.mmv3.md'), page(proofs[0], '…'))
  assert.equal(readPage(play(loaded.map, a1i, a2i), 'book.mmv3.md'), page(...proofs))
  assert.equal(readPage(newSession(loaded.map), 'nope.mmv3'), undefined)

})

test('證明裡的註解也是答案，附證明的定理則全部顯示', () => {
  const file = (proof: string) => `${base}theorem a1i() { ph } = imp ps ph: // 提示 {
by // 提示
{
  ${proof}
} // 之後
derive a2i = inference ax-2;
// @given
${syl.replace('0:', '// 為什麼\n0:')}`
  const map = makeMap([file('// 先用 ax-1 {\n  0: ax-1[..];\n  // 再用 ax-mp }\n  qed: ax-mp !0 @0;\n  // 完成')], { macros })
  assert.equal(readPage(newSession(map), '0.mmv3'), file('…'))
})

test('可以使用的宣告：地圖的基礎，再加上已接受的', () => {
  const list = environment(play(map, a1i, 'var wff my.x() = "x";'))
  assert.deepEqual(list.map(({ declaration }) => declaration.name), ['wff', 'ph', 'ps', 'ch', 'imp', 'ax-mp', 'ax-1', 'ax-2', 'a1i', 'my.x'])
  assert.deepEqual(list.slice(-2).map(({ source }) => source), [a1i, 'var wff my.x() = "x";'])
})
