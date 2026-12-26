import { html, type Html } from './html.ts'

// 卡片裡的文字。核心的錯誤訊息只有英文，不在這裡

export type Language = 'en' | 'zh'

const zh = {
  passed: '通過',
  failed: '沒有通過',
  errorAt: (line: number, message: string) => `第 ${line} 行：${message}`,
  errors: (count: number) => `${count} 個錯誤`,
  emptyBlock: '空的區塊',
  uncheckedBlock: '這個區塊沒有檢查',
  unchecked: '（沒有檢查）',
  invalidPath: '路徑要以 ./ 或 ../ 開頭',
  unreadable: '讀不到檔案',
  noName: '（還沒有名稱）',
  distinct: '必須相異：',
  distinctSeparator: '；',
  conclusion: '結論',
  incomplete: '還沒寫完或有錯',
  derived: (macro: Html, sources: Html[]) => html`由 ${macro} ${sources.length !== 0 && html`從 ${join(sources, '、')} `}產生`,
  // 以下說明某一行證明還缺什麼，後面常常接著公式或名稱
  expected: '結論應該是',
  actual: (arg: string) => `但 ${arg} 是`,
  unknownArg: (arg: string) => `沒有 ${arg}`,
  unprovedArg: (arg: string) => `${arg} 還沒有結果`,
  extraArgs: (args: string) => `多了 ${args}`,
  unknownCite: '沒有可以引用的',
  similar: '，開頭相同的有 ',
  similarSeparator: '、',
}

export type Messages = typeof zh

const en: Messages = {
  passed: 'Passed',
  failed: 'Failed',
  errorAt: (line, message) => `Line ${line}: ${message}`,
  errors: (count) => `${count} ${count === 1 ? 'error' : 'errors'}`,
  emptyBlock: 'Empty block',
  uncheckedBlock: 'This block was not checked',
  unchecked: '(not checked)',
  invalidPath: 'The path must start with ./ or ../',
  unreadable: 'Cannot read this file',
  noName: '(no name yet)',
  distinct: 'Distinct: ',
  distinctSeparator: '; ',
  conclusion: 'Conclusion',
  incomplete: 'Incomplete or wrong',
  derived: (macro, sources) => html`made by ${macro}${sources.length !== 0 && html` from ${join(sources, ', ')}`}`,
  expected: 'The conclusion should be',
  actual: (arg) => `but ${arg} is`,
  unknownArg: (arg) => `There is no ${arg}`,
  unprovedArg: (arg) => `${arg} has no result yet`,
  extraArgs: (args) => `Too many: ${args}`,
  unknownCite: 'No statement to cite named',
  similar: '. Names with the same start: ',
  similarSeparator: ', ',
}

export const messages: Record<Language, Messages> = { en, zh }

function join(items: Html[], separator: string): Html {
  return html`${items.map((item, i) => html`${i !== 0 && separator}${item}`)}`
}
