import { linter, setDiagnostics } from '@codemirror/lint'
import CodeMirror, { lineNumbers, EditorView, Prec } from '@uiw/react-codemirror'
import type { Diagnostic, Range } from 'mmv3'
import { useEffect, useMemo, useState } from 'react'
import { languageFor } from './language.ts'
import { vimMode } from './vim.ts'

// 游標移動時會更新，靠的是 basicSetup 的 highlightActiveLineGutter
const relativeLineNumbers = lineNumbers({
  formatNumber: (line, { doc, selection }) => {
    const current = doc.lineAt(selection.main.head).number
    return String(line === current ? line : Math.abs(line - current))
  },
})

const basicSetup = { lineNumbers: false, foldGutter: false, autocompletion: false }

interface Props {
  path: string
  content: string
  diagnostics: readonly Diagnostic[]
  dark: boolean
  vimEnabled: boolean
  // 以下兩個必須固定，改變時整個編輯器會重新設定
  onChange: (content: string) => void
  onCursor: (position: number) => void
}

/** 換檔案時要用 key 重新建立，否則復原（undo）會回到前一個檔案的內容。 */
export default function Editor({ path, content, diagnostics, dark, vimEnabled, onChange, onCursor }: Props) {
  const [view, setView] = useState<EditorView>()

  const extensions = useMemo(() => [
    // 要比 basicSetup 的快捷鍵優先
    vimEnabled ? Prec.highest(vimMode) : [],
    relativeLineNumbers,
    languageFor(path),
    // 只啟用錯誤標示。不先放進來的話，重新設定時標示會消失
    linter(null),
    EditorView.updateListener.of(({ selectionSet, docChanged, state }) => {
      if (selectionSet || docChanged) onCursor(state.selection.main.head)
    }),
  ], [path, vimEnabled, onCursor])

  useEffect(() => {
    // 內容和檢查時不同時，位置可能不存在
    if (!view || view.state.doc.toString() !== content) return
    view.dispatch(setDiagnostics(view.state, diagnostics.map(({ range, message, code }) => (
      { ...visibleRange(content, range), message, source: code, severity: 'error' }
    ))))
  }, [view, content, diagnostics])

  return (
    <CodeMirror
      className="h-100"
      height="100%"
      theme={dark ? 'dark' : 'light'}
      value={content}
      extensions={extensions}
      basicSetup={basicSetup}
      autoFocus
      onChange={onChange}
      onCreateEditor={(view) => {
        setView(view)
        onCursor(view.state.selection.main.head)
      }}
    />
  )
}

// 少了東西時 range 的寬度是零，滑鼠停不上去，看不到訊息。改從前一個字開始標，也就是該補上的地方
function visibleRange(content: string, { from, to }: Range): Range {
  return from === to ? { from: Math.max(content.slice(0, from).search(/\S\s*$/u), 0), to } : { from, to }
}
