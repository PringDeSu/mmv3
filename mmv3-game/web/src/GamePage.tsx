import type { Message } from 'mmv3-ui/MessageBox.tsx'
import { useEffect, useState, type ReactNode } from 'react'
import { Problem } from './Cover.tsx'
import { desktop } from './desktop.ts'
import { UserError } from './errors.ts'
import { GameStore, readGame } from './game.ts'
import { useText } from './i18n.ts'
import { holdSave } from './lock.ts'
import Play from './Play.tsx'
import { storage } from './storage.ts'

export interface PageProps {
  tools: ReactNode
  dark: boolean
  vim: boolean
  say: (message: Message) => void
}

/** 載入網址指定的存檔。換存檔時要用 key 重新建立。 */
export default function GamePage({ id, ...props }: PageProps & { id: string }) {
  const text = useText()
  const loaded = useGame(id)
  if (loaded instanceof GameStore) return <Play store={loaded} {...props} />
  return (
    <div className="vh-100 d-flex flex-column">
      <header className="d-flex justify-content-end gap-2 p-3">{props.tools}</header>
      <main className="m-auto p-3 text-center">
        {loaded ? <Problem error={loaded} /> : <p className="text-body-secondary">{text.loading}</p>}
        <a className="btn btn-sm btn-outline-secondary mt-3" href="#">{text.toCover}</a>
      </main>
    </div>
  )
}

/** 載入中是 undefined，不能打開時是原因。另一個分頁正在玩時只能閱讀，輪到這裡時再載入一次最新的。 */
function useGame(id: string): GameStore | UserError | undefined {
  const [loaded, setLoaded] = useState<GameStore | UserError>()
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const left = new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()))
    const load = async (canEdit: boolean) => {
      const result = await open(id, canEdit)
      if (!signal.aborted) setLoaded(result)
      return result
    }
    void holdSave(id, signal, () => void load(false), async () => {
      let current: GameStore | UserError | undefined
      const reload = async () => {
        if (current instanceof GameStore) await current.close()
        if (!signal.aborted) current = await load(true)
      }
      // 依序處理。要在讀取之前就開始監看，才不會漏掉中間的改變
      let last = Promise.resolve()
      const stop = desktop?.watch(id, ({ drafts, isRecordChanged }) => {
        last = last.then(() => {
          if (isRecordChanged || !(current instanceof GameStore)) return reload()
          current.receive(drafts)
        })
      })
      last = last.then(reload)
      await left
      stop?.()
      await last
      // 還沒寫完就放開的話，下一個分頁會讀到舊的
      if (current instanceof GameStore) await current.close()
    })
    return () => controller.abort()
  }, [id])
  return loaded
}

async function open(id: string, canEdit: boolean): Promise<GameStore | UserError> {
  try {
    return await readGame(await storage(), id, canEdit) ?? new UserError((text) => text.missingGame)
  } catch (error) {
    if (error instanceof UserError) return error
    console.error(error)
    return new UserError((text) => text.notStored)
  }
}
