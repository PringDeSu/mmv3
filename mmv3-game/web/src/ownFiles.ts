import { normalizePath } from 'mmv3'
import { compareNames, splitExtension } from 'mmv3-ui/path.ts'
import { OWN } from '../../src/index.ts'
import { UserError } from './errors.ts'

// 玩家自己建的檔案。遊戲裡的路徑以 /my/ 開頭，地圖的路徑不會以 / 開頭，所以地圖有 my 資料夾也不會同名

const FOLDER = `/${OWN}/`

export function isOwn(path: string): boolean {
  return path.startsWith(FOLDER)
}

/** 給玩家看的名稱。 */
export function ownName(path: string): string {
  return path.slice(FOLDER.length)
}

export function listOwn(paths: Iterable<string>): string[] {
  return [...paths].filter(isOwn).sort(compareNames)
}

/** 玩家輸入的名稱變成路徑，沒有寫副檔名時補上 extension。不能使用時 throw UserError。 */
export function toOwnPath(input: string, extension = '.mmv3'): string {
  const name = input.trim()
  if (name === '' || name.endsWith('/')) throw new UserError((text) => text.noFileName)
  const path = normalizePath(name)
  if (/^(\/|\.\.(\/|$))/.test(path) || path === '') throw new UserError((text) => text.invalidPath(input))
  return FOLDER + (splitExtension(path)[1] === '' ? path + extension : path)
}

/** 加上 path 時會不會衝突，會的話 throw UserError。others 是其他的檔案。 */
export function checkUnused(path: string, others: Iterable<string>): void {
  for (const other of others) {
    if (other === path) throw new UserError((text) => text.alreadyExists(ownName(path)))
    // 同一個名稱不能又是檔案又是資料夾，否則匯出的 ZIP 無法解開
    const [file, inside] = other.length < path.length ? [other, path] : [path, other]
    if (inside.startsWith(`${file}/`)) throw new UserError((text) => text.fileAndFolder(ownName(file)))
  }
}
