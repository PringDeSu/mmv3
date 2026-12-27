import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newSession, submit, type Session } from '../src/index.ts'
import { a1i, a2i, base, macros, makeMap, syl, sylAlone } from './maps.ts'

const map = makeMap([base, a1i, a2i, syl])

/** 提交後的 [接受的名稱, 每個錯誤的 [code, 標示的文字]]。 */
function run(session: Session, source: string, path = 'draft.mmv3') {
  const result = submit(session, path, source)
  for (const { file } of result.diagnostics) assert.equal(file, path)
  return { ...result, errors: result.diagnostics.map(({ code, range }) => [code, source.slice(range.from, range.to)]), messages: result.diagnostics.map(({ message }) => message) }
}

test('不用依照書的順序，也可以先證輔助定理', () => {
  const start = newSession(map)
  const helpers = `${a1i.replace('a1i', 'my.a1i')} ${a2i.replace('a2i', 'my.a2i')} ${syl.replace('a1i', 'my.a1i').replace('a2i', 'my.a2i')}`
  const first = run(start, helpers)
  assert.deepEqual([first.accepted, first.errors], [['my.a1i', 'my.a2i', 'syl'], []])
  // 用後面的定理證明前面的
  const second = run(first.session, 'theorem a1i() { ph } = imp ps ph: by { 0: ax-1[ph: ph, ps: ps]; 1: ax-1[ph: imp ph imp ps ph, ps: ps]; 2: ax-mp @0 @1; 3: my.a1i[..] !0; qed: my.a1i[..] !0; }')
  assert.deepEqual([second.accepted, second.errors], [['a1i'], []])
  assert.deepEqual(start.accepted, [])
})

test('只能引用寫在前面的，也就不會循環', () => {
  const { accepted, errors, messages, session } = run(newSession(map), [a2i, syl, a1i].join('\n'))
  assert.deepEqual([accepted, errors], [['a2i', 'a1i'], [['UNKNOWN_STATEMENT', 'a1i']]])
  assert.match(messages[0]!, /cannot be used before its declaration in "draft\.mmv3"/)
  assert.deepEqual(run(session, syl).accepted, ['syl'])

  const cycle = run(newSession(map), 'theorem my.a() {} = ph: by { qed: my.b[..]; } theorem my.b() {} = ph: by { qed: my.a[..]; }')
  assert.deepEqual([cycle.accepted, cycle.errors], [[], [['UNKNOWN_STATEMENT', 'my.b'], ['UNKNOWN_STATEMENT', 'my.a']]])
})

test('可以隨時加入 type、變數和 symbol，再代入之前的定理', () => {
  const { session } = run(newSession(map), a1i)
  const { accepted, errors } = run(session, `type my.class #00aa00; var my.class my.A() = "A"; wff my.in(my.class) = "$0"; var wff my.ch() = "c";
    theorem my.t() { my.in my.A } = imp my.ch (my.in my.A): by { qed: a1i[ps: my.ch] !0; }`)
  assert.deepEqual([accepted, errors], [['my.class', 'my.A', 'my.in', 'my.ch', 'my.t'], []])
})

test('違反規則的宣告，和引用它的宣告都不接受', () => {
  const use = (name: string, cite: string) => `theorem ${name}() {} = ps: by { qed: ${cite}[..]; }`
  const { accepted, errors, messages } = run(newSession(map), `axiom my.c() {} = ps; ${use('my.1', 'my.c')} ${use('my.2', 'my.1')} ${a1i}`)
  assert.deepEqual(accepted, ['a1i'])
  assert.deepEqual(errors, [['GAME_AXIOM', 'my.c'], ['UNKNOWN_STATEMENT', 'my.c'], ['UNKNOWN_STATEMENT', 'my.1']])
  assert.match(messages[1]!, /was not accepted/)
})

test('名稱要是地圖的定理，或以 my. 開頭', () => {
  const cases: [string, unknown[]][] = [
    [a1i.replace('a1i', 'helper'), [['GAME_NAME', 'helper']]],
    [a1i.replace('a1i', 'my-helper'), [['GAME_NAME', 'my-helper']]],
    ['var wff a1i() = "x";', [['GAME_NAME', 'a1i']]],
    ['wff neg(wff) = "$0";', [['GAME_NAME', 'neg']]],
    ['type t #000000;', [['GAME_NAME', 't']]],
    [a1i.replace('a1i', 'ax-1'), [['GAME_NAME', 'ax-1']]],
  ]
  for (const [source, expected] of cases) assert.deepEqual(run(newSession(map), source).errors, expected)
})

test('目標的敘述要和地圖相同', () => {
  const cases = [
    'theorem a1i() { ps } = imp ph ps: by { 0: ax-1[ph: ps, ps: ph]; qed: ax-mp !0 @0; }',      // 變數的名稱不同
    'theorem a1i() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }',                               // 少了 hypothesis
    'theorem a1i() { ph } = imp ps (imp ps ph): by { 0: ax-1[..]; 1: ax-mp !0 @0; 2: ax-1[ph: imp ps ph, ps: ps]; qed: ax-mp @1 @2; }',
    sylAlone.replace('{ imp ph ps, imp ps ch }', '{ imp ps ch, imp ph ps }').replaceAll('!1', '!x').replaceAll('!0', '!1').replaceAll('!x', '!0'),
  ]
  for (const source of cases) {
    const { accepted, errors } = run(newSession(map), source)
    assert.deepEqual([accepted, errors], [[], [['GAME_STATEMENT', source.includes('syl') ? 'syl' : 'a1i']]])
  }
  // 括號和排版不影響
  assert.deepEqual(run(newSession(map), a1i.replace('imp ps ph:', '(imp\n (ps) ph):')).accepted, ['a1i'])
})

test('distinct variables 可以比地圖少，不能比較多', () => {
  const set = `${base} type set #ff0000; var set x() = "x"; var set y() = "y"; wff all(set, wff) = "$0 $1";
    axiom ax-5(x ph) {} = imp ph (all x ph); axiom ax-w() {} = imp ph (all x ph);`
  const theorem = (dvars: string, cite: string) => `theorem t(${dvars}) {} = imp ph (all x ph): by { qed: ${cite}[x: x, ..]; }`
  const loose = newSession(makeMap([set, theorem('', 'ax-w')]))
  const strict = newSession(makeMap([set, theorem('x ph', 'ax-5')]))
  assert.deepEqual(run(strict, theorem('ph x', 'ax-5')).accepted, ['t'])
  assert.deepEqual(run(strict, theorem('', 'ax-w')).accepted, ['t'])
  const extra = run(loose, theorem('x ph', 'ax-5'))
  assert.deepEqual([extra.accepted, extra.errors], [[], [['GAME_DVARS', 't']]])
  assert.match(extra.messages[0]!, /"ph" and "x"/)
  // 只在證明裡出現的變數不算
  assert.deepEqual(run(loose, theorem('x y, y ph', 'ax-w')).accepted, ['t'])
})

test('只有地圖附的 derive 可以使用', () => {
  const session = newSession(makeMap([base, a1i, 'derive a2i = inference ax-2;'], { macros }))
  const cases: [string, unknown[]][] = [
    ['derive a1i = inference ax-1;', [['GAME_DERIVE', 'a1i']]],
    ['derive my.a1i = inference ax-1;', [['GAME_DERIVE', 'my.a1i']]],
    ['derive a2i = inference ax-1;', [['GAME_DERIVE', 'a2i']]],
    ['derive a2i = inference ax-2;', []],
    [a2i, []],                              // 自己證明也可以
  ]
  for (const [source, expected] of cases) {
    const { session: { accepted }, errors } = run(session, source)
    assert.deepEqual(errors, expected)
    assert.deepEqual(accepted.map(({ given }) => given), expected.length === 0 ? [source.startsWith('derive')] : [])
  }
})

test('重複提交時略過相同的，只有換行和縮排不同也算相同', () => {
  const { session } = run(newSession(map), `${a1i} var wff my.x() = "x";`)
  const again = run(session, `${a1i} var wff my.x() = "x"; ${a2i}`)
  assert.deepEqual([again.accepted, again.skipped, again.errors], [['a2i'], ['a1i', 'my.x'], []])
  const lines = a1i.replaceAll('; ', ';\n')
  const inList = `- 清單\n\n  \`\`\`mmv3\n  ${lines.replaceAll('\n', '\n    ')}\n  \`\`\`\n`
  const moved = run(run(newSession(map), lines).session, inList, 'a.mmv3.md')
  assert.deepEqual([moved.accepted, moved.replaced, moved.skipped], [[], [], ['a1i']])
})

test('還沒寫的證明不算錯誤，但是敘述仍然要相符', () => {
  const empty = (source: string) => source.replace(/\{[^{}]*\}$/, '{\n  // 先想一下\n  qed: ;\n}')
  const { accepted, unwritten, errors, messages } = run(newSession(map), `${empty(a1i)} ${a2i} ${syl} ${empty(syl).replace('syl', 'my.t')}`)
  assert.deepEqual([accepted, unwritten, errors], [['a2i'], ['a1i', 'my.t'], [['UNKNOWN_STATEMENT', 'a1i']]])
  assert.match(messages[0]!, /"a1i" has not been proved yet/)
  const wrong = run(newSession(map), `${empty(a1i).replace('imp ps ph', 'imp ph ph')} ${empty(a2i).replace('a2i', 'nope')}`)
  assert.deepEqual([wrong.unwritten, wrong.errors], [[], [['GAME_STATEMENT', 'a1i'], ['GAME_NAME', 'nope']]])
  // 已經證明的不受影響
  const again = run(run(newSession(map), a1i).session, empty(a1i))
  assert.deepEqual([again.unwritten, again.replaced, again.session.accepted.length], [[], [], 1])
})

test('附證明的定理要先證明它引用的，不算錯誤', () => {
  const given = makeMap([base, a1i, a2i, `// @given\n${syl}`, 'theorem t() { imp ph ps, imp ps ch } = imp ph ch: by { qed: syl[..] !0 !1; }'])
  const last = given.theorems.get('t')!.source
  const early = run(newSession(given), `${a2i} ${syl} ${last}`)
  assert.deepEqual([early.accepted, early.locked, early.errors], [['a2i'], [{ name: 'syl', needs: ['a1i'] }], [['UNKNOWN_STATEMENT', 'syl']]])
  assert.match(early.messages[0]!, /"syl" has not been proved yet/)
  assert.deepEqual(run(early.session, `${a1i} ${syl}`).accepted, ['a1i', 'syl'])
  // 改過的就是玩家自己的，而且不會被地圖附的證明換掉
  const own = run(newSession(given), syl.replace('0:', '// 我的\n0:'))
  assert.deepEqual([own.locked, own.errors], [[], [['UNKNOWN_STATEMENT', 'a1i'], ['UNKNOWN_STATEMENT', 'a2i']]])
  const kept = run(run(newSession(given), sylAlone).session, syl)
  assert.deepEqual([kept.skipped, kept.replaced, kept.session.accepted[0]!.source], [['syl'], [], sylAlone])
})

test('略過和地圖相同的 type、symbol 和 axiom，但是不能修改', () => {
  const page = `${base}${a1i}`
  const same = run(newSession(map), page)
  assert.deepEqual([same.accepted, same.skipped, same.errors], [['a1i'], [], []])
  const changed = run(newSession(map), page.replace('$0 > $1', '$1 < $0').replace('axiom ax-1() {}', 'axiom ax-1() { ph }'))
  assert.deepEqual([changed.accepted, changed.errors], [['a1i'], [['GAME_NAME', 'imp'], ['GAME_AXIOM', 'ax-1']]])
  assert.match(changed.messages[0]!, /"imp" belongs to the map/)
})

test('不同種類的宣告也不能同名', () => {
  const theorem = a1i.replace('a1i', 'my.x')
  const { accepted, errors, session } = run(newSession(map), `var wff my.x() = "x"; ${theorem}`)
  assert.deepEqual([accepted, errors], [['my.x'], [['DUPLICATE_NAME', 'my.x']]])
  const later = run(session, theorem)
  assert.deepEqual([later.replaced, later.errors], [[], [['DUPLICATE_NAME', 'my.x']]])
})

test('證明有錯時使用核心的錯誤，而且只回報一次', () => {
  const { accepted, errors, messages } = run(newSession(map), `${a2i} ${syl} theorem my.b() {} = nope: by { qed: ax-1; }`)
  assert.deepEqual(accepted, ['a2i'])
  assert.deepEqual(errors, [['UNKNOWN_STATEMENT', 'a1i'], ['UNKNOWN_SYMBOL', 'nope'], ['SUBST_MISSING', 'ax-1']])
  assert.match(messages[0]!, /"a1i" has not been proved yet/)
})

test('寫到一半的宣告不影響其他的', () => {
  const source = `${a2i}\n${a1i}\ntheorem my.t() { ph } = imp ps`
  const { accepted, errors } = run(newSession(map), source)
  assert.deepEqual(accepted, ['a2i', 'a1i'])
  assert.ok(errors.length !== 0 && errors.every(([code]) => code === 'SYNTAX_ERROR'))
  const middle = run(newSession(map), `${a2i}\nnonsense "x"\n${a1i}`)
  assert.ok(middle.errors.some(([code]) => code === 'SYNTAX_ERROR'))
  // 打錯字留下的碎片，不能說 a1i 不是地圖的定理
  const typo = run(newSession(map), `${a1i.replace('theorem', 'theorm')}\n${a2i}`)
  assert.deepEqual([typo.accepted, new Set(typo.errors.map(([code]) => code))], [['a2i'], new Set(['SYNTAX_ERROR'])])
})

test('Markdown 的草稿，位置和原檔相同', () => {
  const source = `# 我的\n\n\`$nope\` 和 \`@nope\` 在這裡不檢查。\n\n> \`\`\`mmv3\n> theorem a1i() { ph } =\n>   imp ps ph: by {\n>   0: ax-1[..]; qed: ax-mp !0 @0; }\n> theorem my.t() {} = ph: by { qed: nope; }\n> \`\`\`\n`
  const { accepted, errors, session } = run(newSession(map), source, 'a.mmv3.md')
  assert.deepEqual([accepted, errors], [['a1i'], [['UNKNOWN_STATEMENT', 'nope']]])
  assert.ok(!session.accepted[0]!.source.includes('>'))
})

test('include 和 import 不需要，但不影響其他宣告', () => {
  for (const link of ['import "./a.mmv3";', 'include "./a.mmv3", "./b.mmv3";']) {
    const { accepted, errors } = run(newSession(map), `${link} ${a1i}`)
    assert.deepEqual([accepted, errors], [['a1i'], [['GAME_IMPORT', link]]])
  }
})
