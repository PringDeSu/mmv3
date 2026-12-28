import assert from 'node:assert/strict'
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as vscode from 'vscode'

const root = vscode.workspace.workspaceFolders![0]!.uri
const uri = (path: string) => vscode.Uri.joinPath(root, path)

/** 和使用者從檔案列表打開相同。用 openTextDocument 打開的檔案，關閉分頁後還會保留幾分鐘。 */
async function open(path: string): Promise<vscode.TextEditor> {
  await vscode.commands.executeCommand('vscode.open', uri(path), { preview: false })
  const editor = vscode.window.activeTextEditor
  assert.equal(editor?.document.uri.path, uri(path).path)
  return editor!
}

/** 目前所有的 mmv3 錯誤：檔案:行:欄 代號，行和欄從 1 開始。檔案之間的順序不固定，所以要排序。 */
function problems(): string[] {
  return vscode.languages.getDiagnostics().flatMap(([file, list]) => list
    .filter(({ source }) => source === 'mmv3')
    .map(({ range: { start }, code }) => `${vscode.workspace.asRelativePath(file)}:${start.line + 1}:${start.character + 1} ${code}`)).sort()
}

async function waitFor(errors: string[]): Promise<void> {
  const expected = errors.toSorted()
  const end = Date.now() + 5000
  while (Date.now() < end) {
    if (JSON.stringify(problems()) === JSON.stringify(expected)) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.deepEqual(problems(), expected)
}

async function replace(editor: vscode.TextEditor, from: string, to: string): Promise<void> {
  const { document } = editor
  const start = document.getText().indexOf(from)
  assert.notEqual(start, -1)
  await editor.edit((edit) => edit.replace(new vscode.Range(document.positionAt(start), document.positionAt(start + from.length)), to))
}

const tests: Record<string, () => Promise<void>> = {
  async '改壞 base 但不存檔，用到它的檔案也會出現錯誤，改回來就消失'() {
    await open('ch1/id.mmv3.md')
    const base = await open('base.mmv3.md')
    assert.equal(base.document.languageId, 'markdown')
    await replace(base, 'axiom ax-2()', 'axiom ax-two()')
    // 第一個在說明文字裡。a2i 沒有通過，所以 ch2 的 syl 也有錯。後兩個檔案沒有打開
    await waitFor(['ch1/id.mmv3.md:3:16 UNKNOWN_STATEMENT', 'ch1/id.mmv3.md:7:6 UNKNOWN_STATEMENT', 'ch1/inference.mmv3.md:16:6 UNKNOWN_STATEMENT', 'ch2/syl.mmv3:4:6 UNKNOWN_STATEMENT'])
    assert.equal(base.document.isDirty, true)
    await vscode.commands.executeCommand('undo')
    await waitFor([])
  },

  async '其他程式修改硬碟上的檔案'() {
    await open('ch1/id.mmv3.md')
    const path = uri('ch2/syl.mmv3').fsPath
    const source = readFileSync(path, 'utf8')
    writeFileSync(path, source.replace('a2i @0', 'a2i @9'))
    await waitFor(['ch2/syl.mmv3:4:10 ARG_UNKNOWN'])
    writeFileSync(path, source)
    await waitFor([])
  },

  async '新增章節檔之後，改從它開始檢查'() {
    const loose = uri('loose.mmv3')
    writeFileSync(loose.fsPath, 'theorem loose() {} = imp ph ph: by { qed: id[..]; }')
    await open('loose.mmv3')
    await waitFor(['loose.mmv3:1:22 UNKNOWN_SYMBOL', 'loose.mmv3:1:43 UNKNOWN_STATEMENT'])
    writeFileSync(uri('all.mmv3').fsPath, 'include "./book.mmv3.md", "./loose.mmv3";')
    await waitFor([])
    await vscode.workspace.fs.delete(uri('all.mmv3'))
    await waitFor(['loose.mmv3:1:22 UNKNOWN_SYMBOL', 'loose.mmv3:1:43 UNKNOWN_STATEMENT'])
    await vscode.commands.executeCommand('workbench.action.closeAllEditors')
    await waitFor([])         // 關閉後就不再檢查它
    await vscode.workspace.fs.delete(loose)
  },

  async '設定指定的起點'() {
    writeFileSync(uri('other.mmv3').fsPath, 'include "./base.mmv3.md", "./ch1/id.mmv3.md", "./nope.mmv3";')
    await open('ch1/id.mmv3.md')
    await waitFor([])         // 自動選 book.mmv3.md，它排在前面
    const config = vscode.workspace.getConfiguration('mmv3')
    await config.update('entry', 'other.mmv3', vscode.ConfigurationTarget.Workspace)
    await waitFor(['other.mmv3:1:48 FILE_NOT_FOUND'])
    await config.update('entry', undefined, vscode.ConfigurationTarget.Workspace)
    await waitFor([])
    await vscode.workspace.fs.delete(uri('other.mmv3'))
  },

  async '設定檔還沒存檔的修改也有效，它的錯誤標在它自己'() {
    await open('macro/ch1/inference.mmv3.md')
    await waitFor([])
    const settings = await open('macro/book.settings.json')
    const disabled = ['macro/ch1/inference.mmv3.md:15:14 MACRO_DISABLED', 'macro/ch2/syl.mmv3:4:6 UNKNOWN_STATEMENT', 'macro/ch2/syl.mmv3:9:14 MACRO_DISABLED']
    await replace(settings, '"ax-mp"', '1')
    await waitFor(['macro/book.settings.json:1:1 MACRO_SETTINGS', ...disabled.toSpliced(2, 1, 'macro/ch2/syl.mmv3:9:1 UNKNOWN_STATEMENT')])
    await vscode.commands.executeCommand('undo')
    await waitFor([])

    // 不知道書從哪裡開始
    await replace(settings, '{', '')
    await waitFor(['macro/book.settings.json:1:1 SETTINGS_INVALID', ...disabled])
    await vscode.commands.executeCommand('undo')
    await waitFor([])
    assert.equal(settings.document.isDirty, false)
  },

  async '只打開設定檔時也檢查，刪除後重新尋找'() {
    const settings = uri('macro/book.settings.json')
    const source = readFileSync(settings.fsPath, 'utf8')
    await open('macro/book.settings.json')
    writeFileSync(settings.fsPath, source.replace('"./book', '"./nope'))
    await waitFor(['macro/book.settings.json:1:1 FILE_NOT_FOUND'])
    writeFileSync(settings.fsPath, source)
    await waitFor([])
    await vscode.commands.executeCommand('workbench.action.closeAllEditors')

    await open('macro/ch2/syl.mmv3')
    await waitFor([])
    await vscode.workspace.fs.delete(settings)
    await waitFor(['macro/ch1/inference.mmv3.md:15:14 MACRO_DISABLED', 'macro/ch2/syl.mmv3:4:6 UNKNOWN_STATEMENT', 'macro/ch2/syl.mmv3:9:14 MACRO_DISABLED'])
    writeFileSync(settings.fsPath, source)
    await waitFor([])
  },

  async 'Markdown 裡的區塊有上色，包括清單裡的，其他部分不受影響'() {
    // VS Code 自己測試上色時用的指令
    const tokens = async (path: string) => (await vscode.commands.executeCommand<{ c: string; t: string }[]>('_workbench.captureSyntaxTokens', uri(path)))
      .filter(({ t }) => t.includes('meta.embedded.block.mmv3'))
      .map(({ c, t }) => `${c}: ${t.split(' ').at(-1)}`)
    const id = await tokens('ch1/id.mmv3.md')
    assert.deepEqual(id.filter((token) => /^(theorem|id|ax-2|qed): /.test(token)).slice(0, 3), ['theorem: storage.type.mmv3', 'id: entity.name.function.mmv3', 'ax-2: entity.name.function.mmv3'])
    assert.ok((await tokens('base.mmv3.md')).includes('ax-mp: entity.name.function.mmv3'))
    assert.deepEqual(await tokens('preface.mmv3.md'), [])
  },

  async '預覽把區塊變成卡片，內容是還沒存檔的最新版本'() {
    const render = (document: vscode.TextDocument) => vscode.commands.executeCommand<string>('markdown.api.render', document)
    const { document } = await open('ch1/id.mmv3.md')
    await waitFor([])
    assert.match(await render(document), /<div class="mmv3-card">.*✓.*id="mmv3-id:qed"/s)

    // 不等待檢查，馬上排版
    const base = await open('base.mmv3.md')
    await replace(base, 'axiom ax-2()', 'axiom ax-two()')
    assert.match(await render(document), /沒有可以引用的 <code>ax-2<\/code>/)
    assert.match(await render(base.document), /ax-two/)
    await vscode.commands.executeCommand('undo')
    assert.doesNotMatch(await render(document), /mmv3-error/)

    const book = await render((await open('book.mmv3.md')).document)
    assert.equal(book.match(/<a href="[^"]*" data-href="[^"]*">/g)?.length, 5)
    assert.match(book, /language-text/)
    // 說明文字裡的引用，連到其他檔案的定理
    assert.match(book, /<a href="ch2\/syl\.mmv3#L2"/)

    // 由 macro 產生的定理，和手寫的一樣有證明
    const derived = await render((await open('macro/ch1/inference.mmv3.md')).document)
    assert.match(derived, /id="mmv3-a2i".*✓.*id="mmv3-a2i:0".*id="mmv3-a2i:qed"/s)
  },

  async '跳到定義：證明、說明文字、include 的檔案'() {
    const jump = async (path: string, before: string) => {
      const { document } = await open(path)
      const position = document.positionAt(document.getText().indexOf(before) + before.length)
      const links = await vscode.commands.executeCommand<vscode.LocationLink[]>('vscode.executeDefinitionProvider', document.uri, position)
      return links.map(({ targetUri, targetSelectionRange }) => {
        const target = vscode.workspace.textDocuments.find(({ uri }) => uri.path === targetUri!.path)
        return `${vscode.workspace.asRelativePath(targetUri!)}:${targetSelectionRange!.start.line + 1} ${target?.getText(targetSelectionRange) ?? ''}`
      })
    }
    await open('base.mmv3.md')
    assert.deepEqual(await jump('ch1/id.mmv3.md', '0: '), ['base.mmv3.md:32 ax-2'])
    assert.deepEqual(await jump('ch1/id.mmv3.md', '`$'), ['base.mmv3.md:16 imp'])
    assert.deepEqual(await jump('ch1/id.mmv3.md', '@1 @'), ['ch1/id.mmv3.md:7 0'])
    assert.deepEqual(await jump('ch2/syl.mmv3', '0: '), ['ch1/inference.mmv3.md:6 '])       // 沒有打開的檔案
    assert.deepEqual(await jump('book.mmv3.md', '"./ch2'), ['ch2/syl.mmv3:1 '])
    assert.deepEqual(await jump('ch1/id.mmv3.md', '只'), [])
    await open('macro/base.mmv3.md')
    assert.deepEqual(await jump('macro/ch1/inference.mmv3.md', '= inference '), ['macro/base.mmv3.md:32 ax-2'])
    assert.deepEqual(await jump('macro/ch2/syl.mmv3', '1: '), ['macro/ch1/inference.mmv3.md:15 a2i'])
  },

  async '展開游標所在或選取的 derive'() {
    const expand = () => vscode.commands.executeCommand('mmv3.expand')
    const editor = await open('macro/ch1/inference.mmv3.md')
    const { document } = editor
    const source = document.getText()
    await waitFor([])
    editor.selection = new vscode.Selection(0, 0, 0, 0)
    await expand()
    assert.equal(document.getText(), source)

    const { line } = document.positionAt(source.indexOf('derive a2i'))
    editor.selection = new vscode.Selection(line, 3, line, 3)
    await expand()
    assert.equal(document.getText(), source.replace('derive a2i = inference ax-2;', [
      'theorem a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch): by {', '  0: ax-2[..];', '  qed: ax-mp !0 @0;', '}',
    ].join('\n')))
    await waitFor([])
    await vscode.commands.executeCommand('undo')
    assert.equal(document.getText(), source)

    // 只選到上一行的換行，不算選到下一行的 derive
    editor.selection = new vscode.Selection(line - 1, 0, line, 0)
    await expand()
    assert.equal(document.getText(), source)

    // 沒有通過的維持原樣
    await replace(editor, 'inference ax-2', 'inference ax-mp')
    const wrong = document.getText()
    editor.selection = new vscode.Selection(0, 0, document.lineCount, 0)
    await expand()
    assert.equal(document.getText(), wrong)
    await vscode.commands.executeCommand('workbench.action.files.revert')
    await waitFor([])
  },

  async '展開整本書，之後不用 macro 也能通過'() {
    const settings = await open('macro/book.settings.json')
    await waitFor([])
    await vscode.commands.executeCommand('mmv3.expandBook')
    const changed = vscode.workspace.textDocuments.filter(({ isDirty }) => isDirty)
    assert.deepEqual(changed.map(({ uri }) => vscode.workspace.asRelativePath(uri)).sort(), ['macro/ch1/inference.mmv3.md', 'macro/ch2/syl.mmv3'])
    for (const document of changed) assert.doesNotMatch(document.getText(), /^derive /m)

    await settings.edit((edit) => edit.replace(new vscode.Range(0, 0, settings.document.lineCount, 0), '{ "entry": "./book.mmv3.md" }'))
    await open('macro/ch2/syl.mmv3')
    await waitFor([])
    for (const path of ['macro/ch1/inference.mmv3.md', 'macro/ch2/syl.mmv3', 'macro/book.settings.json']) {
      await open(path)
      await vscode.commands.executeCommand('workbench.action.files.revert')
    }
    await waitFor([])
  },

  async '新增區塊的 snippet'() {
    const editor = await open('preface.mmv3.md')
    const end = editor.document.lineAt(editor.document.lineCount - 1).range.end
    await editor.edit((edit) => edit.insert(end, '\nmmv3'))
    const position = editor.document.lineAt(editor.document.lineCount - 1).range.end
    const { items } = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', editor.document.uri, position)
    assert.ok(items.some(({ label, kind }) => kind === vscode.CompletionItemKind.Snippet && (typeof label === 'string' ? label : label.label) === 'mmv3'))
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor')
  },
}

/**
 * 檔案監看在背景啟動，在慢的機器上（例如 GitHub Actions）啟動後幾秒內的修改會被漏掉。
 * 重複寫入一個檔案，直到收到通知。和 extension 監看相同的檔案，所以用的是同一個監看。
 * 檔案要放在子資料夾：VS Code 另外單獨監看最上層，它比監看整個 workspace 的早啟動，只收到它的通知還不夠。
 */
async function watcherReady(): Promise<void> {
  const probe = uri('ch2/probe.mmv3')
  const watcher = vscode.workspace.createFileSystemWatcher('**/{*.mmv3,*.mmv3.md,book.settings.json}')
  try {
    const seen = new Promise<void>((resolve) => {
      watcher.onDidCreate(() => resolve())
      watcher.onDidChange(() => resolve())
    })
    const end = Date.now() + 30_000
    for (;;) {
      writeFileSync(probe.fsPath, '')
      const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), 200))
      if (await Promise.race([seen.then(() => true), timeout])) break
      if (Date.now() > end) throw new Error('檔案監看沒有啟動')
    }
  } finally {
    watcher.dispose()
    rmSync(probe.fsPath, { force: true })
  }
}

export async function run(): Promise<void> {
  const report = (line: string) => appendFileSync(process.env.MMV3_TEST_RESULT!, `${line}\n`)
  try {
    await watcherReady()
  } catch (error) {
    report(`✖ ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  let failed = 0
  for (const [name, test] of Object.entries(tests)) {
    const start = Date.now()
    try {
      await vscode.commands.executeCommand('workbench.action.closeAllEditors')
      await waitFor([])
      await test()
      report(`✔ ${name} (${Date.now() - start} ms)`)
    } catch (error) {
      failed++
      report(`✖ ${name}\n${error instanceof Error ? error.stack : String(error)}`)
    }
  }
  report(failed === 0 ? 'ok' : `${failed} 個測試失敗`)
}
