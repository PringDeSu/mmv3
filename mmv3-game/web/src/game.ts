import { isSource } from 'mmv3-view'
import { progress, pullPage, readPage, recordFiles, WORK, type Save, type Session } from '../../src/index.ts'
import { openFiles, unusedName, type Changes, type Files } from './import.ts'
import { isOwn } from './ownFiles.ts'
import type { SaveInfo, Storage } from './storage.ts'

/** 打開中的存檔。不會改變，每次修改都是新的。 */
export interface Game extends Save {
  id: string
  name: string
  /** 玩家改過的地圖檔案，以及自己建的檔案。只是打開過的不在這裡，所以會跟著 environment 更新。 */
  work: Files
  /** 可以復原的動作，最近的在最後。只有 environment 會復原，檔案的內容不變。 */
  past: readonly Past[]
  /** 另一個分頁正在玩時是 false。 */
  canEdit: boolean
  /** false 代表有修改存不進去，例如空間不足。 */
  saved: boolean
}

/** 改變 environment 的動作，names 是改變的宣告。 */
export interface Step {
  kind: 'submit' | 'remove'
  names: readonly string[]
}

export interface Past extends Step {
  session: Session            // 動作之前的
}

/** 其他程式改變的檔案。 */
export interface Outside {
  path: string
  content: string
  position: number            // 從哪裡開始不同
}

/** 介面看到的遊戲，每次修改後立刻存檔。 */
export class GameStore {
  /** 上次打開的檔案。 */
  readonly lastOpen: string | undefined
  readonly #storage: Storage
  #game: Game
  // 還沒存的修改
  #files = new Map<string, string | undefined>()
  #info: Partial<SaveInfo> = {}
  #writing: Promise<void> | undefined
  #isClosed = false
  readonly #listeners = new Set<() => void>()
  readonly #outsideListeners = new Set<(files: readonly Outside[]) => void>()

  constructor(storage: Storage, info: SaveInfo, save: Save, work: Files, canEdit: boolean) {
    this.#storage = storage
    this.lastOpen = info.open
    this.#game = { ...save, id: info.id, name: info.name, work, past: [], canEdit, saved: true }
  }

  readonly get = (): Game => this.#game

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }

  edit(path: string, content: string): void {
    this.changeFiles(new Map([[path, content]]))
  }

  /** undefined 代表刪除。地圖的檔案刪除後會變回還沒改過的樣子。 */
  changeFiles(changes: Changes): void {
    const work = new Map(this.#game.work)
    for (const [path, content] of changes) {
      if (content === undefined) work.delete(path)
      else work.set(path, content)
    }
    this.#change({ work }, [...changes].map(([path, content]) => [placeOf(path), content]))
  }

  /** 使用提交或移除之後的 session。 */
  apply(session: Session, { kind, names }: Step): void {
    this.#setSession(session, [...this.#game.past, { kind, names, session: this.#game.session }])
  }

  /** 回傳復原了哪個動作。 */
  undo(): Step | undefined {
    const last = this.#game.past.at(-1)
    if (last) this.#setSession(last.session, this.#game.past.slice(0, -1))
    return last
  }

  #setSession(session: Session, past: readonly Past[]): void {
    this.#change({ session, past }, recordFiles({ source: this.#game.source, session }), countGoals(session))
  }

  /** 其他程式改變了玩家的檔案，content 是 undefined 代表刪除。已經在存檔裡了，所以不用再寫。 */
  receive(changes: Iterable<readonly [place: string, content: string | undefined]>): void {
    const { session } = this.#game
    const work = new Map(this.#game.work)
    const changed: Outside[] = []
    for (const [place, content] of changes) {
      const path = pathOf(session, place)
      if (path === undefined || work.get(path) === content) continue
      this.#files.delete(place)                 // 不能再用舊的內容蓋掉它
      const before = work.get(path) ?? pullPage(session, path) ?? ''
      if (content === undefined) work.delete(path)
      else {
        work.set(path, content)
        changed.push({ path, content, position: firstDifference(before, content) })
      }
    }
    this.#publish({ work })
    if (changed.length !== 0) for (const listener of this.#outsideListeners) listener(changed)
  }

  /** receive 之後通知，不包含刪除的。 */
  onOutside(listener: (files: readonly Outside[]) => void): () => void {
    this.#outsideListeners.add(listener)
    return () => void this.#outsideListeners.delete(listener)
  }

  /** 記住打開了哪個檔案。 */
  open(path: string): void {
    this.#change({}, [], { open: path })
  }

  /** 等目前的修改都寫完，不論成功或失敗。 */
  async settled(): Promise<void> {
    await this.#writing
  }

  /** 寫完之後不再改變存檔。之後會由別的 GameStore 使用它，還開著的對話框不能蓋掉新的紀錄。 */
  async close(): Promise<void> {
    this.#isClosed = true
    await this.settled()
  }

  #change(changes: Partial<Game>, files: Iterable<readonly [string, string | undefined]>, info: Partial<SaveInfo> = {}): void {
    if (!this.#game.canEdit || this.#isClosed) return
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

/** 檔案在存檔裡的位置。 */
export function placeOf(path: string): string {
  return isOwn(path) ? path.slice(1) : `${WORK}/${path}`
}

/** 存檔裡的檔案在遊戲裡的路徑，不是給玩家編輯的是 undefined。work/ 裡不屬於地圖的，當作玩家自己的。 */
function pathOf(session: Session, place: string): string | undefined {
  if (!isSource(place)) return undefined
  if (place.startsWith(`${WORK}/`)) {
    const path = place.slice(WORK.length + 1)
    if (pullPage(session, path) !== undefined) return path
  }
  return isOwn(`/${place}`) ? `/${place}` : undefined
}

function firstDifference(a: string, b: string): number {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i
}

/** 沒有這份存檔時是 undefined，內容不能使用時 throw UserError。 */
export async function readGame(storage: Storage, id: string, canEdit: boolean): Promise<GameStore | undefined> {
  const found = await storage.read(id)
  if (!found) return undefined
  const { save } = openFiles(found.files)
  const work = new Map([...found.files].flatMap(([place, content]) => {
    const path = pathOf(save.session, place)
    return path === undefined ? [] : [[path, content] as const]
  }))
  return new GameStore(storage, found.info, save, work, canEdit)
}

/** 把匯入的或新的存檔放進去，回傳它的 id。名稱重複時加上編號。 */
export async function addGame(storage: Storage, name: string, { save, files }: { save: Save; files: Files }): Promise<string> {
  const names = new Set((await storage.list()).map(({ name }) => name))
  return storage.create({ name: unusedName(name, (name) => names.has(name)), playedAt: Date.now(), ...countGoals(save.session) }, files)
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
