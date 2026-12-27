import { splitExtension } from 'mmv3-ui/path.ts'
import { isSource } from 'mmv3-view'
import { OWN, progress, pullPage, readPage, recordFiles, takeFrom, WORK, type Save, type Session } from '../../src/index.ts'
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
  readonly #listeners = new Set<() => void>()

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

  /** 打開存檔時整理過的檔案，路徑是在存檔裡的。畫面已經是整理過的樣子。 */
  adopt(changes: Changes): void {
    if (changes.size !== 0) this.#change({}, changes)
  }

  /** 記住打開了哪個檔案。 */
  open(path: string): void {
    this.#change({}, [], { open: path })
  }

  /** 等目前的修改都寫完，不論成功或失敗。 */
  async settled(): Promise<void> {
    await this.#writing
  }

  #change(changes: Partial<Game>, files: Iterable<readonly [string, string | undefined]>, info: Partial<SaveInfo> = {}): void {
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

/** 檔案在存檔裡的位置。 */
function placeOf(path: string): string {
  return isOwn(path) ? path.slice(1) : `${WORK}/${path}`
}

/** 沒有這份存檔時是 undefined，內容不能使用時 throw UserError。 */
export async function readGame(storage: Storage, id: string, canEdit: boolean): Promise<GameStore | undefined> {
  const found = await storage.read(id)
  if (!found) return undefined
  const { save } = openFiles(found.files)
  const work = new Map(found.files)
  const moved = moveOrphans(save.session, work)
  const store = new GameStore(storage, found.info, save, readWork(work), canEdit)
  store.adopt(moved)
  return store
}

function readWork(files: Files): Files {
  const own = [...takeFrom(OWN, files)].map(([path, content]) => [`/${OWN}/${path}`, content] as const)
  return new Map([...takeFrom(WORK, files), ...own].filter(([path]) => isSource(path)))
}

/**
 * work/ 裡不屬於地圖的檔案變成玩家自己的，否則會看不到。它們可能是用 CLI 時自己建的，或更新之後地圖沒有了。
 * 直接修改 files，回傳改變了哪些。
 */
function moveOrphans(session: Session, files: Map<string, string>): Changes {
  const changes = new Map<string, string | undefined>()
  for (const [path, content] of takeFrom(WORK, files)) {
    if (!isSource(path) || pullPage(session, path) !== undefined) continue
    const [name, extension] = splitExtension(path)
    const target = unusedName(`${OWN}/${name}`, (path) => files.has(path), extension)
    files.delete(`${WORK}/${path}`)
    files.set(target, content)
    changes.set(`${WORK}/${path}`, undefined).set(target, content)
  }
  return changes
}

/** 把匯入的或新的存檔放進去，回傳它的 id。名稱重複時加上編號。 */
export async function addGame(storage: Storage, name: string, { save, files }: { save: Save; files: Files }): Promise<string> {
  const names = new Set((await storage.list()).map(({ name }) => name))
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  await storage.create({ id, name: unusedName(name, (name) => names.has(name)), playedAt: Date.now(), ...countGoals(save.session) }, files)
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
