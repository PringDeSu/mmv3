import { historyField } from '@codemirror/commands'
import { linter, setDiagnostics } from '@codemirror/lint'
import CodeMirror, { EditorSelection, EditorView, keymap, lineNumbers, Prec } from '@uiw/react-codemirror'
import type { Diagnostic, Range } from 'mmv3'
import { outcomes, type Check } from 'mmv3-view'
import { useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react'
import { isMarkdown } from './path.ts'
import { useText } from './text.ts'
import { languageFor, newBlock } from './language.ts'
import { clickToDefinition, navigation, reportCursor, type Navigation } from './navigation.ts'
import { outcomeGutter, showOutcomes } from './outcomes.ts'
import { startInsert, vimMode } from './vim.ts'

// 游標移動時會更新，靠的是 basicSetup 的 highlightActiveLineGutter
const relativeLineNumbers = lineNumbers({
  formatNumber: (line, { doc, selection }) => {
    const current = doc.lineAt(selection.main.head).number
    return String(line === current ? line : Math.abs(line - current))
  },
})

const basicSetup = { lineNumbers: false, foldGutter: false, autocompletion: false }

// 每個檔案離開時的游標和復原（undo）紀錄，再打開時還原。只在這個分頁裡有效
const states = new Map<string, { doc: string }>()
const stateFields = { history: historyField }

/** 新增 mmv3 區塊，之後可以直接在裡面輸入。只有 Markdown 需要。 */
function insertBlock(view: EditorView): boolean {
  if (view.state.readOnly) return true
  view.dispatch(newBlock(view.state))
  view.focus()
  startInsert(view)
  return true
}

export interface EditorHandle {
  insertBlock: () => void
}

interface Props extends Navigation {
  ref: Ref<EditorHandle>
  path: string
  project?: string                        // 用來分辨路徑相同的檔案，例如遊戲的不同存檔
  content: string
  check: Check | undefined                // undefined 代表還在檢查
  diagnostics: readonly Diagnostic[]
  target: { cursor?: number }             // 游標要移到哪裡，沒有寫時留在上次的位置。每次都要是新的 object
  dark: boolean
  vimEnabled: boolean
  readOnly?: boolean                      // 仍然可以移動游標、選取和跳到定義
  onChange: (content: string) => void     // 必須固定，改變時整個編輯器會重新設定
}

/** 換檔案時要用 key 重新建立，否則復原會回到前一個檔案的內容。 */
export default function Editor({
  ref, path, project = '', content, check, diagnostics, target, dark, vimEnabled, readOnly = false, onChange,
  onCursor, goToDefinition, followLink, goBack,
}: Props) {
  const text = useText()
  const [view, setView] = useState<EditorView>()
  const stateKey = `${project}\n${path}`
  const [initialState] = useState(() => {
    const json = states.get(stateKey)
    // 內容在其他地方改變過時，舊的位置和紀錄都對不上
    return json?.doc === content ? { json, fields: stateFields } : undefined
  })

  const extensions = useMemo(() => [
    // 要比 basicSetup 的快捷鍵優先
    vimEnabled ? Prec.highest(vimMode) : [],
    outcomeGutter,
    relativeLineNumbers,
    languageFor(path),
    // 只啟用錯誤標示。不先放進來的話，重新設定時標示會消失
    linter(null),
    clickToDefinition,
    reportCursor,
    isMarkdown(path) ? keymap.of([{ key: 'Alt-Enter', run: insertBlock }]) : [],
  ], [path, vimEnabled])

  useImperativeHandle(ref, () => ({ insertBlock: () => void (view && insertBlock(view)) }), [view])

  // 要在下面移動游標之前
  useEffect(() => {
    if (view) navigation.set(view, { onCursor, goToDefinition, followLink, goBack })
  }, [view, onCursor, goToDefinition, followLink, goBack])

  useEffect(() => {
    if (view) return () => void states.set(stateKey, view.state.toJSON(stateFields))
  }, [view, stateKey])

  useEffect(() => {
    if (!view) return
    const { doc, selection: current } = view.state
    const selection = target.cursor === undefined ? current : EditorSelection.single(Math.min(target.cursor, doc.length))
    view.dispatch({ selection, effects: EditorView.scrollIntoView(selection.main, { y: 'center' }) })
    view.focus()
  }, [view, target])

  useEffect(() => {
    // 內容和檢查時不同時，位置可能不存在
    if (!view || view.state.doc.toString() !== content) return
    view.dispatch(setDiagnostics(view.state, diagnostics.map(({ range, message, code }) => (
      { ...visibleRange(content, range), message, source: code, severity: 'error' }
    ))))
    if (check) view.dispatch({ effects: showOutcomes(view.state, outcomes(check, path), text) })
  }, [view, content, diagnostics, check, path, text])

  return (
    <CodeMirror
      className="h-100"
      height="100%"
      theme={dark ? 'dark' : 'light'}
      value={content}
      initialState={initialState}
      extensions={extensions}
      basicSetup={basicSetup}
      autoFocus
      readOnly={readOnly}
      onChange={onChange}
      onCreateEditor={setView}
    />
  )
}

// 少了東西時 range 的寬度是零，滑鼠停不上去，看不到訊息。改從前一個字開始標，也就是該補上的地方。
// 設定檔的錯誤都在開頭，前面沒有字，所以標第一個字
function visibleRange(content: string, { from, to }: Range): Range {
  if (from !== to) return { from, to }
  return { from: Math.max(content.slice(0, from).search(/\S\s*$/u), 0), to: Math.max(to, Math.min(1, content.length)) }
}
