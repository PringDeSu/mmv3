import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadMap, newSession, pullPage, readPage, submit, type GameMap } from '../src/index.ts'
import { a1i, a2i, base, macros, makeMap, play, syl, sylAlone } from './maps.ts'

/** 只有一個檔案的地圖。 */
function load(path: string, source: string): GameMap {
  const loaded = loadMap(path, (target) => (target === path ? source : undefined))
  return loaded.ok ? loaded.map : assert.fail(JSON.stringify(loaded.diagnostics))
}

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
  const map = load('book.mmv3.md', page(...proofs))
  assert.equal(readPage(newSession(map), 'book.mmv3.md'), page('…', '…'))
  assert.equal(readPage(play(map, a1i), 'book.mmv3.md'), page(proofs[0], '…'))
  assert.equal(readPage(play(map, a1i, a2i), 'book.mmv3.md'), page(...proofs))
  assert.equal(readPage(newSession(map), 'nope.mmv3'), undefined)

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

test('拉出來的檔案還沒寫證明，寫完可以直接提交', () => {
  const page = (first: string, second: string) => `# 書\n\n\`\`\`mmv3\n${base}theorem a1i() { ph } = imp ps ph: by { ${first} }\n// 提示\n${second}\n\`\`\`\n`
  const map = load('book.mmv3.md', page('0: ax-1[..]; qed: ax-mp !0 @0;', a2i))
  const empty = page('qed: ;', a2i.replace(/0: .*;/, 'qed: ;'))
  const pulled = pullPage(newSession(map), 'book.mmv3.md')!
  assert.equal(pulled, empty)
  const { accepted, unwritten, diagnostics } = submit(newSession(map), 'a.mmv3.md', pulled)
  assert.deepEqual([accepted, unwritten, diagnostics], [[], ['a1i', 'a2i'], []])

  // 使用玩家自己的證明，不是地圖的
  const own = a1i.replace('0:', '// 我的\n0:')
  const session = play(map, own)
  const again = pullPage(session, 'book.mmv3.md')!
  assert.ok(again.includes(own))
  const result = submit(session, 'a.mmv3.md', again)
  assert.deepEqual([result.accepted, result.replaced, result.skipped, result.unwritten], [[], [], ['a1i'], ['a2i']])
  assert.equal(pullPage(newSession(map), 'nope.mmv3.md'), undefined)
})

test('拉出來的檔案保留附證明的定理', () => {
  const map = makeMap([base, `${a1i}\nderive a2i = inference ax-2;\n// @given\n${syl}`], { macros })
  const page = pullPage(newSession(map), '1.mmv3')!
  assert.equal(page, `${a1i.replace(/0: .*;/, 'qed: ;')}\nderive a2i = inference ax-2;\n// @given\n${syl}`)
  const { accepted, unwritten, locked } = submit(newSession(map), '1.mmv3', page)
  assert.deepEqual([accepted, unwritten, locked], [['a2i'], ['a1i'], [{ name: 'syl', needs: ['a1i'] }]])
  // 沒有定理的檔案不用拉
  assert.deepEqual([pullPage(newSession(map), '0.mmv3'), pullPage(newSession(map), 'book.mmv3')], [undefined, undefined])
  assert.ok(pullPage(play(map, sylAlone), '1.mmv3')!.endsWith(sylAlone))
})

test('引用和清單裡的區塊，每一行都有相同的開頭', () => {
  const block = (proof: string[], start: string, next: string) => ['說明', '', `${start}\`\`\`mmv3`, ...`${base}theorem a1i() { ph } = imp ps ph: by {`.split('\n').map((line) => next + line),
    ...proof.map((line) => (next + line).trimEnd()), `${next}\`\`\``, ''].join('\n')
  const proof = ['  0: ax-1[..];', '', '  qed: ax-mp !0 @0;', '}']
  const own = ['  // 我的', '', '  x: ax-1[..];', '  qed: ax-mp !0 @x;', '}']
  for (const [start, next] of [['> ', '> '], ['- ', '  '], ['12. ', '    '], ['> - ', '>   '], ['', '']] as const) {
    const map = load('b.mmv3.md', block(proof, start, next))
    assert.equal(pullPage(newSession(map), 'b.mmv3.md'), block(['  qed: ;', '}'], start, next), start)
    const expected = block(own, start, next)
    // 從同一個檔案提交，或是從別的檔案提交
    const direct = submit(newSession(map), 'b.mmv3.md', expected).session
    const other = play(map, `theorem a1i() { ph } = imp ps ph: by {\n${own.join('\n')}`)
    for (const session of [direct, other]) {
      assert.equal(pullPage(session, 'b.mmv3.md'), expected, start)
      assert.deepEqual(submit(session, 'b.mmv3.md', expected).skipped, ['a1i'], start)
    }
  }
})

test('拉出來的檔案沒有 import', () => {
  const files: Record<string, string> = {
    'main.mmv3': 'include "./base.mmv3", "./a.mmv3", "./b.mmv3.md";',
    'base.mmv3': base,
    'a.mmv3': `// 引用\nimport\n  "./base.mmv3";\n\n${a1i}`,
    'b.mmv3.md': `> \`\`\`mmv3\n> import "./base.mmv3";\n> // 說明\n> ${a2i}\n> \`\`\`\n`,
  }
  const loaded = loadMap('main.mmv3', (path) => files[path])
  assert.ok(loaded.ok, JSON.stringify(loaded))
  const empty = (source: string) => source.replace(/0: .*;/, 'qed: ;')
  assert.equal(pullPage(newSession(loaded.map), 'a.mmv3'), `// 引用\n\n${empty(a1i)}`)
  assert.equal(pullPage(newSession(loaded.map), 'b.mmv3.md'), `> \`\`\`mmv3\n> // 說明\n> ${empty(a2i)}\n> \`\`\`\n`)
})

test('等待中的宣告也使用玩家的證明', () => {
  const map = makeMap([base, a1i, a2i, syl])
  const { session, waiting } = submit(play(map, a1i.replace('a1i', 'my.h'), a2i, syl.replace('a1i', 'my.h')), 'a.mmv3', 'theorem my.h() {} = imp ph (imp ps ph): by { qed: ax-1[..]; }')
  assert.deepEqual(waiting, ['syl'])
  assert.equal(pullPage(session, '3.mmv3'), syl.replace('a1i', 'my.h'))
})
