import { readFileSync } from 'node:fs'
import { isBookSettings, normalizePath, type Range } from 'mmv3'
import { Books, checkOpen, isSource, lineLocator, type Check } from 'mmv3-view'
import * as vscode from 'vscode'

const DELAY = 300             // 停止輸入多久後檢查
const INPUTS = '**/{*.mmv3,*.mmv3.md,book.settings.json}'

/** workspace 裡的 mmv3 檔案、設定檔和檢查結果。檔案改變時會自動重新檢查。 */
export class Project implements vscode.Disposable {
  readonly #books = new Books()
  #paths: readonly string[] = []                            // workspace 裡的檔案
  #finding: Promise<readonly string[]> | undefined          // undefined 代表要重新尋找
  #checks = new Map<string, Check>()
  #entries = new Map<string, Check | undefined>()           // 每個起點的結果
  #isStale = true             // 上次檢查之後有東西改變
  #isUsed = false             // 一般的 Markdown 也會啟動 extension，用到 mmv3 之前什麼都不用做
  #timer: NodeJS.Timeout | undefined
  readonly #didCheck = new vscode.EventEmitter<ReadonlyMap<string, Check>>()
  readonly #disposables: vscode.Disposable[]

  /** 檢查完時觸發，內容是每個打開的檔案的結果。 */
  readonly onDidCheck = this.#didCheck.event

  constructor() {
    const onDocument = (delay: number) => ({ uri }: vscode.TextDocument) => {
      if (isInput(uri)) this.#changed(delay)
    }
    const onList = () => {
      this.#finding = undefined
      this.#changed(DELAY)
    }
    const watcher = vscode.workspace.createFileSystemWatcher(INPUTS)
    this.#disposables = [
      this.#didCheck, watcher,
      vscode.workspace.onDidChangeTextDocument(({ document }) => onDocument(DELAY)(document)),
      vscode.workspace.onDidOpenTextDocument(onDocument(0)),
      vscode.workspace.onDidCloseTextDocument(onDocument(0)),
      watcher.onDidChange(() => this.#changed(DELAY)),
      watcher.onDidCreate(onList),
      watcher.onDidDelete(onList),
      vscode.workspace.onDidChangeWorkspaceFolders(onList),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('mmv3')) this.#changed(0)
      }),
    ]
    this.#changed(0)
  }

  dispose(): void {
    clearTimeout(this.#timer)
    for (const disposable of this.#disposables) disposable.dispose()
  }

  /** path 目前內容的結果，不一定要是打開的檔案。改變後還沒檢查時，會先檢查完再回傳。 */
  check(path: string): Check | undefined {
    if (!this.#isUsed) {
      this.#isUsed = true
      this.#changed(0)        // 還不知道 workspace 裡有哪些檔案，找到之後會再檢查一次
    }
    if (this.#isStale) this.#checkNow()
    return this.#checks.get(path) ?? this.#checkFiles([path]).get(path)
  }

  /** 設定 mmv3.entry 指定的檔案不存在時，回傳它的路徑。這時已經改成自動尋找。 */
  missingEntry(path: string): string | undefined {
    const entry = configuredEntry(path)
    return entry !== undefined && this.#entries.has(entry) && !this.#entries.get(entry) ? entry : undefined
  }

  #changed(delay: number): void {
    this.#isStale = true
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => void this.#update(), delay)
  }

  async #update(): Promise<void> {
    this.#isUsed ||= openDocuments().size !== 0
    if (!this.#isUsed) return
    const finding = this.#finding ??= findSources()
    const paths = await finding
    if (finding !== this.#finding) return         // 又有檔案改變，等下一次
    if (paths !== this.#paths) {
      this.#paths = paths
      this.#isStale = true
    }
    if (this.#isStale) this.#checkNow()           // 預覽可能已經先檢查過了
  }

  #checkNow(): void {
    this.#isStale = false
    this.#entries = new Map()
    const documents = openDocuments()
    this.#books.update(new Set([...this.#paths, ...documents.keys()]), reader(documents))
    this.#checks = this.#checkFiles(documents.keys())
    this.#didCheck.fire(this.#checks)
  }

  #checkFiles(paths: Iterable<string>): Map<string, Check> {
    return checkOpen(paths, this.#books, reader(openDocuments()), configuredEntry, this.#entries)
  }
}

/** mmv3 原始碼，不包含設定檔。 */
export function isFile(uri: vscode.Uri): boolean {
  return uri.scheme === 'file' && isSource(uri.path)
}

/** 改變時要重新檢查的檔案。 */
function isInput(uri: vscode.Uri): boolean {
  return isFile(uri) || (uri.scheme === 'file' && isBookSettings(uri.path))
}

/** 核心的路徑以 "/" 分隔，和 uri.path 相同。 */
export function toUri(path: string): vscode.Uri {
  return vscode.Uri.from({ scheme: 'file', path })
}

/** 把 source 裡的位置換成 VS Code 的。 */
export function rangeLocator(source: string): (range: Range) => vscode.Range {
  const locate = lineLocator(source)
  return ({ from, to }) => {
    const [start, end] = [locate(from), locate(to)]
    return new vscode.Range(start.line, start.character, end.line, end.character)
  }
}

async function findSources(): Promise<readonly string[]> {
  const uris = await vscode.workspace.findFiles(INPUTS, '**/node_modules/**')
  return uris.filter(isInput).map(({ path }) => path)
}

function openDocuments(): Map<string, vscode.TextDocument> {
  return new Map(vscode.workspace.textDocuments.filter(({ uri }) => isInput(uri)).map((document) => [document.uri.path, document]))
}

/** 還沒存檔的內容優先，其次是硬碟。 */
function reader(documents: ReadonlyMap<string, vscode.TextDocument>): (path: string) => string | undefined {
  return (path) => {
    const document = documents.get(path)
    if (document) return document.getText()
    try {
      // TextDecoder 會去掉 BOM，和打開檔案時相同
      return new TextDecoder().decode(readFileSync(toUri(path).fsPath))
    } catch {
      return undefined
    }
  }
}

/** 設定 mmv3.entry 指定的起點，相對於 path 所在的 workspace folder。 */
function configuredEntry(path: string): string | undefined {
  const uri = toUri(path)
  const entry = vscode.workspace.getConfiguration('mmv3', uri).get<string>('entry')
  const folder = vscode.workspace.getWorkspaceFolder(uri)
  return entry && folder ? normalizePath(`${folder.uri.path}/${entry}`) : undefined
}
