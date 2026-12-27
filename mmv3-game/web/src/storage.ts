import type { Changes, Files } from './import.ts'

// 存檔放在哪裡。瀏覽器使用 IndexedDB，因為包含地圖的副本，可能超過 localStorage 的上限。
// 每份存檔是一些檔案，和 CLI 的存檔資料夾相同，所以下載版可以換成真的資料夾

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
  create(info: SaveInfo, files: Files): Promise<void>
  /** 只改變寫出來的部分，全部成功或全部不改變。 */
  write(id: string, changes: Changes, info: Partial<SaveInfo>): Promise<void>
  remove(id: string): Promise<void>
}

const SAVES = 'saves'         // id → SaveInfo
const FILES = 'files'         // [id, path] → 內容

let opened: Promise<Storage> | undefined

export function storage(): Promise<Storage> {
  return opened ??= openStorage()
}

async function openStorage(): Promise<Storage> {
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
    create: (info, files) => change((saves, store) => {
      saves.add(info)
      putFiles(store, info.id, files)
    }),
    write: (id, changes, info) => change(async (saves, store) => {
      const before = await finish<SaveInfo | undefined>(saves.get(id))
      if (!before) throw new Error('the save does not exist')
      saves.put({ ...before, ...info })
      putFiles(store, id, changes)
    }),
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
