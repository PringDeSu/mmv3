import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { getIndentation, IndentContext, syntaxTree } from '@codemirror/language'
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight'
import { EditorState } from '@uiw/react-codemirror'

// 和 vite.config.ts 的 dedupe 相同：核心有自己的 node_modules，不處理的話會載入兩份 Lezer
registerHooks({
  resolve: (specifier, context, next) => next(specifier, specifier.startsWith('@lezer/') ? { ...context, parentURL: import.meta.url } : context),
})
const { languageFor, linkAt, newBlock } = await import('../src/language.ts')

/** 在 | 的位置換行後，下一行的縮排。null 代表和目前這一行相同。 */
function indentAfter(path: string, text: string): number | null {
  const pos = text.indexOf('|')
  const state = EditorState.create({ doc: text.replace('|', ''), extensions: languageFor(path) })
  return getIndentation(new IndentContext(state, { simulateBreak: pos }), pos)
}

/** 標成關鍵字的文字。 */
function keywords(path: string, source: string): string[] {
  const state = EditorState.create({ doc: source, extensions: languageFor(path) })
  const found: string[] = []
  highlightTree(syntaxTree(state), tagHighlighter([{ tag: tags.keyword, class: 'k' }]), (from, to) => found.push(source.slice(from, to)))
  return found
}

test('Markdown 裡只有 mmv3 區塊會上色，包括清單和引用裡的', () => {
  const source = 'type axiom\n\n```mmv3\ntype wff #000000;\n```\n\n- 清單\n\n  ```mmv3\n  axiom a() {} = ph;\n  ```\n\n> ```mmv3\n> var wff x() = "x";\n> ```\n\n```text\ntheorem\n```\n'
  assert.deepEqual(keywords('a.mmv3.md', source), ['type', 'axiom', 'var'])
  assert.deepEqual(keywords('a.mmv3', 'type wff #000000;'), ['type'])
})

test('derive 的上色和縮排', () => {
  assert.deepEqual(keywords('a.mmv3', 'derive a1i = inference ax-1;\naxiom derive.x() {} = ph;'), ['derive', 'axiom'])
  assert.equal(indentAfter('a.mmv3', 'derive a1i =|'), 2)
  assert.equal(indentAfter('a.mmv3', 'axiom a() {\n|derive b = m c;'), 0)
  assert.equal(indentAfter('a.mmv3', 'theorem a() {\nderive b = m c;|'), 0)      // 只從最近的宣告開始算
})

test('設定檔是一般文字', () => {
  assert.deepEqual(keywords('book.settings.json', '{ "entry": axiom }'), [])
  assert.equal(indentAfter('book.settings.json', '{|'), null)
})

test('mmv3 依括號縮排', () => {
  for (const [path, before, after] of [['a.mmv3', '', ''], ['a.mmv3.md', '說明 (\n\n```mmv3\n', '\n```\n']]) {
    const indent = (text: string) => indentAfter(path, before + text + after)
    assert.equal(indent('theorem a() {|'), 2)
    assert.equal(indent('theorem a() {\n  ph|\n}'), 2)
    assert.equal(indent('theorem a() {\n  ph|}'), 0)
    assert.equal(indent('include|'), 2)
    assert.equal(indent('axiom a() {} = ph;|'), 0)
    assert.equal(indent('// 註解|'), 0)            // 不會受前面的說明文字影響
  }
})

test('清單裡的區塊對齊開頭的 ```', () => {
  const indent = (text: string) => indentAfter('a.mmv3.md', `- 公理：\n\n  \`\`\`mmv3\n  ${text}\n  \`\`\`\n`)
  assert.equal(indent('axiom a() {|'), 4)
  assert.equal(indent('axiom a() {} = ph;|'), 2)
  assert.equal(indent('axiom a() {} = ph;|axiom b() {} = ph;'), 2)
  assert.equal(indent('// 註解|'), 2)
})

test('說明文字不會依括號縮排', () => {
  assert.equal(indentAfter('a.mmv3.md', '說明 (例如|'), null)
  assert.equal(indentAfter('a.mmv3.md', '```mmv3\ntheorem a() {\n```\n\n說明|'), null)
  assert.equal(indentAfter('a.mmv3.md', '```text\n(|\n```'), null)
})

test('游標所在的 Markdown 連結', () => {
  const at = (path: string, text: string) => (
    linkAt(EditorState.create({ doc: text.replace('|', ''), extensions: languageFor(path) }), text.indexOf('|'))
  )
  for (const text of ['見 |[同一*律*](id.mmv3.md#mmv3-id "說明")。', '見 [同一*|律*](id.mmv3.md#mmv3-id "說明")。', '見 [同一*律*](id.mmv3|.md#mmv3-id "說明")。']) {
    assert.equal(at('a.mmv3.md', text), 'id.mmv3.md#mmv3-id')
  }
  assert.equal(at('a.mmv3.md', '- [x|](<a b.mmv3.md>)'), 'a b.mmv3.md')
  assert.equal(at('a.mmv3.md', '<https://|a.org>'), 'https://a.org')
  for (const text of ['見| [x](y)', '[x](y)|。', '[|x]', '`[|x](y)`', '```mmv3\n// [|x](y)\n```']) assert.equal(at('a.mmv3.md', text), undefined)
  assert.equal(at('a.mmv3', '// [|x](y)'), undefined)
})

test('新增 mmv3 區塊', () => {
  /** 游標在 | 的位置時新增，結果裡的 | 是新的游標。 */
  const add = (text: string) => {
    const state = EditorState.create({ doc: text.replace('|', ''), selection: { anchor: text.indexOf('|') }, extensions: languageFor('a.mmv3.md') })
    const after = state.update(newBlock(state)).state
    const { head } = after.selection.main
    return `${after.sliceDoc(0, head)}|${after.sliceDoc(head)}`
  }
  const block = '```mmv3\n|\n```'
  assert.equal(add('|'), block)
  assert.equal(add('a\n|\nb'), `a\n${block}\nb`)
  assert.equal(add('a|b\n\nc'), `ab\n\n${block}\n\nc`)
  // 清單的一部分
  const inList = '  ```mmv3\n  |\n  ```'
  assert.equal(add('- 公理|：\n- b'), `- 公理：\n\n${inList}\n- b`)
  assert.equal(add('- 公理：\n\n  |'), `- 公理：\n\n${inList}`)
  assert.equal(add('  1. a|'), `  1. a\n\n     \`\`\`mmv3\n     |\n     \`\`\``)
  // 在其他區塊裡
  for (const text of ['|```mmv3\nvar\n\n```\nb', '```mmv3|\nvar\n\n```\nb', '```mmv3\nv|ar\n\n```\nb', '```mmv3\nvar\n|\n```\nb', '```mmv3\nvar\n\n```|\nb']) {
    assert.equal(add(text), `\`\`\`mmv3\nvar\n\n\`\`\`\n\n${block}\nb`)
  }
  assert.equal(add('- a\n\n|  ```text\n  x\n  ```'), `- a\n\n  \`\`\`text\n  x\n  \`\`\`\n\n${inList}`)
})
