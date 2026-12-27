// 給 CLI 和介面使用的 API。這個檔案用到的模組不能依賴 Node 或 DOM，由 tsconfig.browser.json 檢查。

export { loadMap, type GameMap, type LoadResult, type MapTheorem } from './map.ts'
export {
  environment, exportBook, loadSession, newSession, progress, remove, saveSession, submit,
  type ChapterProgress, type Progress, type Refusal, type SavedSession, type Session, type SubmitResult, type TheoremProgress,
} from './session.ts'
export { findDeclaration, pullPage, readPage } from './page.ts'
export {
  BACKUP, findPulled, GAME, MAP, mapFiles, OWN, putInside, readSave, recordFiles, takeFrom, WORK, type ReadSaveResult, type Save,
} from './save.ts'
export { ELSEWHERE, preview, type Preview, type PreviewOptions, type State } from './preview.ts'
export { writeStatement } from './source.ts'
export { ACCEPTED, PENDING, type Entry, type Locked, type Verdict } from './submit.ts'
export { updateMap, type UpdateResult } from './update.ts'
