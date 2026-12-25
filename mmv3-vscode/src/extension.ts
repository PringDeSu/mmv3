import { readFileSync } from 'node:fs'
import { normalizePath } from 'mmv3'
import * as vscode from 'vscode'
import { Books, checkOpen, diagnosticsByFile, isSource, lineLocator, visibleRange, type Check } from './checker.ts'

const DELAY = 300             // 停止輸入多久後檢查
const SOURCES = '**/*.{mmv3,mmv3.md}'

export function activate(context: vscode.ExtensionContext): void {
  const diagnostics = vscode.languages.createDiagnosticCollection('mmv3')
  const status = vscode.window.createStatusBarItem('mmv3.status', vscode.StatusBarAlignment.Left)
  status.name = 'mmv3'
  const books = new Books()
  let paths: Promise<string[]> | undefined        // workspace 裡的檔案，undefined 代表要重新尋找
  let checks: ReadonlyMap<string, Check> = new Map()

  const checkNow = async () => {
    // 一般的 Markdown 也會啟動 extension，這時什麼都不用做
    const found = openDocuments().size === 0 ? [] : await (paths ??= findSources())
    // 等待時內容可能改變，所以現在才讀。從這裡開始都是同步的
    const documents = openDocuments()
    const read = (path: string) => documents.get(path)?.getText() ?? readDisk(path)
    books.update(new Set([...found, ...documents.keys()]), read)
    checks = checkOpen(documents.keys(), books, read, configuredEntry)

    const sources = new Map([...checks.values()].flatMap(({ sources }) => [...sources]))
    diagnostics.clear()
    for (const [path, list] of diagnosticsByFile(checks)) {
      const source = sources.get(path)!
      const locate = lineLocator(source)
      diagnostics.set(toUri(path), list.map(({ code, message, range }) => {
        const { from, to } = visibleRange(source, range)
        const [start, end] = [locate(from), locate(to)]
        const item = new vscode.Diagnostic(new vscode.Range(start.line, start.character, end.line, end.character), message)
        item.source = 'mmv3'
        item.code = code
        return item
      }))
    }
    showStatus()
  }

  const showStatus = () => {
    const document = vscode.window.activeTextEditor?.document
    const check = document && isFile(document.uri) ? checks.get(document.uri.path) : undefined
    if (!check) return status.hide()
    const { entry, result } = check
    status.text = `${result.ok ? '$(check)' : `$(error) ${result.diagnostics.length}`} ${entry.slice(entry.lastIndexOf('/') + 1)}`
    status.tooltip = `mmv3：從 ${vscode.workspace.asRelativePath(toUri(entry))} 開始檢查，${result.ok ? '沒有錯誤' : `共 ${result.diagnostics.length} 個錯誤`}。按一下打開它`
    status.command = { title: '打開起點', command: 'vscode.open', arguments: [toUri(entry)] }
    status.show()
  }

  let timer: NodeJS.Timeout | undefined
  const checkLater = (delay = DELAY) => {
    clearTimeout(timer)
    timer = setTimeout(() => void checkNow(), delay)
  }
  const onDocument = (delay?: number) => ({ uri }: vscode.TextDocument) => {
    if (isFile(uri)) checkLater(delay)
  }

  const watcher = vscode.workspace.createFileSystemWatcher(SOURCES)
  const onList = () => {
    paths = undefined
    checkLater()
  }

  context.subscriptions.push(
    diagnostics, status, watcher,
    vscode.workspace.onDidChangeTextDocument(({ document }) => onDocument()(document)),
    vscode.workspace.onDidOpenTextDocument(onDocument(0)),
    vscode.workspace.onDidCloseTextDocument(onDocument(0)),
    vscode.window.onDidChangeActiveTextEditor(showStatus),
    watcher.onDidChange(() => checkLater()),
    watcher.onDidCreate(onList),
    watcher.onDidDelete(onList),
    vscode.workspace.onDidChangeWorkspaceFolders(onList),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('mmv3')) checkLater(0)
    }),
    { dispose: () => clearTimeout(timer) },
  )
  checkLater(0)
}

function isFile(uri: vscode.Uri): boolean {
  return uri.scheme === 'file' && isSource(uri.path)
}

async function findSources(): Promise<string[]> {
  const uris = await vscode.workspace.findFiles(SOURCES, '**/node_modules/**')
  return uris.filter(isFile).map(({ path }) => path)
}

function openDocuments(): Map<string, vscode.TextDocument> {
  return new Map(vscode.workspace.textDocuments.filter(({ uri }) => isFile(uri)).map((document) => [document.uri.path, document]))
}

/** 設定裡指定的起點，相對於 path 所在的 workspace folder。 */
function configuredEntry(path: string): string | undefined {
  const uri = toUri(path)
  const entry = vscode.workspace.getConfiguration('mmv3', uri).get<string>('entry')
  const folder = vscode.workspace.getWorkspaceFolder(uri)
  return entry && folder ? normalizePath(`${folder.uri.path}/${entry}`) : undefined
}

// 核心的路徑以 "/" 分隔，和 uri.path 相同；讀硬碟時要換成系統的寫法

function toUri(path: string): vscode.Uri {
  return vscode.Uri.from({ scheme: 'file', path })
}

function readDisk(path: string): string | undefined {
  try {
    // TextDecoder 會去掉 BOM，和打開檔案時相同
    return new TextDecoder().decode(readFileSync(toUri(path).fsPath))
  } catch {
    return undefined
  }
}
