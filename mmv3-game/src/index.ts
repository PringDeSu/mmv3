// 給 CLI 和介面使用的 API。這個檔案用到的模組不能依賴 Node 或 DOM，由 tsconfig.browser.json 檢查。

export { loadMap, type GameMap, type LoadResult, type MapTheorem } from './map.ts'
