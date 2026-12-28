// 下載版的網頁可以使用的功能，由 preload.cjs 放在 window.desktop。
// 參數和結果要能傳到另一個 process，所以用陣列代替 Map

/** 存檔裡的一個檔案。content 是 undefined 代表刪除。 */
export type FileChange = [path: string, content: string | undefined]

/** 封面需要的資料，不用讀取存檔的內容。 */
export interface FolderInfo {
  playedAt: number
  proved: number
  total: number
  open?: string
}

/** 有別的程式改變了存檔。 */
export interface OutsideChange {
  /** 玩家的檔案，也就是 work/ 和 my/ 裡的。 */
  drafts: FileChange[]
  /** 其他的檔案也改變了，要重新載入。 */
  isRecordChanged: boolean
}

/** id 是存檔資料夾的名稱。 */
export interface Desktop {
  /** proved 是 undefined 代表在別的地方玩過，要重新計算。 */
  list(): Promise<(Omit<FolderInfo, 'proved' | 'total'> & { id: string; proved?: number; total?: number })[]>
  read(id: string): Promise<{ info: Partial<FolderInfo>; files: [path: string, content: string][] } | undefined>
  /** 名稱不能當作資料夾，或已經有了的時候會改變。回傳 id。 */
  create(name: string, files: [path: string, content: string][], info: FolderInfo): Promise<string>
  /** 只改變寫出來的部分。 */
  write(id: string, changes: FileChange[], info: Partial<FolderInfo>): Promise<void>
  rename(id: string, name: string): Promise<void>
  /** 移到資源回收筒。 */
  remove(id: string): Promise<void>
  /** 用 VS Code 打開存檔裡的檔案，沒有安裝時用系統預設的程式。position 是行和欄，從 1 開始。沒有 path 時是打開資料夾。 */
  show(id: string, path?: string, position?: [line: number, column: number]): Promise<void>
  /** 監看打開中的存檔，同時只能有一份。回傳停止的函式。 */
  watch(id: string, listener: (change: OutsideChange) => void): () => void
}
