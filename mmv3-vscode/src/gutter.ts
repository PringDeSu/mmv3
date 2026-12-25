import * as vscode from 'vscode'
import { outcomes, type Check } from './checker.ts'

/** 行號前面的 ✓ 和 ✗，每個宣告一個。 */
export class Gutter implements vscode.Disposable {
  readonly #ok: vscode.TextEditorDecorationType
  readonly #error: vscode.TextEditorDecorationType

  constructor(extensionUri: vscode.Uri) {
    const create = (name: string) => vscode.window.createTextEditorDecorationType({
      gutterIconPath: vscode.Uri.joinPath(extensionUri, 'media', name),
      gutterIconSize: 'contain',
      rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,       // 在宣告前面換行時，跟著宣告移動
    })
    this.#ok = create('ok.svg')
    this.#error = create('error.svg')
  }

  dispose(): void {
    this.#ok.dispose()
    this.#error.dispose()
  }

  /** 更新看得到的編輯器。關閉再打開的編輯器會失去圖示，所以也要更新。 */
  update(checks: ReadonlyMap<string, Check>): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const { uri } = editor.document
      const check = uri.scheme === 'file' ? checks.get(uri.path) : undefined
      // 檢查之後又修改過：圖示會跟著文字移動，等下一次檢查再更新
      if (check && check.sources.get(uri.path) !== editor.document.getText()) continue
      const found = check ? outcomes(check, uri.path) : []
      const ranges = (wanted: boolean) => found.filter(({ ok }) => ok === wanted)
        .map(({ line, character }) => new vscode.Range(line, character, line, character + 1))
      editor.setDecorations(this.#ok, ranges(true))
      editor.setDecorations(this.#error, ranges(false))
    }
  }
}
