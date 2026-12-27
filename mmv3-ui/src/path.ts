// 檔案的路徑和名稱

/** 名稱的順序，例如 ch10 排在 ch2 後面。 */
export const compareNames = new Intl.Collator('en', { numeric: true }).compare

/** 分成名稱和副檔名（.mmv3 或 .mmv3.md）。 */
export function splitExtension(path: string): [name: string, extension: string] {
  const [extension] = /\.mmv3(\.md)?$/.exec(path) ?? ['']
  return [path.slice(0, path.length - extension.length), extension]
}

export function isMarkdown(path: string): boolean {
  return splitExtension(path)[1] === '.mmv3.md'
}
