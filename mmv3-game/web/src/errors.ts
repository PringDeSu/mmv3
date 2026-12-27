import type { Diagnostic } from 'mmv3'
import { lineLocator } from 'mmv3-view'
import { en, type Text } from './i18n.ts'

const SHOWN = 20              // 最多列出幾個錯誤，很多錯誤通常來自同一個原因

/** 使用者可以自己修正的問題，用 describe 取得目前語言的說明。errors 只有英文，因為來自核心。 */
export class UserError extends Error {
  readonly describe: (text: Text) => string
  readonly errors: string[]
  readonly hidden: number

  constructor(describe: (text: Text) => string, diagnostics: readonly Diagnostic[] = [], files: ReadonlyMap<string, string> = new Map()) {
    super(describe(en))
    this.describe = describe
    this.errors = diagnostics.slice(0, SHOWN).map(({ file, message, range }) => (
      `${file}:${lineLocator(files.get(file) ?? '')(range.from).line + 1}: ${message}`
    ))
    this.hidden = diagnostics.length - this.errors.length
  }
}
