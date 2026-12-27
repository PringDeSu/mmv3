import type { Language } from 'mmv3-view'
import { createContext, use, useLayoutEffect, useSyncExternalStore } from 'react'

// 這裡的元件用到的文字。使用它們的程式有自己的文字，兩邊都由 LanguageContext 決定語言。
// 卡片裡的文字在 mmv3-view 的 messages.ts，核心的錯誤訊息只有英文

export const en = {
  // 編輯器和預覽
  checking: 'Checking…',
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

  cancel: 'Cancel',
  close: 'Close',
}

export type Text = typeof en

export const zh: Text = {
  checking: '檢查中…',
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

  cancel: '取消',
  close: '關閉',
}

const texts: Record<Language, Text> = { en, zh }

export const LanguageContext = createContext<Language>('en')

export function useText(): Text {
  return texts[use(LanguageContext)]
}

/** 依設定選擇語言。setting 是 "zh"、"system"，其他值都是英文。 */
export function useLanguage(setting: string): Language {
  const browser = useSyncExternalStore(subscribe, () => navigator.language)
  const language = setting === 'zh' || (setting === 'system' && /^zh\b/i.test(browser)) ? 'zh' : 'en'
  useLayoutEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-Hant' : 'en'
  }, [language])
  return language
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('languagechange', listener)
  return () => window.removeEventListener('languagechange', listener)
}
