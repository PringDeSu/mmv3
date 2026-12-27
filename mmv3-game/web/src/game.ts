import { isSource } from 'mmv3-view'
import { progress, pullPage, readPage, recordFiles, takeFrom, WORK, type Save, type Session } from '../../src/index.ts'
import { openFiles, type Files } from './import.ts'
import type { SaveInfo, Storage } from './storage.ts'

/** 打開中的存檔。不會改變，每次修改都是新的。 */
export interface Game extends Save {
  id: string
  name: string
  /** 玩家改過的檔案，路徑和地圖的相同。只是打開過的不在這裡，所以會跟著 environment 更新。 */
  work: Files
  /** 另一個分頁正在玩時是 false。 */
  canEdit: boolean
  /** false 代表有修改存不進去，例如空間不足。 */
  saved: boolean
}

/** 介面看到的遊戲，每次修改後立刻存檔。 */
export class GameStore {
  /** 上次打開的檔案。 */
  readonly lastOpen: string | undefined
  readonly #storage: Storage
  #game: Game
  // 還沒存的修改
  #files = new Map<string, string>()
  #info: Partial<SaveInfo> = {}
  #writing: Promise<void> | undefined
  readonly #listeners = new Set<() => void>()

  constructor(storage: Storage, info: SaveInfo, save: Save, work: Files, canEdit: boolean) {
    this.#storage = storage
    this.lastOpen = info.open
    this.#game = { ...save, id: info.id, name: info.name, work, canEdit, saved: true }
  }

  readonly get = (): Game => this.#game

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }

  /** path 是地圖的路徑。 */
  edit(path: string, content: string): void {
    this.#change({ work: new Map(this.#game.work).set(path, content) }, [[`${WORK}/${path}`, content]])
  }

  /** 使用提交之後的 session。 */
  apply(session: Session): void {
    this.#change({ session }, recordFiles({ source: this.#game.source, session }), countGoals(session))
  }

  /** 記住打開了哪個檔案。 */
  open(path: string): void {
    this.#change({}, [], { open: path })
  }

  /** 等目前的修改都寫完，不論成功或失敗。 */
  async settled(): Promise<void> {
    await this.#writing
  }

  #change(changes: Partial<Game>, files: Iterable<readonly [string, string]>, info: Partial<SaveInfo> = {}): void {
    if (!this.#game.canEdit) return
    for (const [path, content] of files) this.#files.set(path, content)
    Object.assign(this.#info, info, { playedAt: Date.now() })
    this.#publish(changes)
    // 正在寫的時候先累積起來，寫完再一起寫
    this.#writing ??= this.#write()
  }

  async #write(): Promise<void> {
    try {
      while (Object.keys(this.#info).length !== 0) await this.#writeOnce()
      if (!this.#game.saved) this.#publish({ saved: true })
    } catch (error) {
      console.error(error)
      if (this.#game.saved) this.#publish({ saved: false })
    } finally {
      this.#writing = undefined
    }
  }

  async #writeOnce(): Promise<void> {
    const files = this.#files
    const info = this.#info
    this.#files = new Map()
    this.#info = {}
    try {
      await this.#storage.write(this.#game.id, files, info)
    } catch (error) {
      // 下次修改時再試一次。等待的期間可能又改變了，以新的為準
      this.#files = new Map([...files, ...this.#files])
      this.#info = { ...info, ...this.#info }
      throw error
    }
  }

  #publish(changes: Partial<Game>): void {
    this.#game = { ...this.#game, ...changes }
    for (const listener of this.#listeners) listener()
  }
}

export function countGoals(session: Session): Pick<SaveInfo, 'proved' | 'total'> {
  const { proved, total } = progress(session)
  return { proved, total }
}

/** 沒有這份存檔時是 undefined，內容不能使用時 throw ImportError。 */
export async function readGame(storage: Storage, id: string, canEdit: boolean): Promise<GameStore | undefined> {
  const found = await storage.read(id)
  if (!found) return undefined
  const { save } = openFiles(found.files)
  return new GameStore(storage, found.info, save, takeFrom(WORK, found.files), canEdit)
}

/** 把匯入的或新的存檔放進去，回傳它的 id。名稱重複時加上編號。 */
export async function addGame(storage: Storage, name: string, { save, files }: { save: Save; files: Files }): Promise<string> {
  const names = new Set((await storage.list()).map(({ name }) => name))
  let unique = name
  for (let i = 2; names.has(unique); i++) unique = `${name} ${i}`
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  await storage.create({ id, name: unique, playedAt: Date.now(), ...countGoals(save.session) }, files)
  return id
}

/** 玩家還沒改過時，每個檔案打開後的內容。沒有定理的只能閱讀。 */
export interface Page {
  content: string
  readOnly: boolean
}

export function toPages(session: Session): Map<string, Page> {
  return new Map([...session.map.files.keys()].filter(isSource).map((path) => {
    const pulled = pullPage(session, path)
    return [path, { content: pulled ?? readPage(session, path)!, readOnly: pulled === undefined }]
  }))
}
