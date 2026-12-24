import { vim, Vim } from '@replit/codemirror-vim'
import { EditorSelection, type EditorView } from '@uiw/react-codemirror'

// 內建的 Ctrl+W 會把 @1; 分成三次刪，在行首還會刪掉上一行的字。這裡和 terminal 一樣，往回刪到空白為止
Vim.defineAction('deleteWordBefore', (cm) => {
  const view: EditorView = cm.cm6
  view.dispatch(view.state.changeByRange(({ head }) => {
    const line = view.state.doc.lineAt(head)
    const before = line.text.slice(0, head - line.from)
    // 已經在行首時，接回上一行
    const from = before === '' ? Math.max(head - 1, 0) : line.from + before.trimEnd().replace(/\S+$/, '').length
    return { range: EditorSelection.cursor(from), changes: { from, to: head } }
  }), { scrollIntoView: true, userEvent: 'delete.backward' })
})
Vim.mapCommand('<C-w>', 'action', 'deleteWordBefore', {}, { context: 'insert' })

export const vimMode = vim({ status: true })
