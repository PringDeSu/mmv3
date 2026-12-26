import { expandDerive, type Declaration } from 'mmv3'
import type { Check } from 'mmv3-view'
import * as vscode from 'vscode'
import { rangeLocator, toUri, type Project } from './project.ts'

// 把 derive 換成一般的定理。怎麼寫由核心決定，這裡只決定要換哪些，以及修改檔案

const MAX_NAMES = 5           // 訊息裡最多列出幾個名稱

/** 游標所在的那一行，或選取範圍裡的 derive。 */
export async function expandSelected(project: Project): Promise<void> {
  const editor = vscode.window.activeTextEditor
  if (!editor) return
  const { document } = editor
  const selected = editor.selections.map((selection) => (selection.isEmpty ? document.lineAt(selection.active).range : selection))
  const { found, kept } = await expand(project, document.uri, ({ file }, range) =>
    file === document.uri.path && selected.some((wanted) => wanted.intersection(range)?.isEmpty === false))
  if (found === 0) void vscode.window.showInformationMessage('這裡沒有 derive。把游標移到要展開的 derive，或選取包含它的範圍')
  warn(kept)
}

/** 目前的檔案所屬的整本書，包括它用到的其他檔案。 */
export async function expandBook(project: Project): Promise<void> {
  const uri = vscode.window.activeTextEditor?.document.uri
  if (!uri) return
  const { found, files, kept } = await expand(project, uri, () => true)
  if (found === 0) void vscode.window.showInformationMessage('這本書沒有 derive')
  else if (files !== 0) void vscode.window.showInformationMessage(`展開了 ${found - kept.length} 個 derive，修改了 ${files} 個檔案，還沒有存檔`)
  warn(kept)
}

interface Expanded {
  found: number               // 有幾個符合的 derive
  files: number               // 修改了幾個檔案
  kept: string[]              // 不能展開的名稱
}

async function expand(project: Project, uri: vscode.Uri, isWanted: (derive: Declaration, range: vscode.Range) => boolean): Promise<Expanded> {
  if (uri.scheme !== 'file') return { found: 0, files: 0, kept: [] }
  // 先打開所有要修改的檔案再檢查，檢查的內容才會和修改的相同
  const files = new Set(derives(project.check(uri.path)).map(({ derive: { file } }) => file))
  await Promise.all([...files].map((file) => vscode.workspace.openTextDocument(toUri(file))))
  const check = project.check(uri.path)

  const edit = new vscode.WorkspaceEdit()
  const wanted = derives(check).filter(({ derive, range }) => isWanted(derive, range))
  const kept = wanted.flatMap(({ derive, range }) => {
    const text = expandDerive(derive, check!.sources.get(derive.file)!)
    if (text === undefined) return [derive.name ?? 'derive']
    edit.replace(toUri(derive.file), range, text)
    return []
  })
  if (edit.size !== 0 && !await vscode.workspace.applyEdit(edit)) {
    void vscode.window.showErrorMessage('檔案剛好有改變，所以沒有展開。請再試一次')
    return { found: wanted.length, files: 0, kept: [] }
  }
  return { found: wanted.length, files: edit.size, kept }
}

function derives(check: Check | undefined): { derive: Declaration; range: vscode.Range }[] {
  if (!check) return []
  const locators = new Map<string, ReturnType<typeof rangeLocator>>()
  return check.result.declarations.filter(({ derived }) => derived).map((derive) => {
    const locate = locators.get(derive.file) ?? rangeLocator(check.sources.get(derive.file)!)
    locators.set(derive.file, locate)
    return { derive, range: locate(derive.range) }
  })
}

function warn(kept: string[]): void {
  if (kept.length === 0) return
  const names = kept.slice(0, MAX_NAMES).join('、') + (kept.length > MAX_NAMES ? ` 等 ${kept.length} 個` : '')
  void vscode.window.showWarningMessage(`沒有展開 ${names}。要通過檢查才能展開，產生的內容太長時也不行`)
}
