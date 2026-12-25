import { strToU8, unzipSync, zipSync } from 'fflate'
import { isSource } from 'mmv3-view'
import { FileError, toFilePath, type Files } from './files.ts'

export function toZip(files: Files): Uint8Array<ArrayBuffer> {
  return zipSync(Object.fromEntries([...files].map(([path, content]) => [path, strToU8(content)])))
}

/** 只讀取 .mmv3 和 .mmv3.md 檔案。有任何一個檔案不能用時會 throw FileError，不會只匯入一半。 */
export function fromZip(data: Uint8Array): Files {
  let entries: Record<string, Uint8Array>
  try {
    // macOS 會在 __MACOSX/ 放同名但不是文字的檔案
    entries = unzipSync(data, { filter: ({ name }) => isSource(name) && !name.startsWith('__MACOSX/') })
  } catch {
    throw new FileError((text) => text.unreadableZip)
  }
  const files = new Map(Object.entries(entries).map(([name, bytes]) => [toFilePath(name), decode(name, bytes)]))
  if (files.size === 0) throw new FileError((text) => text.emptyZip)
  return files
}

function decode(name: string, bytes: Uint8Array): string {
  try {
    // CodeMirror 的換行一律是 \n。這裡不統一的話，錯誤的位置會對不上
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n')
  } catch {
    throw new FileError((text) => text.notText(name))
  }
}
