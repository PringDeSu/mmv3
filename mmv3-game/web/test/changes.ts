import type { Changes, Files } from '../src/import.ts'

/** 和真的存檔相同：undefined 的刪除，其他的取代。 */
export function withChanges(files: Files, changes: Changes): Files {
  return new Map([...new Map([...files, ...changes])].filter((file): file is [string, string] => file[1] !== undefined))
}
