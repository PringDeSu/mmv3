import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pullPage, readSave, recordFiles, submit, takeFrom } from '../../src/index.ts'
import { UserError } from '../src/errors.ts'
import { en } from '../src/i18n.ts'
import { startGame, type Book, type Files } from '../src/import.ts'
import { describeUpdate, planUpdate } from '../src/update.ts'
import { withChanges } from './changes.ts'

const BASE = 'type wff #0000ff;\nvar wff ph() = "x";\nwff imp(wff, wff) = "$0 $1";\naxiom ax() { ph } = imp ph ph;\n'
const theorem = (name: string) => `theorem ${name}() { ph } = imp ph ph: by { qed: ax !0; }\n`

function toBook(files: Record<string, string>): Book {
  const names = Object.keys(files)
  return {
    name: 'new', path: '', entry: 'book.mmv3',
    files: new Map([['book.mmv3', names.map((name) => `include "./${name}";\n`).join('')], ...Object.entries(files)]),
  }
}
const OLD = { 'base.mmv3': BASE, 'a.mmv3': theorem('a'), 'b.mmv3': theorem('b'), 'c.mmv3': theorem('c') }

/** 證明了 a，還有改過和沒改過的檔案。 */
function played(work: Record<string, string>): Files {
  const { save, files } = startGame(toBook(OLD))
  const { session } = submit(save.session, 'x.mmv3', theorem('a'))
  return new Map([...files, ...recordFiles({ ...save, session }), ...Object.entries(work).map(([path, content]) => [`work/${path}`, content] as const)])
}

test('更新之後的存檔可以讀取，並留下更新前的', () => {
  const files = played({})
  const plan = planUpdate(files, toBook({ ...OLD, 'd.mmv3': theorem('d') }))
  assert.deepEqual(plan.added, ['d'])
  const after = withChanges(files, plan.changes)

  const save = readSave((path) => after.get(path))
  assert.ok(save.ok)
  assert.equal(save.save.source, 'new')
  assert.deepEqual(save.save.session.accepted.map(({ name }) => name), ['a'])
  assert.equal(save.save.session.map.theorems.size, 4)
  const backup = takeFrom('backup', after)
  assert.deepEqual(new Map([...backup].sort()), new Map([...files].sort()))

  // 再更新一次，只留下最近一次的備份，不見的地圖檔案也刪除
  const next = withChanges(after, planUpdate(after, toBook({ 'base.mmv3': BASE, 'a.mmv3': theorem('a') })).changes)
  assert.deepEqual([...takeFrom('map', next).keys()].sort(), ['a.mmv3', 'base.mmv3', 'book.mmv3'])
  assert.ok(next.has('backup/map/d.mmv3'))
  assert.ok(![...next.keys()].some((path) => path.startsWith('backup/backup/')))
})

test('改過的檔案不覆蓋，沒有改過的跟著更新', () => {
  const start = played({})
  const { session } = startGame(toBook(OLD)).save
  const files = new Map([...start, ['work/b.mmv3', pullPage(session, 'b.mmv3')!], ['work/a.mmv3', '// 改過'], ['work/c.mmv3', '// 也改過']])
  const plan = planUpdate(files, toBook({ 'base.mmv3': BASE, 'a.mmv3': `// 說明\n${theorem('a')}`, 'b.mmv3': `// 說明\n${theorem('b')}` }))
  assert.deepEqual([plan.kept, plan.orphans], [['a.mmv3'], ['c.mmv3']])
  assert.deepEqual([...takeFrom('work', withChanges(files, plan.changes)).keys()], ['a.mmv3', 'c.mmv3'])
  const text = describeUpdate(plan, en)
  assert.ok(text.includes(en.updateKept(1, 'a.mmv3')))
  assert.ok(text.includes(en.updateOrphans(1, 'c.mmv3')))
})

test('沒有改變時不用更新，只改說明時說明不受影響', () => {
  const files = played({})
  assert.equal(planUpdate(files, toBook(OLD)).changes.size, 0)
  const plan = planUpdate(files, toBook({ ...OLD, 'b.mmv3': `// 說明\n${theorem('b')}` }))
  assert.notEqual(plan.changes.size, 0)
  assert.equal(describeUpdate(plan, en), en.updateSmall)
})

test('不再成立的目標只列在要重新證明的裡面', () => {
  const start = played({})
  const { save } = startGame(toBook(OLD))
  const { session } = submit(save.session, 'x.mmv3', theorem('a') + theorem('my.h'))
  const files = new Map([...start, ...recordFiles({ ...save, session })])
  const renamed = Object.fromEntries(Object.entries(OLD).map(([path, content]) => [path, content.replaceAll('imp', 'to')]))
  const plan = planUpdate(files, toBook(renamed))
  assert.deepEqual([plan.reopened, plan.waiting], [['a'], ['a', 'my.h']])
  assert.equal(describeUpdate(plan, en), `${en.updateReopened(1, 'a')}\n${en.updateWaiting(1, 'my.h')}`)

  // 再更新一次時，它們本來就不成立
  const again = planUpdate(withChanges(files, plan.changes), toBook({ ...renamed, 'd.mmv3': theorem('d').replaceAll('imp', 'to') }))
  assert.equal(describeUpdate(again, en), en.updateAdded(1, 'd'))
})

test('不能當作地圖時不更新', () => {
  assert.throws(() => planUpdate(played({}), toBook({ 'base.mmv3': 'x' })), UserError)
})
