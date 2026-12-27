import type { Desktop } from '../../desktop/api.ts'

/** 只有下載版有，由它的 preload.cjs 提供。 */
export const desktop = (globalThis as { desktop?: Desktop }).desktop
