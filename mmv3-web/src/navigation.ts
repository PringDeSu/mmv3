import { EditorView } from '@uiw/react-codemirror'
import { linkAt } from './language.ts'

// 編輯器裡跳到定義、打開連結和跳回來。Vim 的按鍵在 vim.ts

export interface Navigation {
  onCursor: (position: number, line: number) => void       // line 從 0 開始
  goToDefinition: (position: number) => boolean       // 沒有定義時是 false
  followLink: (href: string) => void
  goBack: () => boolean       // 沒有可以回去的位置時是 false
}

/** 每個編輯器目前使用的函式。放在 extension 外面，因為它們常常改變，而換 extension 會重新設定整個編輯器。 */
export const navigation = new WeakMap<EditorView, Navigation>()

/** 跳到 position 的定義。說明文字裡的連結則打開它指到的檔案或網站。 */
export function follow(view: EditorView, position: number): void {
  const handlers = navigation.get(view)
  if (!handlers || handlers.goToDefinition(position)) return
  const href = linkAt(view.state, position)
  if (href !== undefined) handlers.followLink(href)
}

const isMac = /Mac/.test(navigator.platform)

/** Ctrl+點擊（Mac 是 Cmd）。原本會新增一個游標，所以沒有地方可以去時也要取消。 */
export const clickToDefinition = EditorView.domEventHandlers({
  mousedown: (event, view) => {
    if (event.button !== 0 || !(isMac ? event.metaKey : event.ctrlKey)) return false
    const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (position !== null) follow(view, position)
    return true
  },
})

export const reportCursor = EditorView.updateListener.of(({ view, selectionSet, docChanged, state }) => {
  if (!selectionSet && !docChanged) return
  const { head } = state.selection.main
  navigation.get(view)?.onCursor(head, state.doc.lineAt(head).number - 1)
})
