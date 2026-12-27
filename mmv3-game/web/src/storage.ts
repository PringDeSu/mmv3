import { desktop } from './desktop.ts'
import { diskStorage } from './diskStorage.ts'
import type { Changes, Files } from './import.ts'

// 存檔放在哪裡。瀏覽器使用 IndexedDB，因為包含地圖的副本，可能超過 localStorage 的上限。
// 每份存檔是一些檔案，和 CLI 的存檔資料夾相同，所以下載版使用真的資料夾，見 diskStorage.ts

/** 封面需要的資料，不用讀取存檔的內容。 */
export interface SaveInfo {
  id: string
  name: string
  playedAt: number
  proved: number
  total: number
  /** 上次打開的檔案。 */
  open?: string
}

export interface Storage {
  /** 最近玩的在最前面。 */
  list(): Promise<SaveInfo[]>
  read(id: string): Promise<{ info: SaveInfo; files: Files } | undefined>
  /** 回傳 id。 */
  create(info: Omit<SaveInfo, 'id'>, files: Files): Promise<string>
  /** 只改變寫出來的部分，全部成功或全部不改變。 */
  write(id: string, changes: Changes, info: Partial<Omit<SaveInfo, 'id' | 'name'>>): Promise<void>
  /** id 可能會改變。 */
  rename(id: string, name: string): Promise<void>
  remove(id: string): Promise<void>
}

const SAVES = 'saves'         // id → SaveInfo
const FILES = 'files'         // [id, path] → 內容

let opened: Promise<Storage> | undefined

export function storage(): Promise<Storage> {
  return opened ??= desktop ? Promise.resolve(diskStorage(desktop)) : openDatabase()
}

async function openDatabase(): Promise<Storage> {
  const request = indexedDB.open('mmv3-game', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore(SAVES, { keyPath: 'id' })
    request.result.createObjectStore(FILES)
  }
  const database = await finish(request)
  // 以後改變格式時，舊的分頁不能擋住新的
  database.onversionchange = () => database.close()

  /** 等到真的寫進去才算完成。 */
  const change = async (run: (saves: IDBObjectStore, files: IDBObjectStore) => Promise<void> | void) => {
    const transaction = database.transaction([SAVES, FILES], 'readwrite')
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error ?? new Error('the save was not written'))
    })
    try {
      await run(transaction.objectStore(SAVES), transaction.objectStore(FILES))
    } catch (error) {
      done.catch(() => {})
      transaction.abort()
      throw error
    }
    await done
  }
  const putFiles = (store: IDBObjectStore, id: string, changes: Changes) => {
    for (const [path, content] of changes) {
      if (content === undefined) store.delete([id, path])
      else store.put(content, [id, path])
    }
  }

  const changeInfo = async (saves: IDBObjectStore, id: string, info: Partial<SaveInfo>) => {
    const before = await finish<SaveInfo | undefined>(saves.get(id))
    if (!before) throw new Error('the save does not exist')
    saves.put({ ...before, ...info })
  }

  return {
    async list() {
      const saves: SaveInfo[] = await finish(database.transaction(SAVES).objectStore(SAVES).getAll())
      return saves.sort((a, b) => b.playedAt - a.playedAt)
    },
    async read(id) {
      const transaction = database.transaction([SAVES, FILES])
      const files = transaction.objectStore(FILES)
      const [info, keys, contents] = await Promise.all([
        finish<SaveInfo | undefined>(transaction.objectStore(SAVES).get(id)), finish(files.getAllKeys(filesOf(id))), finish<string[]>(files.getAll(filesOf(id))),
      ])
      return info && { info, files: new Map(keys.map((key, i) => [(key as [string, string])[1], contents[i]!])) }
    },
    async create(info, files) {
      const id = [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      await change((saves, store) => {
        saves.add({ id, ...info })
        putFiles(store, id, files)
      })
      return id
    },
    write: (id, changes, info) => change(async (saves, store) => {
      await changeInfo(saves, id, info)
      putFiles(store, id, changes)
    }),
    rename: (id, name) => change((saves) => changeInfo(saves, id, { name })),
    remove: (id) => change((saves, store) => {
      saves.delete(id)
      store.delete(filesOf(id))
    }),
  }
}

/** 陣列排在所有的字串後面，所以是 id 開頭的全部。 */
function filesOf(id: string): IDBKeyRange {
  return IDBKeyRange.bound([id], [id, []])
}

function finish<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
