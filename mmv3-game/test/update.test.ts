import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBook } from 'mmv3'
import { add, exportBook, loadSession, progress, saveSession, submit, updateMap, type GameMap, type Session } from '../src/index.ts'
import { a1i, a2i, base, macros, makeMap, play, syl, sylAlone } from './maps.ts'

const ch2 = `wff neg(wff) = "n $0"; axiom ax-3() {} = imp (imp (neg ph) (neg ps)) (imp ps ph);
theorem con4i() { imp (neg ph) (neg ps) } = imp ps ph: by { 0: ax-3[..]; qed: ax-mp !0 @0; }`
const helper = 'theorem my.h() { ph } = imp ch (imp ps ph): by { 0: a1i[..] !0; qed: a1i[ph: imp ps ph, ps: ch] @0; }'
/** 敘述和 a1i 不同，但仍然成立。 */
const a1iSwapped = 'theorem a1i() { ps } = imp ph ps: by { 0: ax-1[ph: ps, ps: ph]; qed: ax-mp !0 @0; }'

/** 更新之後的摘要，並確認匯出的書通過檢查、存檔可以再讀取。 */
function update(session: Session, map: GameMap) {
  const result = updateMap(session, map)
  const files = exportBook(result.session)
  assert.ok(checkBook('book.settings.json', (path) => files.get(path)).ok)
  const loaded = loadSession(map, saveSession(result.session))
  assert.ok(loaded.ok)
  assert.deepEqual(loaded.session, result.session)
  const { session: { accepted }, ...summary } = result
  const { proved, total } = progress(result.session)
  return { ...result, summary: { ...summary, session: undefined }, names: accepted.map(({ name }) => name), score: [proved, total] }
}
const nothing = { added: [], renamed: [], reopened: [], waiting: [], session: undefined }

const full = play(makeMap([base, a1i, a2i, syl]), a1i, a2i, syl, helper)

test('新增章節，包括插入在前面，全部保留', () => {
  for (const parts of [[base, a1i, a2i, syl, ch2], [base, ch2, a2i, a1i, syl]]) {
    const { summary, names, score } = update(full, makeMap(parts))
    assert.deepEqual([summary, names, score], [{ ...nothing, added: ['con4i'] }, ['a1i', 'a2i', 'syl', 'my.h'], [3, 4]])
  }
})

test('完成度分章節計算', () => {
  const chapters = progress(updateMap(full, makeMap([base, a1i, a2i, syl, ch2])).session).chapters
  assert.deepEqual(chapters.map(({ path, proved, total }) => [path, proved, total]), [['book.mmv3', 3, 4]])
})

test('修改顯示方式、說明和證明，全部保留', () => {
  const { summary, names } = update(full, makeMap([base.replace('"$0 > $1"', '"$0 => $1"'), `// 說明\n${a1i}`, a2i, sylAlone]))
  assert.deepEqual([summary, names], [nothing, ['a1i', 'a2i', 'syl', 'my.h']])
})

test('目標改名時跟著改名，引用也一起改', () => {
  const { summary, names, session, score } = update(full, makeMap([base, a1i.replace('a1i', 'weaken'), a2i, syl.replace('a1i', 'weaken')]))
  assert.deepEqual([summary, names, score], [{ ...nothing, renamed: [['a1i', 'weaken']] }, ['weaken', 'a2i', 'syl', 'my.h'], [3, 3]])
  assert.ok(session.accepted.every(({ source }) => !source.includes('a1i')))
})

test('有兩個敘述相同的新目標時，不猜是哪一個', () => {
  const { summary } = update(full, makeMap([base, a1i.replace('a1i', 'x1'), a1i.replace('a1i', 'x2'), a2i, sylAlone]))
  assert.deepEqual(summary, { ...nothing, added: ['x1', 'x2'], renamed: [['a1i', 'my.old.a1i']] })
})

test('目標的敘述改變時保留舊的證明，其他定理不受影響', () => {
  const map = makeMap([base, a1iSwapped, a2i, sylAlone])
  const { summary, names, session, score } = update(full, map)
  assert.deepEqual([summary, names, score], [{ ...nothing, renamed: [['a1i', 'my.old.a1i']], reopened: ['a1i'] }, ['my.old.a1i', 'a2i', 'syl', 'my.h'], [2, 3]])

  // 證明新的目標之後，再改一次
  const proved = submit(session, 'draft.mmv3', a1iSwapped)
  assert.deepEqual(proved.accepted, ['a1i'])
  const again = update(proved.session, makeMap([base, a1i, a2i, sylAlone]))
  assert.deepEqual(again.summary, { ...nothing, renamed: [['a1i', 'my.old.a1i-2']], reopened: ['a1i'] })
  assert.deepEqual(again.names, ['my.old.a1i', 'a2i', 'syl', 'my.h', 'my.old.a1i-2'])
})

test('刪除目標時也保留舊的證明', () => {
  const { summary, names } = update(full, makeMap([base, a2i, sylAlone]))
  assert.deepEqual([summary, names], [{ ...nothing, renamed: [['a1i', 'my.old.a1i']] }, ['my.old.a1i', 'a2i', 'syl', 'my.h']])
})

test('axiom 變成目標時，引用它的先等待，證明之後恢復', () => {
  const weak = 'axiom ax-w() { ph } = imp ps ph;'
  const t = 'theorem t() { ph } = imp ps (imp ps ph): by { 0: ax-w[..] !0; qed: ax-w[ph: imp ps ph, ..] @0; }'
  const proof = a1i.replace('a1i', 'ax-w')
  const { summary, session } = update(play(makeMap([base + weak, t]), t), makeMap([base, proof, t]))
  assert.deepEqual(summary, { ...nothing, added: ['ax-w'], reopened: ['t'], waiting: ['t'] })
  const { accepted, restored, session: after } = submit(session, 'draft.mmv3', proof)
  assert.deepEqual([accepted, restored, after.pending], [['ax-w'], ['t'], []])
})

test('symbol 改名時全部不成立，保留原本的名稱', () => {
  const rename = (text: string) => text.replace(/\bimp\b/g, 'to')
  const { summary, names, session } = update(full, makeMap([base, a1i, a2i, syl].map(rename)))
  assert.deepEqual([summary, names], [{ ...nothing, reopened: ['a1i', 'a2i', 'syl'], waiting: ['a1i', 'a2i', 'syl', 'my.h'] }, []])
  // 改回來就全部恢復
  const back = update(session, full.map)
  assert.deepEqual([back.summary, back.names], [nothing, ['a1i', 'a2i', 'syl', 'my.h']])
})

test('附證明的定理變成目標時要自己證明', () => {
  const before = makeMap([base, a1i, 'derive a2i = inference ax-2;', syl], { macros })
  const added = add(play(before, a1i), 'a2i')
  assert.ok(added.ok)
  const started = submit(added.session, 'draft.mmv3', syl).session
  const { summary, session } = update(started, makeMap([base, a1i, a2i, syl]))
  assert.deepEqual(summary, { ...nothing, reopened: ['a2i', 'syl'], waiting: ['syl'] })
  assert.deepEqual(submit(session, 'draft.mmv3', a2i).restored, ['syl'])
})

test('附證明的定理使用新的證明，刪除時展開成一般的定理', () => {
  const settings = { macros }
  const added = add(play(makeMap([base, a1i, 'derive a2i = inference ax-2;', syl], settings), a1i), 'a2i')
  assert.ok(added.ok)
  const started = submit(added.session, 'draft.mmv3', syl).session
  const given = update(started, makeMap([base, a1i, `// @given\n${a2i}`, syl]))
  assert.deepEqual([given.summary, given.session.accepted[1]!.source, given.session.accepted[1]!.given], [nothing, a2i, true])
  const deleted = update(started, makeMap([base, a1i, sylAlone]))
  assert.deepEqual([deleted.summary, deleted.names], [{ ...nothing, renamed: [['a2i', 'my.old.a2i']] }, ['a1i', 'my.old.a2i', 'syl']])
})

test('附證明的定理改用玩家後來才證明的定理時，自動調整順序', () => {
  const added = add(play(makeMap([base, a1i, 'derive a2i = inference ax-2;', sylAlone], { macros })), 'a2i')
  assert.ok(added.ok)
  const started = submit(added.session, 'draft.mmv3', a1i).session
  const proof = 'theorem a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch): by { 0: a1i[ps: ps, ..] !0; 1: ax-2[..]; qed: ax-mp !0 @1; }'
  const { summary, names } = update(started, makeMap([base, a1i, `// @given\n${proof}`, sylAlone]))
  assert.deepEqual([summary, names], [nothing, ['a1i', 'a2i']])
})

test('目標變成附證明的定理時，玩家的證明仍然保留', () => {
  const { summary, session, score } = update(full, makeMap([base, `// @given\n${a1i.replace('0:', 'x:').replace('@0', '@x')}`, a2i, syl]))
  assert.deepEqual([summary, session.accepted[0]!.given, session.accepted[0]!.source, score], [nothing, false, a1i, [2, 2]])
})

test('只改引用的名稱，不改同名的 symbol 和證明的行', () => {
  const symbol = 'wff my.f(wff) = "a1i";'
  const t = 'theorem my.t() { ph } = imp ps ph: by { a1i: a1i[..] !0; 1: ax-1[ph: imp ps ph, ps: ph]; qed: a1i[..] !0; // a1i\n}'
  const { session } = update(play(makeMap([base, a1i]), `${symbol} ${a1i} ${t}`), makeMap([base, a1i.replace('a1i', 'w')]))
  assert.deepEqual(session.accepted.map(({ source }) => source.match(/\ba1i\b/g)?.length ?? 0), [1, 0, 2])
})
