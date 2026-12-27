import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EditorState } from '@uiw/react-codemirror'
import { en } from '../src/text.ts'
import { outcomeGutter, outcomeMarkers, showOutcomes } from '../src/outcomes.ts'

/** 有符號的那幾行，以及是否通過。 */
function shown(state: EditorState): [line: string, ok: boolean][] {
  const result: [string, boolean][] = []
  state.field(outcomeMarkers).between(0, state.doc.length, (from, _, { ok }) => void result.push([state.doc.lineAt(from).text, ok]))
  return result
}

test('✓ 和 ✗ 跟著文字移動，檢查完換成新的', () => {
  let state = EditorState.create({ doc: '說明\naxiom a\naxiom b\n', extensions: outcomeGutter })
  assert.deepEqual(shown(state), [])
  state = state.update({ effects: showOutcomes(state, [{ line: 1, ok: true }, { line: 2, ok: false }], en) }).state
  assert.deepEqual(shown(state), [['axiom a', true], ['axiom b', false]])

  state = state.update({ changes: { from: 0, insert: '前言\n\n' } }).state
  assert.deepEqual(shown(state), [['axiom a', true], ['axiom b', false]])
  state = state.update({ changes: { from: state.doc.line(4).from, to: state.doc.line(5).from } }).state
  assert.deepEqual(shown(state), [['axiom b', false]])
  state = state.update({ changes: { from: state.doc.line(4).from, insert: '\n' } }).state
  assert.deepEqual(shown(state), [['axiom b', false]])

  state = state.update({ effects: showOutcomes(state, [{ line: 4, ok: true }], en) }).state
  assert.deepEqual(shown(state), [['axiom b', true]])
})
