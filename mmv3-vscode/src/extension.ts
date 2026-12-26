import type MarkdownIt from 'markdown-it'
import type { Range } from 'mmv3'
import { diagnosticsByFile, findDefinition, lineLocator, visibleRange, type Check } from 'mmv3-view'
import * as vscode from 'vscode'
import { Gutter } from './gutter.ts'
import { Preview } from './preview.ts'
import { Project, toUri } from './project.ts'

const SELECTOR: vscode.DocumentSelector = [{ scheme: 'file', language: 'mmv3' }, { scheme: 'file', pattern: '**/*.mmv3.md' }]

export function activate(context: vscode.ExtensionContext): { extendMarkdownIt(md: MarkdownIt): MarkdownIt } {
  const project = new Project()
  const preview = new Preview(project)
  const gutter = new Gutter(context.extensionUri)
  const diagnostics = vscode.languages.createDiagnosticCollection('mmv3')
  const status = vscode.window.createStatusBarItem('mmv3.status', vscode.StatusBarAlignment.Left)
  status.name = 'mmv3'
  let checks: ReadonlyMap<string, Check> = new Map()

  context.subscriptions.push(
    project, gutter, diagnostics, status,
    project.onDidCheck((latest) => {
      checks = latest
      showDiagnostics(diagnostics, checks)
      showStatus(status, project, checks)
      gutter.update(checks)
      preview.refresh()
    }),
    vscode.window.onDidChangeActiveTextEditor(() => showStatus(status, project, checks)),
    vscode.window.onDidChangeVisibleTextEditors(() => gutter.update(checks)),
    vscode.languages.registerDefinitionProvider(SELECTOR, {
      provideDefinition: (document, position) => toLinks(project.check(document.uri.path), document.uri.path, document.offsetAt(position)),
    }),
  )
  return { extendMarkdownIt: preview.extendMarkdownIt }
}

function toLinks(check: Check | undefined, path: string, offset: number): vscode.LocationLink[] {
  const found = check && findDefinition(check, path, offset)
  if (!found) return []
  const target = rangeLocator(check.sources.get(found.path)!)
  return [{
    originSelectionRange: rangeLocator(check.sources.get(path)!)(found.origin),
    targetUri: toUri(found.path), targetRange: target(found.range), targetSelectionRange: target(found.selection),
  }]
}

function rangeLocator(source: string): (range: Range) => vscode.Range {
  const locate = lineLocator(source)
  return ({ from, to }) => {
    const [start, end] = [locate(from), locate(to)]
    return new vscode.Range(start.line, start.character, end.line, end.character)
  }
}

function showDiagnostics(collection: vscode.DiagnosticCollection, checks: ReadonlyMap<string, Check>): void {
  const sources = new Map([...checks.values()].flatMap(({ sources }) => [...sources]))
  collection.clear()
  for (const [path, list] of diagnosticsByFile(checks)) {
    const source = sources.get(path)!
    const locate = rangeLocator(source)
    collection.set(toUri(path), list.map(({ code, message, range }) => {
      const item = new vscode.Diagnostic(locate(visibleRange(source, range)), message)
      item.source = 'mmv3'
      item.code = code
      return item
    }))
  }
}

/** 顯示目前的檔案是從哪裡開始檢查的，以及整本書有幾個錯誤。 */
function showStatus(status: vscode.StatusBarItem, project: Project, checks: ReadonlyMap<string, Check>): void {
  const uri = vscode.window.activeTextEditor?.document.uri
  const check = uri?.scheme === 'file' ? checks.get(uri.path) : undefined
  if (!uri || !check) return status.hide()
  const { entry, settings, result: { ok, diagnostics: { length } } } = check
  status.text = `${ok ? '$(check)' : `$(error) ${length}`} ${entry.slice(entry.lastIndexOf('/') + 1)}`
  status.tooltip = `mmv3：從 ${vscode.workspace.asRelativePath(toUri(entry))} 開始檢查，${settings === undefined ? '' : `使用 ${vscode.workspace.asRelativePath(toUri(settings))}，`}${ok ? '沒有錯誤' : `共 ${length} 個錯誤`}。按一下打開它`
  const missing = project.missingEntry(uri.path)
  if (missing !== undefined) {
    status.text += ' $(warning) 找不到設定的起點'
    status.tooltip = `設定 mmv3.entry 指定的 ${vscode.workspace.asRelativePath(toUri(missing))} 不存在，所以改成自動尋找。\n${status.tooltip}`
  }
  status.backgroundColor = missing === undefined ? undefined : new vscode.ThemeColor('statusBarItem.warningBackground')
  status.command = { title: '打開起點', command: 'vscode.open', arguments: [toUri(entry)] }
  status.show()
}
