import { watch, type FSWatcher } from 'node:fs'
import { lstat, mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Desktop, FileChange, FolderInfo, OutsideChange } from './api.ts'

// 存檔的資料夾，見 docs/plan.md 的「下載版」。網頁顯示別人的內容，所以收到的名稱和路徑都要檢查

// 格式見 ../src/save.ts。打包之後沒有那個檔案，所以再寫一次，測試會檢查是否相同
export const GAME = 'game.json'
export const ACCEPTED = 'accepted.mmv3'
export const PENDING = 'pending.mmv3'
export const DRAFTS = ['work', 'my']
const RECORD = [GAME, PENDING, ACCEPTED]
const BACKUP = 'backup/'

const INFO = '.info.json'
const STAGE = '.tmp'          // 還沒寫完的檔案
const TEXT = /\.(mmv3|mmv3\.md|json)$/
const QUIET = 100             // 其他程式停止修改多久後才讀取，否則可能讀到寫到一半的

/** stamp 改變代表檔案被寫過。 */
interface Seen {
  stamp: string
  content: string
}

interface Watched {
  id: string
  seen: Map<string, Seen>
  listener: (change: OutsideChange) => void
  watcher?: FSWatcher
  timer?: NodeJS.Timeout
}

export class Saves implements Omit<Desktop, 'show' | 'watch'> {
  readonly #root: string
  readonly #trash: (path: string) => Promise<void>
  #last: Promise<unknown> = Promise.resolve()
  #watched: Watched | undefined

  /** root 可以還不存在。 */
  constructor(root: string, trash: (path: string) => Promise<void>) {
    this.#root = root
    this.#trash = trash
  }

  /** 一次只做一件事，讀取時才不會讀到換了一半的檔案。 */
  #run<T>(action: () => Promise<T>): Promise<T> {
    const next = this.#last.then(action)
    this.#last = next.catch(() => {})
    return next
  }

  /** 等目前的動作都結束。 */
  async idle(): Promise<void> {
    await this.#last
  }

  /** 存檔或裡面的檔案的位置。 */
  locate(id: string, path?: string): string {
    // 可以放中文和空格，但是不能離開 root，也不能是隱藏的
    if (typeof id !== 'string' || id === '' || /^\.|[/\\\0]/.test(id)) throw new Error('invalid name of a save')
    const folder = join(this.#root, id)
    if (path === undefined) return folder
    checkPath(path)
    return join(folder, path)
  }

  list(): ReturnType<Desktop['list']> {
    return this.#run(async () => {
      const ids = (await listNames(this.#root)).filter((name) => !name.startsWith('.'))
      return (await Promise.all(ids.map(async (id) => {
        const folder = this.locate(id)
        const created = await timeOf(join(folder, GAME))
        if (created === undefined) return []
        const { playedAt = created, ...info } = await readInfo(folder)
        return [{ id, playedAt, ...info }]
      }))).flat()
    })
  }

  read(id: string): ReturnType<Desktop['read']> {
    return this.#run(async () => {
      const folder = this.locate(id)
      if (!await isSave(folder)) return undefined
      const paths = await listFiles(folder)
      return { info: await readInfo(folder), files: await Promise.all(paths.map(async (path) => [path, await readText(join(folder, path))] as [string, string])) }
    })
  }

  create(name: string, files: FileChange[], info: FolderInfo): Promise<string> {
    return this.#run(async () => {
      await mkdir(this.#root, { recursive: true })
      for (const id of candidates(name)) {
        const folder = this.locate(id)
        try {
          await mkdir(folder)
        } catch (error) {
          if (codeOf(error) === 'EEXIST') continue
          throw error
        }
        try {
          await put(folder, files, info)
        } catch (error) {
          await rm(folder, { recursive: true, force: true })
          throw error
        }
        return id
      }
      throw new Error('unreachable')
    })
  }

  write(id: string, changes: FileChange[], info: Partial<FolderInfo>): Promise<void> {
    return this.#run(async () => {
      const folder = this.locate(id)
      // 玩到一半時資料夾可能被刪除，不能建立一個不完整的
      if (!await isSave(folder)) throw new Error('the save does not exist')
      await put(folder, changes, info)
      const watched = this.#watched
      if (watched?.id !== id) return
      // 只記住自己寫的，其他程式同時改變的檔案仍然要通知
      for (const [path] of changes) {
        const found = await look(folder, path)
        if (found) watched.seen.set(path, found)
        else watched.seen.delete(path)
      }
    })
  }

  rename(id: string, name: string): Promise<void> {
    return this.#run(async () => {
      const folder = this.locate(id)
      for (const next of candidates(name)) {
        if (next === id) return
        const target = this.locate(next)
        // 只改變大小寫時，macOS 和 Windows 會說已經存在，其實是它自己
        if (await inodeOf(target) !== undefined && !await isSame(folder, target)) continue
        return move(folder, target)
      }
    })
  }

  remove(id: string): Promise<void> {
    return this.#run(() => this.#trash(this.locate(id)))
  }

  /** 監看一份存檔，直到 unwatch 或監看另一份。listener 不會收到自己寫的。 */
  async watch(id: string, listener: (change: OutsideChange) => void): Promise<void> {
    this.unwatch()
    const folder = this.locate(id)
    const watched: Watched = { id, listener, seen: new Map() }
    this.#watched = watched
    // 失敗的話，仍然會在回到視窗時檢查
    const fail = (error: unknown) => {
      console.error('cannot watch the save', error)
      watched.watcher?.close()
    }
    try {
      watched.watcher = watch(folder, { recursive: true }, () => {
        clearTimeout(watched.timer)
        watched.timer = setTimeout(() => void this.rescan(), QUIET)
      })
      watched.watcher.on('error', fail)
    } catch (error) {
      fail(error)
    }
    await this.#run(async () => {
      watched.seen = await scan(folder, watched.seen)
    })
  }

  /** id 不是目前監看的時不做任何事。 */
  unwatch(id = this.#watched?.id): void {
    if (this.#watched?.id !== id) return
    this.#watched?.watcher?.close()
    clearTimeout(this.#watched?.timer)
    this.#watched = undefined
  }

  /** 找出其他程式改變的檔案。 */
  rescan(): Promise<void> {
    return this.#run(async () => {
      const watched = this.#watched
      if (!watched) return
      const before = watched.seen
      const seen = await scan(this.locate(watched.id), before)
      if (this.#watched !== watched) return
      watched.seen = seen
      const changed = [...new Set([...before.keys(), ...seen.keys()])].filter((path) => before.get(path)?.stamp !== seen.get(path)?.stamp)
      const drafts = changed.filter((path) => !RECORD.includes(path) && before.get(path)?.content !== seen.get(path)?.content)
        .map((path): FileChange => [path, seen.get(path)?.content])
      // 內容相同也算，因為只改變地圖時也會重寫它們
      const isRecordChanged = changed.some((path) => RECORD.includes(path))
      if (drafts.length !== 0 || isRecordChanged) watched.listener({ drafts, isRecordChanged })
    })
  }
}

/** 依序嘗試的資料夾名稱，重複時加上編號。 */
function* candidates(name: string): Generator<string> {
  const base = toFolderName(name)
  yield base
  for (let i = 2; ; i++) yield `${base} ${i}`
}

/** 每個系統都能使用的名稱。 */
export function toFolderName(name: string): string {
  const safe = [...String(name).replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')].slice(0, 60).join('').replace(/^[. ]+|[. ]+$/g, '')
  // Windows 保留的名稱
  return /^(con|prn|aux|nul|com\d|lpt\d)?(\.|$)/i.test(safe) ? `game ${safe}`.trim() : safe
}

/** 存檔裡的相對路徑，只能是文字檔。 */
function checkPath(path: string): void {
  const isValid = typeof path === 'string' && TEXT.test(path) && !/[\\:\0]/.test(path)
    && path.split('/').every((name) => name !== '' && !name.startsWith('.'))
  if (!isValid) throw new Error(`invalid path in a save: "${path}"`)
}

/** 全部成功才會改變，除非寫到一半時關機。 */
async function put(folder: string, changes: readonly FileChange[], info: Partial<FolderInfo>): Promise<void> {
  for (const [path] of changes) checkPath(path)
  // 備份最先，紀錄最後。這樣中斷時至少有一邊是完整的
  const rank = (path: string) => (path.startsWith(BACKUP) ? 0 : 1 + RECORD.indexOf(path) + 1)
  const written = changes.filter((change): change is [string, string] => change[1] !== undefined).sort(([a], [b]) => rank(a) - rank(b))
  const removed = changes.filter(([, content]) => content === undefined).map(([path]) => path)
  const stage = join(folder, STAGE)
  const at = (path: string) => join(folder, path)
  const before = await readInfo(folder)
  await rm(stage, { recursive: true, force: true })
  await mkdir(stage)
  try {
    for (const [path, content] of written) {
      await mkdir(dirname(join(stage, path)), { recursive: true })
      await writeFile(join(stage, path), content)
    }
    for (const [path] of written) {
      await openParents(folder, path, true)
      await move(join(stage, path), at(path))
    }
    for (const path of removed) {
      if (!await openParents(folder, path, false)) continue
      // 只改變大小寫時，macOS 和 Windows 上是同一個檔案，不能刪掉剛寫好的
      const twin = written.find(([other]) => other.toLowerCase() === path.toLowerCase())
      if (twin && await isSame(at(path), at(twin[0]))) continue
      await rm(at(path), { force: true })
      await removeEmpty(folder, dirname(path))
    }
    const { playedAt, proved, total, open } = { ...before, ...info }
    await writeFile(join(stage, 'info'), `${JSON.stringify({ playedAt, proved, total, open, stamp: await timeOf(at(ACCEPTED)) })}\n`)
    await move(join(stage, 'info'), at(INFO))
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

/** 檢查 path 的每一層都是真的資料夾，不能經過 symlink 到外面。不存在時建立，或回傳 false。 */
async function openParents(folder: string, path: string, create: boolean): Promise<boolean> {
  let at = folder
  for (const name of path.split('/').slice(0, -1)) {
    at = join(at, name)
    if (create) await mkdir(at).catch(unless('EEXIST'))
    const found = await lstat(at).catch(unless('ENOENT'))
    if (!found) return false
    if (!found.isDirectory()) throw new Error(`"${at}" is not a folder`)
  }
  return true
}

/** 刪除空的資料夾，直到不是空的。 */
async function removeEmpty(folder: string, path: string): Promise<void> {
  for (let at = path; at !== '.'; at = dirname(at)) {
    try {
      await rmdir(join(folder, at))
    } catch {
      return
    }
  }
}

/** 取代原本的檔案。Windows 上其他程式正在讀取時會失敗，所以多試幾次。 */
async function move(from: string, to: string): Promise<void> {
  for (let left = 5; ; left--) {
    try {
      return await rename(from, to)
    } catch (error) {
      if (left === 0 || !['EPERM', 'EACCES', 'EBUSY'].includes(codeOf(error) ?? '')) throw error
      await sleep(50)
    }
  }
}

/** 玩家的檔案和紀錄。沒有改變的不用再讀一次。 */
async function scan(folder: string, seen: ReadonlyMap<string, Seen>): Promise<Map<string, Seen>> {
  const drafts = await Promise.all(DRAFTS.map((name) => listFiles(folder, name)))
  const found = await Promise.all([...RECORD, ...drafts.flat()].map(async (path) => [path, await look(folder, path, seen.get(path))] as const))
  return new Map(found.filter((file): file is [string, Seen] => file[1] !== undefined))
}

async function look(folder: string, path: string, before?: Seen): Promise<Seen | undefined> {
  const at = join(folder, path)
  const found = await stat(at).catch(unless('ENOENT', 'ENOTDIR'))
  if (!found) return undefined
  const stamp = `${found.mtimeMs} ${found.size} ${found.ino}`
  if (stamp === before?.stamp) return before
  const content = await readText(at).catch(unless('ENOENT'))
  return content === undefined ? undefined : { stamp, content }
}

/** 資料夾裡所有的文字檔，路徑相對於 folder。不包含隱藏的，也不會進入 symlink。 */
async function listFiles(folder: string, inside = ''): Promise<string[]> {
  const entries = await readdir(join(folder, inside), { withFileTypes: true }).catch(unless('ENOENT', 'ENOTDIR')) ?? []
  return (await Promise.all(entries.map(async (entry) => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return []
    const path = inside === '' ? entry.name : `${inside}/${entry.name}`
    if (entry.isDirectory()) return listFiles(folder, path)
    return entry.isFile() && TEXT.test(path) ? [path] : []
  }))).flat()
}

/** 其他編輯器可能加上 BOM 或 \r\n，網頁裡的換行一律是 \n。 */
async function readText(path: string): Promise<string> {
  return new TextDecoder().decode(await readFile(path)).replace(/\r\n?/g, '\n')
}

/** 可能不存在，或被改壞，不能使用的部分就沒有。在別的地方玩過之後，完成度也不能使用。 */
async function readInfo(folder: string): Promise<Partial<FolderInfo>> {
  let found: Record<string, unknown>
  try {
    found = Object(JSON.parse(await readFile(join(folder, INFO), 'utf8')))
  } catch {
    return {}
  }
  const { playedAt, proved, total, open, stamp } = found
  return {
    ...(typeof playedAt === 'number' && { playedAt }),
    ...(typeof proved === 'number' && typeof total === 'number' && stamp === await timeOf(join(folder, ACCEPTED)) && { proved, total }),
    ...(typeof open === 'string' && { open }),
  }
}

async function isSave(folder: string): Promise<boolean> {
  return await timeOf(join(folder, GAME)) !== undefined
}

async function listNames(folder: string): Promise<string[]> {
  return await readdir(folder).catch(unless('ENOENT')) ?? []
}

/** 修改時間。 */
async function timeOf(path: string): Promise<number | undefined> {
  return (await stat(path).catch(unless('ENOENT', 'ENOTDIR')))?.mtimeMs
}

async function inodeOf(path: string): Promise<string | undefined> {
  const found = await lstat(path, { bigint: true }).catch(unless('ENOENT'))
  return found && `${found.dev} ${found.ino}`
}

async function isSame(a: string, b: string): Promise<boolean> {
  return await inodeOf(a) === await inodeOf(b)
}

/** 給 catch 使用，這些錯誤當作沒有結果。 */
function unless(...codes: string[]): (error: unknown) => undefined {
  return (error) => {
    if (!codes.includes(codeOf(error) ?? '')) throw error
  }
}

function codeOf(error: unknown): string | undefined {
  return error instanceof Error && 'code' in error ? String(error.code) : undefined
}
