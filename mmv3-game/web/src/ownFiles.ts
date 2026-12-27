import { normalizePath } from 'mmv3'
import { compareNames, splitExtension } from 'mmv3-ui/path.ts'
import { OWN, WORK } from '../../src/index.ts'
import { UserError } from './errors.ts'

// 玩家自己的檔案。遊戲裡的路徑是 / 加上在存檔裡的位置，例如 /my/tmp.mmv3。地圖的路徑不會以 / 開頭，
// 所以地圖有 my 資料夾也不會同名。work/ 裡不屬於地圖的也算，例如 CLI 建立的 /work/tmp.mmv3

const FOLDER = `/${OWN}/`

export function isOwn(path: string): boolean {
  return path.startsWith(FOLDER) || path.startsWith(`/${WORK}/`)
}

/** 給玩家看的名稱。 */
export function ownName(path: string): string {
  return path.slice(path.startsWith(FOLDER) ? FOLDER.length : 1)
}

export function listOwn(paths: Iterable<string>): string[] {
  return [...paths].filter(isOwn).sort((a, b) => compareNames(ownName(a), ownName(b)))
}

/** 玩家輸入的名稱變成路徑，沒有寫副檔名時補上 extension。不能使用時 throw UserError。 */
export function toOwnPath(input: string, extension = '.mmv3'): string {
  const name = input.trim()
  if (name === '' || name.endsWith('/')) throw new UserError((text) => text.noFileName)
  const path = normalizePath(name)
  // 匯出或存成資料夾之後，每個系統都要能使用。隱藏的檔案不會讀取
  const isUsable = (name: string) => name !== '' && !/^\.|[\\:*?"<>|\p{Cc}]|[. ]$/u.test(name)
  if (!path.split('/').every(isUsable)) throw new UserError((text) => text.invalidPath(input))
  return FOLDER + (splitExtension(path)[1] === '' ? path + extension : path)
}

/** 加上 path 時會不會衝突，會的話 throw UserError。others 是其他的檔案。 */
export function checkUnused(path: string, others: Iterable<string>): void {
  // macOS 和 Windows 不分大小寫
  const contains = (folder: string, file: string) => file.toLowerCase().startsWith(`${folder.toLowerCase()}/`)
  for (const other of others) {
    if (other.toLowerCase() === path.toLowerCase()) throw new UserError((text) => text.alreadyExists(ownName(other)))
    // 同一個名稱不能又是檔案又是資料夾，否則匯出的 ZIP 無法解開
    const [file, inside] = other.length < path.length ? [other, path] : [path, other]
    if (contains(file, inside)) throw new UserError((text) => text.fileAndFolder(ownName(file)))
  }
}
