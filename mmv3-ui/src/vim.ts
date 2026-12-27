import { getCM, vim, Vim } from '@replit/codemirror-vim'
import { EditorSelection, EditorView } from '@uiw/react-codemirror'
import { follow, navigation } from './navigation.ts'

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

Vim.defineAction('follow', (cm) => {
  const view: EditorView = cm.cm6
  follow(view, view.state.selection.main.head)
})
Vim.mapCommand('gd', 'action', 'follow', {}, { context: 'normal' })
Vim.mapCommand('<C-]>', 'action', 'follow', {}, { context: 'normal' })

/** 新增區塊後可以直接輸入，和 o 相同。沒有使用 Vim 時不做任何事。 */
export function startInsert(view: EditorView): void {
  const cm = getCM(view)
  if (cm?.state.vim && !cm.state.vim.insertMode && !cm.state.vim.visualMode) Vim.handleKey(cm, 'i', 'user')
}

// 跳到定義之後，Ctrl+O 跳回來。沒有可以回去的位置時維持原本的作用：回到同一個檔案裡的上一個位置
const goBack = EditorView.domEventHandlers({
  keydown: ({ ctrlKey, key }, view) => {
    const vim = getCM(view)?.state.vim
    if (!ctrlKey || key !== 'o' || !vim || vim.insertMode || vim.visualMode) return false
    return navigation.get(view)?.goBack() ?? false
  },
})

export const vimMode = [goBack, vim({ status: true })]
