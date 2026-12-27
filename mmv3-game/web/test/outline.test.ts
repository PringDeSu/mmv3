import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadMap, newSession, submit, type GameMap } from '../../src/index.ts'
import { countByFile, firstPage, toChapters, toOutline } from '../src/outline.ts'

const BASE = `\`\`\`mmv3
type wff #0000ff;
var wff ph() = "x";
wff imp(wff, wff) = "$0 $1";
axiom ax() { ph } = imp ph ph;
\`\`\`
`

function toMap(files: Record<string, string>, entry = 'book.mmv3.md'): GameMap {
  const result = loadMap(entry, (path) => files[path])
  assert.ok(result.ok, JSON.stringify(result))
  return result.map
}

const MAP = toMap({
  'book.settings.json': '{ "entry": "./book.mmv3.md" }',
  'book.mmv3.md': '# The *book* of `imp`\n\n```mmv3\ninclude "./b/chapter.mmv3.md", "./a.mmv3";\n```\n',
  'b/chapter.mmv3.md': '說明\n\n```mmv3\ninclude "./base.mmv3.md", "./10-t.mmv3";\n```\n\n# 區塊後面的不是標題\n',
  'b/base.mmv3.md': `# 不會顯示\n\n${BASE}`,
  'b/10-t.mmv3': 'theorem t() { ph } = imp ph ph: by { qed: ax !0; }\n\n// @given\ntheorem u() { ph } = imp ph ph: by { qed: t !0; }\n',
  'a.mmv3': '// @given\ntheorem v() { ph } = imp ph ph: by { qed: ax !0; }\n',
}, 'book.settings.json')

test('目錄依 include 的順序，章節檔顯示標題，沒有標題時是資料夾的名稱', () => {
  assert.deepEqual(toOutline(MAP), [{
    path: 'book.mmv3.md',
    title: 'The book of imp',
    items: [
      { path: 'b/chapter.mmv3.md', title: 'b', items: [{ path: 'b/base.mmv3.md', title: 'base' }, { path: 'b/10-t.mmv3', title: '10-t' }] },
      { path: 'a.mmv3', title: 'a' },
    ],
  }])
  assert.equal(firstPage(MAP), 'book.mmv3.md')
})

test('只有一個檔案的書', () => {
  const map = toMap({ 'x.mmv3.md': BASE }, 'x.mmv3.md')
  assert.deepEqual(toOutline(map), [{ path: 'x.mmv3.md', title: 'x' }])
  assert.deepEqual(toChapters(newSession(map)), [])
})

test('主線任務只有目標，檔案的數量包含附證明的', () => {
  const start = newSession(MAP)
  const quest = { name: 't', file: 'b/10-t.mmv3' }
  assert.deepEqual(toChapters(start), [{ path: 'b/chapter.mmv3.md', title: 'b', proved: 0, quests: [{ ...quest, state: 'unproved' }] }])
  assert.deepEqual(countByFile(start), new Map([['b/10-t.mmv3', { added: 0, total: 2 }], ['a.mmv3', { added: 0, total: 1 }]]))

  const { session } = submit(start, 'x.mmv3', 'theorem t() { ph } = imp ph ph: by { qed: ax !0; }')
  assert.equal(toChapters(session)[0]!.proved, 1)
  assert.equal(toChapters(session)[0]!.quests[0]!.state, 'proved')
  assert.deepEqual(countByFile(session).get('b/10-t.mmv3'), { added: 1, total: 2 })

  const lost = { ...session, accepted: [], pending: session.accepted }
  assert.equal(toChapters(lost)[0]!.quests[0]!.state, 'waiting')
})
