import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBook } from 'mmv3'
import { exportBook, remove, submit, type Session } from '../src/index.ts'
import { a1i, a2i, base, makeMap, play, syl, sylAlone } from './maps.ts'

// 提交改過的宣告，會換掉原本的

const map = makeMap([base, a1i, a2i, syl])
const helper = 'theorem my.k() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }'
const other = a1i.replace('0:', '// 新的\n0:')
const viaHelper = 'theorem a1i() { ph } = imp ps ph: by { 0: my.k[..]; qed: ax-mp !0 @0; }'

function run(session: Session, source: string, path = 'draft.mmv3') {
  const result = submit(session, path, source)
  const { accepted, pending } = result.session
  const files = exportBook(result.session)
  assert.ok(checkBook('book.settings.json', (path) => files.get(path)).ok)
  return {
    ...result,
    names: accepted.map(({ name }) => name),
    pending: pending.map(({ name }) => name),
    sourceOf: (name: string) => accepted.find((entry) => entry.name === name)?.source,
    errors: result.diagnostics.map(({ code, message, range }) => [code, source.slice(range.from, range.to), message]),
  }
}

test('換成新的證明，依賴它的不受影響', () => {
  const { session, accepted, replaced, waiting, sourceOf, names } = run(play(map, a1i, a2i, syl), other)
  assert.deepEqual([accepted, replaced, waiting, names.toSorted()], [[], ['a1i'], [], ['a1i', 'a2i', 'syl']])
  assert.equal(sourceOf('a1i'), other)
  assert.deepEqual(run(session, a1i).replaced, ['a1i'])
})

test('新的證明可以使用同時提交的輔助定理，以及所有不依賴它的宣告', () => {
  const session = play(map, a1i, a2i, syl, helper.replaceAll('my.k', 'my.later'))
  const helped = run(session, `${helper}\n${viaHelper}\n${syl}`)
  assert.deepEqual([helped.accepted, helped.replaced, helped.skipped, helped.waiting, helped.errors], [['my.k'], ['a1i'], ['syl'], [], []])
  assert.ok(helped.names.indexOf('my.k') < helped.names.indexOf('a1i') && helped.names.indexOf('a1i') < helped.names.indexOf('syl'))
  assert.deepEqual(run(session, viaHelper.replace('my.k', 'my.later')).replaced, ['a1i'])
})

test('不能循環', () => {
  const source = `# 循環\n\n\`\`\`mmv3\ntheorem a1i() { ph } = imp ps ph: by {\n  0: syl[ph: ps, ps: ps, ch: ps] !0 !0;\n  qed: ax-1[..];\n}\n${helper}\n\`\`\`\n`
  const session = play(map, a1i, a2i, syl)
  const { accepted, replaced, errors, sourceOf, names } = run(session, source, 'a.mmv3.md')
  assert.deepEqual(errors, [['UNKNOWN_STATEMENT', 'syl', '"syl" cannot be used here, because it depends on the new "a1i"']])
  // 原本的留著，其他的宣告照常加入
  assert.deepEqual([accepted, replaced, sourceOf('a1i'), names], [['my.k'], [], a1i, ['a1i', 'a2i', 'syl', 'my.k']])
})

test('一次替換很多個，互相依賴的順序和提交的相同', () => {
  const session = play(map, helper, viaHelper, a2i, syl, 'theorem my.end() { imp ph ps, imp ps ch } = imp ph ch: by { qed: syl[..] !0 !1; }')
  const longer = helper.replace('qed: ax-1[..];', '// 新的\nqed: ax-1[..];')
  const { replaced, waiting, errors, names, skipped } = run(session, [longer, viaHelper.replace('0:', '// 新的\n0:'), a2i, syl.replace('0:', '// 新的\n0:')].join('\n\n'))
  assert.deepEqual([replaced, waiting, errors, skipped], [['my.k', 'a1i', 'syl'], [], [], ['a2i']])
  assert.deepEqual(names, ['a2i', 'my.k', 'a1i', 'syl', 'my.end'])
})

test('其中一個沒通過時，只有它維持原本的', () => {
  const session = play(map, helper, viaHelper, a2i, syl)
  const { accepted, replaced, waiting, errors, sourceOf } = run(session, [
    'theorem my.k() {} = imp ph (imp ps ph): by { qed: nope; }', a1i, `${syl.replace('0:', '// 新的\n0:')}`, sylAlone.replace('syl', 'my.s'),
  ].join('\n'))
  assert.deepEqual([accepted, replaced, waiting, errors.map(([code, text]) => [code, text])], [['my.s'], ['a1i', 'syl'], [], [['UNKNOWN_STATEMENT', 'nope']]])
  assert.equal(sourceOf('my.k'), helper)
  // 違反規則的也一樣
  for (const [source, code] of [['derive a1i = inference ax-1;', 'GAME_DERIVE'], [a1i.replace('imp ps ph', 'imp ph ph'), 'GAME_STATEMENT']] as const) {
    const refused = run(session, source)
    assert.deepEqual([refused.replaced, refused.sourceOf('a1i')], [[], viaHelper])
    assert.ok(refused.errors.some(([actual]) => actual === code))
  }
})

test('不再成立的放進 pending，補上之後自動恢復', () => {
  const session = play(map, 'var wff my.x() = "x"; wff my.f(wff, wff) = "$0 $1";', a1i, 'theorem my.t() { my.f my.x ph } = imp ps (my.f my.x ph): by { qed: a1i[..] !0; }', a2i)
  const changed = run(session, 'wff my.f(wff) = "$0";')
  assert.deepEqual([changed.replaced, changed.names, changed.pending, changed.waiting], [['my.f'], ['my.x', 'a1i', 'a2i', 'my.f'], ['my.t'], ['my.t']])
  // 引用不再成立的宣告
  const cite = run(session, `wff my.f(wff) = "$0"; theorem my.u() { ph } = imp ps ph: by { qed: my.t[..] !0; } ${syl}`)
  assert.deepEqual([cite.accepted, cite.waiting, cite.errors.map(([code, text]) => [code, text])], [['syl'], ['my.t'], [['UNKNOWN_STATEMENT', 'my.t']]])
  assert.match(cite.errors[0]![2]!, /because it depends on the new "my\.f"/)

  const back = run(changed.session, 'wff my.f(wff, wff) = "$1 $0";')
  assert.deepEqual([back.pending, back.waiting, back.restored], [[], [], ['my.t']])

  // 也可以移除，或用同名的宣告代替
  const removed = remove(changed.session, 'my.t')
  assert.ok(removed.ok)
  assert.deepEqual([removed.session.accepted.length, removed.session.pending], [4, []])
  const same = run(changed.session, a1i.replace('a1i', 'my.t'))
  assert.deepEqual([same.accepted, same.restored, same.pending], [['my.t'], [], []])
})

test('每一種用到的方式都算依賴', () => {
  const source = {
    'my.T': 'type my.T #000000;',
    'my.v': 'var my.T my.v() = "v";',
    'my.f': 'wff my.f(my.T) = "$0";',
    'my.p': 'var wff my.p() = "p";',
    'my.a': 'theorem my.a() {} = imp (my.f my.v) (imp my.p (my.f my.v)): by { qed: ax-1[ph: my.f my.v, ps: my.p]; }',
    'my.b': 'theorem my.b(my.v my.p) {} = imp ph (imp ps ph): by { qed: ax-1[..]; }',
    'my.c': 'theorem my.c() {} = imp ph (imp ps ph): by { 0: my.a[..]; qed: ax-1[..]; }',
  }
  const session = play(map, ...Object.values(source))
  // 同時提交的新定理用到全部的宣告，所以它們的順序要對
  const last = 'theorem my.z() {} = imp (my.f my.v) (imp my.p (my.f my.v)): by { 0: my.b[..]; 1: my.c[..]; qed: my.a[..]; }'
  const changed = { 'my.T': '#111111', 'my.v': '"w"', 'my.f': '"f"', 'my.p': '"q"', 'my.a': '// 新的\nqed', 'my.b': '// 新的\nqed' }
  for (const [name, text] of Object.entries(changed)) {
    const original = source[name as keyof typeof source]
    const next = original.replace(/#000000|"[^"]*"|qed/, text)
    assert.notEqual(next, original)
    const { accepted, replaced, waiting, errors, sourceOf } = run(session, `${next}\n${last}`)
    assert.deepEqual([accepted, replaced, waiting, errors, sourceOf(name)], [['my.z'], [name], [], [], next])
  }
  const gone = run(session, 'wff my.f(wff) = "$0";')
  assert.deepEqual([gone.replaced, gone.waiting], [['my.f'], ['my.a', 'my.c']])
})

test('同一份草稿裡有原本的又有不同的，是重複宣告', () => {
  const session = play(map, a1i)
  for (const source of [`${a1i}\n${other}`, `${other}\n${a1i}`]) {
    const { replaced, errors, sourceOf } = run(session, source)
    assert.deepEqual([replaced, errors.map(([code]) => code), sourceOf('a1i')], [[], ['DUPLICATE_NAME'], a1i])
  }
})
