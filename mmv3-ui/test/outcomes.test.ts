import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EditorState } from '@uiw/react-codemirror'
import { en } from '../src/text.ts'
import { outcomeGutter, outcomeMarkers, showOutcomes } from '../src/outcomes.ts'

/** 有符號的那幾行，以及符號。 */
function shown(state: EditorState): [line: string, symbol: string][] {
  const result: [string, string][] = []
  state.field(outcomeMarkers).between(0, state.doc.length, (from, _, { mark }) => void result.push([state.doc.lineAt(from).text, mark.symbol]))
  return result
}

test('✓ 和 ✗ 跟著文字移動，檢查完換成新的', () => {
  let state = EditorState.create({ doc: '說明\naxiom a\naxiom b\n', extensions: outcomeGutter })
  assert.deepEqual(shown(state), [])
  state = state.update({ effects: showOutcomes(state, [{ line: 1, ok: true }, { line: 2, ok: false }], en) }).state
  assert.deepEqual(shown(state), [['axiom a', '✓'], ['axiom b', '✗']])

  state = state.update({ changes: { from: 0, insert: '前言\n\n' } }).state
  assert.deepEqual(shown(state), [['axiom a', '✓'], ['axiom b', '✗']])
  state = state.update({ changes: { from: state.doc.line(4).from, to: state.doc.line(5).from } }).state
  assert.deepEqual(shown(state), [['axiom b', '✗']])
  state = state.update({ changes: { from: state.doc.line(4).from, insert: '\n' } }).state
  assert.deepEqual(shown(state), [['axiom b', '✗']])

  state = state.update({ effects: showOutcomes(state, [{ line: 4, ok: false, mark: { symbol: '○', title: '還沒寫', tone: 'muted' } }], en) }).state
  assert.deepEqual(shown(state), [['axiom b', '○']])
})
