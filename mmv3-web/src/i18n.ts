import type { Language } from 'mmv3-view'
import { createContext, use, useLayoutEffect, useSyncExternalStore } from 'react'

// 介面的文字。卡片裡的文字在 mmv3-view 的 messages.ts，核心的錯誤訊息只有英文

const files = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`

export const en = {
  language: 'en' as Language,

  // 標題列
  back: '← Back',
  backTo: (path: string) => `Back to ${path}`,
  notLocked: 'Ctrl+W is not locked. Click here to enter full screen',
  notLockedHelp: 'Outside full screen, Ctrl+W closes the tab',
  importZip: 'Import ZIP',
  exportZip: 'Export ZIP',
  notSaved: 'The latest changes could not be saved in the browser (out of space, or storage is not allowed). They will be lost when you close the tab. Export a ZIP first.',

  // 檔案
  files: 'Files',
  newFile: 'New file',
  newFileHelp: 'Enter a path such as ch1/a1i. Without an extension, it becomes a .mmv3.md file.',
  newFileHere: 'New file here',
  create: 'Create',
  rename: 'Rename or move',
  renameHelp: 'Includes and imports in other files are not updated. The entry in book.settings.json is.',
  apply: 'OK',
  remove: 'Delete',
  removeFile: (path: string) => `Delete "${path}"?`,
  removeFolder: (path: string, count: number) => `Delete the folder "${path}" and the ${files(count)} in it?`,
  removeHelp: 'This cannot be undone.',
  setEntry: 'Set as the entry file',
  unsetEntry: 'Unset the entry file',
  openSettings: 'This is the entry file. Open the settings file',
  entryNotSet: 'The entry file was not changed',
  errorCount: 'Number of errors',
  replaceFiles: (count: number) => `Replace ${files(count)}?`,
  replaceHelp: 'The contents of these files will be replaced by the ones in the ZIP:',
  replace: 'Replace',
  notImported: 'No files were imported',
  missingFile: (path: string) => `There is no file named "${path}"`,

  // 路徑和 ZIP 的問題
  invalidPath: (path: string) => `This path cannot be used: "${path}"`,
  quoteInPath: 'A path cannot contain "',
  noFileName: 'Enter a file name',
  alreadyExists: (path: string) => `"${path}" already exists`,
  fileAndFolder: (path: string) => `"${path}" cannot be both a file and a folder`,
  unreadableZip: 'This ZIP file cannot be read',
  emptyZip: 'The ZIP has no .mmv3, .mmv3.md or book.settings.json files',
  brokenSettings: 'book.settings.json is not a valid JSON object. Fix it first.',
  settingsName: 'The settings file must be named book.settings.json. It can only be moved to another folder.',
  notText: (path: string) => `"${path}" is not a UTF-8 text file`,

  // 編輯器和預覽
  noFileOpen: 'Select or create a file on the left',
  newBlock: '+ mmv3 block',
  preview: 'Preview',
  checking: 'Checking…',
  noErrors: 'No errors',
  errors: (total: number, here: number) => `${total} ${total === 1 ? 'error' : 'errors'}, ${here} in this file`,
  checkedFrom: (path: string) => `Checked from ${path}`,
  unusedEntry: (path: string) => ` (the entry file ${path} does not use this file)`,
  passed: 'Passed',
  failed: 'Failed',

  // 列表
  declarations: 'Visible declarations',
  search: 'Search names by prefix',
  found: (count: number) => `${count} found`,
  collapse: 'Collapse the list',
  expand: 'Expand the list',
  nothingVisible: 'No declarations are visible from this file',
  noMatch: (prefix: string) => `No names start with "${prefix}"`,
  showMore: (count: number) => `Show more (${count} left)`,
  incomplete: 'Incomplete or wrong. The reason is marked in the code',
  distinct: 'Distinct: ',

  // 設定
  settings: 'Settings',
  languageLabel: 'Language',
  theme: 'Theme',
  system: 'System',
  light: 'Light',
  dark: 'Dark',
  vimHelp: 'Edit with the keys of Vim.',
  lock: 'Vim: lock Ctrl+W',
  lockHelp: 'In insert mode, Ctrl+W deletes back to the previous space, as in a terminal, and does not close the tab.',
  lockFullScreen: 'Browsers only allow this in full screen, so turning it on enters full screen. Hold Esc or turn it off to leave.',
  cannotLock: 'This browser cannot lock Ctrl+W',

  cancel: 'Cancel',
  close: 'Close',
}

export type Text = typeof en

export const zh: Text = {
  language: 'zh',

  back: '← 返回',
  backTo: (path) => `回到 ${path}`,
  notLocked: 'Ctrl+W 還沒鎖定，按這裡進入全螢幕',
  notLockedHelp: '不在全螢幕時，Ctrl+W 會關閉分頁',
  importZip: '匯入 ZIP',
  exportZip: '匯出 ZIP',
  notSaved: '最新的修改存不進瀏覽器（空間不足，或瀏覽器不允許儲存），關閉分頁後會消失。請先匯出 ZIP。',

  files: '檔案',
  newFile: '新增檔案',
  newFileHelp: '輸入路徑，例如 ch1/a1i。沒有寫副檔名時是 .mmv3.md。',
  newFileHere: '在這裡新增檔案',
  create: '新增',
  rename: '改名或移動',
  renameHelp: '其他檔案的 include 和 import 不會跟著修改，book.settings.json 裡的 entry 會。',
  apply: '確定',
  remove: '刪除',
  removeFile: (path) => `刪除「${path}」？`,
  removeFolder: (path, count) => `刪除資料夾「${path}」和裡面的 ${count} 個檔案？`,
  removeHelp: '刪除後無法復原。',
  setEntry: '設為起點',
  unsetEntry: '取消起點',
  openSettings: '這是起點，打開設定檔',
  entryNotSet: '沒有修改起點',
  errorCount: '錯誤數量',
  replaceFiles: (count) => `取代 ${count} 個檔案？`,
  replaceHelp: '這些檔案的內容會換成 ZIP 裡的：',
  replace: '取代',
  notImported: '沒有匯入任何檔案',
  missingFile: (path) => `沒有「${path}」這個檔案`,

  invalidPath: (path) => `不能使用這個路徑：「${path}」`,
  quoteInPath: '路徑裡不能有 "',
  noFileName: '請輸入檔名',
  alreadyExists: (path) => `「${path}」已經存在`,
  fileAndFolder: (path) => `「${path}」不能同時是檔案和資料夾`,
  unreadableZip: '無法讀取這個 ZIP 檔',
  emptyZip: 'ZIP 裡沒有 .mmv3、.mmv3.md 或 book.settings.json 檔案',
  brokenSettings: 'book.settings.json 不是合法的 JSON object，請先修正。',
  settingsName: '設定檔的檔名必須是 book.settings.json，只能移動到其他資料夾。',
  notText: (path) => `「${path}」不是 UTF-8 文字檔`,

  noFileOpen: '從左邊選擇或新增檔案',
  newBlock: '+ mmv3 區塊',
  preview: '預覽',
  checking: '檢查中…',
  noErrors: '沒有錯誤',
  errors: (total, here) => `${total} 個錯誤，這個檔案有 ${here} 個`,
  checkedFrom: (path) => `從 ${path} 開始檢查`,
  unusedEntry: (path) => `（起點 ${path} 沒有用到這個檔案）`,
  passed: '通過',
  failed: '沒有通過',

  declarations: '看得到的宣告',
  search: '搜尋名稱的開頭',
  found: (count) => `${count} 個`,
  collapse: '收合列表',
  expand: '展開列表',
  nothingVisible: '這個檔案看不到任何宣告',
  noMatch: (prefix) => `沒有以「${prefix}」開頭的名稱`,
  showMore: (count) => `顯示更多（還有 ${count} 個）`,
  incomplete: '還沒寫完或有錯，原因標在程式碼上',
  distinct: '必須相異：',

  settings: '設定',
  languageLabel: '語言（Language）',
  theme: '主題',
  system: '跟隨系統',
  light: '淺色',
  dark: '深色',
  vimHelp: '用 Vim 的按鍵編輯。',
  lock: 'Vim：鎖定 Ctrl+W',
  lockHelp: '在 insert mode 往回刪到空白為止，和 terminal 一樣，不會關閉分頁。',
  lockFullScreen: '瀏覽器只允許在全螢幕時這樣做，所以開啟後會進入全螢幕。長按 Esc 或取消勾選就會離開。',
  cannotLock: '這個瀏覽器無法鎖定 Ctrl+W',

  cancel: '取消',
  close: '關閉',
}

export const TextContext = createContext(en)

export function useText(): Text {
  return use(TextContext)
}

/** 依設定選擇語言。setting 是 "zh"、"system"，其他值都是英文。 */
export function useLanguage(setting: string): Text {
  const browser = useSyncExternalStore(subscribe, () => navigator.language)
  const text = setting === 'zh' || (setting === 'system' && /^zh\b/i.test(browser)) ? zh : en
  useLayoutEffect(() => {
    document.documentElement.lang = text === zh ? 'zh-Hant' : 'en'
  }, [text])
  return text
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('languagechange', listener)
  return () => window.removeEventListener('languagechange', listener)
}
