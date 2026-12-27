import type { Desktop } from '../../desktop/api.ts'
import { UserError } from './errors.ts'
import { countGoals } from './game.ts'
import { openFiles } from './import.ts'
import type { Storage } from './storage.ts'

/** 下載版的存檔是真的資料夾，所以 id 就是名稱。 */
export function diskStorage(desktop: Desktop): Storage {
  /** 在別的地方玩過，例如 CLI。重新計算完成度並記住。 */
  const recount = async (id: string) => {
    const found = await desktop.read(id)
    if (!found) return undefined
    const counts = (() => {
      try {
        return countGoals(openFiles(new Map(found.files)).save.session)
      } catch (error) {
        // 仍然要列出來，打開之後會顯示哪裡有問題
        if (error instanceof UserError) return { proved: 0, total: 0 }
        throw error
      }
    })()
    await desktop.write(id, [], counts)
    return counts
  }

  return {
    async list() {
      const all = await Promise.all((await desktop.list()).map(async ({ id, playedAt, open, proved, total }) => {
        const counts = proved !== undefined && total !== undefined ? { proved, total } : await recount(id)
        return counts ? [{ id, name: id, playedAt, open, ...counts }] : []
      }))
      return all.flat().sort((a, b) => b.playedAt - a.playedAt)
    },
    async read(id) {
      const found = await desktop.read(id)
      return found && { info: { id, name: id, playedAt: 0, proved: 0, total: 0, ...found.info }, files: new Map(found.files) }
    },
    create: ({ name, ...info }, files) => desktop.create(name, [...files], info),
    write: (id, changes, info) => desktop.write(id, [...changes], info),
    rename: (id, name) => desktop.rename(id, name),
    remove: (id) => desktop.remove(id),
  }
}
