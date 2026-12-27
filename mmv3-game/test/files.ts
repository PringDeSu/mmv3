import { existsSync, readFileSync } from 'node:fs'
import type { ReadFile } from 'mmv3'

/** 讀取核心的 test/fixtures/valid/ 裡的檔案。 */
export function readFixture(folder: string): ReadFile {
  const root = new URL(`../../mmv3/test/fixtures/valid/${folder}/`, import.meta.url)
  return (path) => {
    const file = new URL(path, root)
    return existsSync(file) ? readFileSync(file, 'utf8') : undefined
  }
}
