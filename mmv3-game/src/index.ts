// 給 CLI 和介面使用的 API。這個檔案用到的模組不能依賴 Node 或 DOM，由 tsconfig.browser.json 檢查。

export { loadMap, type GameMap, type LoadResult, type MapTheorem } from './map.ts'
export {
  add, exportBook, loadSession, newSession, progress, remove, replace, saveSession, submit,
  type ChapterProgress, type Progress, type Refusal, type ReplaceResult, type SavedSession, type Session, type SubmitResult, type TheoremProgress,
} from './session.ts'
export type { Entry } from './submit.ts'
export { updateMap, type UpdateResult } from './update.ts'
