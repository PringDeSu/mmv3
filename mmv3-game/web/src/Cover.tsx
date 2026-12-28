import type { Message } from 'mmv3-ui/MessageBox.tsx'
import TeX from 'mmv3-ui/TeX.tsx'
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { BUILT_IN, FORMULAS } from './builtin.ts'
import { desktop } from './desktop.ts'
import { UserError } from './errors.ts'
import { addGame, countGoals } from './game.ts'
import { useText, type Text } from './i18n.ts'
import { findGames, openFiles, startGame, toZip, type Book, type Files } from './import.ts'
import { whenUnused } from './lock.ts'
import ProgressBar from './ProgressBar.tsx'
import { goTo, linkTo } from './route.ts'
import { Action } from './Sidebar.tsx'
import { storage, type SaveInfo, type Storage } from './storage.ts'
import { describeUpdate, planUpdate } from './update.ts'
import { fromDrop, fromInput, readUpload } from './upload.ts'

interface Props {
  tools: ReactNode
  say: (message: Message) => void
}

/** 選擇存檔、地圖，或匯入自己的。 */
export default function Cover({ tools, say }: Props) {
  const text = useText()
  const [saves, setSaves] = useState<SaveInfo[]>()
  const [problem, setProblem] = useState<UserError>()
  const [books, setBooks] = useState<Book[]>()                // 匯入的檔案裡有很多本，等玩家選擇
  const [updating, setUpdating] = useState<SaveInfo>()        // 正在選擇它的新地圖
  const [isReading, setReading] = useState(false)
  const [isOver, setOver] = useState(false)                   // 正拖著檔案經過
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(() => storage().then((storage) => storage.list()).then(setSaves, (error: unknown) => {
    console.error(error)
    setSaves([])
    setProblem(new UserError((text) => text.notStored))
  }), [])
  useEffect(() => {
    void refresh()
    // 其他分頁可能改變了
    const update = () => void refresh()
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [refresh])

  /** 可能要等一下的動作。不能完成時 throw UserError，會顯示在畫面上。 */
  const run = async (action: () => Promise<void>) => {
    setProblem(undefined)
    setBooks(undefined)
    setReading(true)
    try {
      await action()
    } catch (error) {
      if (!(error instanceof UserError)) console.error(error)
      setProblem(error instanceof UserError ? error : new UserError((text) => text.notRead))
    } finally {
      setReading(false)
    }
  }
  /** 開始新遊戲，或更新 updating 的地圖。 */
  const use = async (book: Book) => {
    if (updating) return proposeUpdate(updating, book)
    goTo(await store(book.name, startGame(book)))
  }
  const load = (chosen: Promise<[path: string, file: File][]>) => run(async () => {
    const { name, files } = await readUpload(await chosen)
    const found = findGames(files, name)
    if (found.kind === 'books') return found.books.length === 1 ? use(found.books[0]!) : setBooks(found.books)
    if (updating) throw new UserError((text) => text.notMap)
    goTo(await store(found.name, openFiles(found.files)))
  })

  /** 先列出會改變什麼，同意之後才套用。 */
  const proposeUpdate = async ({ id }: SaveInfo, book: Book) => {
    const plan = await withSave(id, async (files) => planUpdate(files, book))
    if (plan.changes.size === 0) {
      setUpdating(undefined)
      return say({ title: text.sameMap })
    }
    const score = ({ proved, total }: { proved: number; total: number }) => `${proved}/${total}`
    say({
      title: text.updateTitle(score(countGoals(plan.before)), score(countGoals(plan.session))),
      help: describeUpdate(plan, text),
      accept: text.update,
      onAccept: () => void run(async () => {
        // 等待回答時可能又玩了一下，所以用最新的內容再算一次
        await withSave(id, async (files, storage) => {
          const { changes, session } = planUpdate(files, book)
          await whenStored(storage.write(id, changes, countGoals(session)))
        })
        setUpdating(undefined)
        await refresh()
      }),
    })
  }

  /** 使用或改變已經有的存檔。 */
  const change = async (run: (storage: Storage) => Promise<void>, failure = (text: Text) => text.notStored) => {
    setProblem(undefined)
    try {
      await run(await storage())
      await refresh()
    } catch (error) {
      console.error(error)
      setProblem(new UserError(failure))
    }
  }
  const rename = ({ id, name }: SaveInfo) => say({
    title: text.rename,
    path: name,
    accept: text.apply,
    onAccept: (input) => {
      const name = input.trim()
      if (name === '') return text.noName
      void change((storage) => storage.rename(id, name))
    },
  })
  const remove = ({ id, name }: SaveInfo) => say({
    title: text.removeGame(name),
    help: desktop ? text.removeToTrash : text.removeHelp,
    accept: text.remove,
    isDanger: true,
    onAccept: () => void change(async (storage) => {
      if (!await whenUnused(id, () => storage.remove(id))) say({ title: text.isOpen })
    }, (text) => text.notRemoved),
  })
  const exportGame = ({ id, name }: SaveInfo) => change(async (storage) => {
    const found = await storage.read(id)
    if (found) download(name, toZip(toFolderName(name), found.files))
  })

  const over = (event: DragEvent) => {
    event.preventDefault()              // 否則放開時瀏覽器會打開那個檔案
    setOver(event.type === 'dragover')
  }
  const drop = (event: DragEvent) => {
    over(event)
    void load(fromDrop(event.dataTransfer))
  }
  const begin = updating ? text.choose : text.start
  const inputProps = {
    type: 'file', hidden: true, onChange: ({ target }: { target: HTMLInputElement }) => {
      if (target.files?.length) void load(Promise.resolve(fromInput(target.files)))
      target.value = ''                 // 才能再選一次同一個檔案
    },
  }

  return (
    <div className="cover" onDragOver={over} onDragLeave={over} onDrop={drop}>
      <Formulas />
      <header className="d-flex justify-content-end gap-2 p-3">{tools}</header>
      <main className="cover-main">
        <h1 className="cover-title">{text.title}</h1>
        <p className="text-body-secondary mb-4">{text.tagline}</p>
        {saves && (
          <div className="cover-card">
            {saves.length !== 0 && (
              <section className="p-3 border-bottom">
                <h2 className="h6">{text.continue}</h2>
                <ul className="game-list">
                  {saves.map((save) => (
                    <li key={save.id} className="game-row">
                      <a className="game-open" href={linkTo(save.id)}>
                        <span className="game-name">{save.name}</span>
                        <ProgressBar {...save} />
                      </a>
                      <Action icon="✎" label={text.rename} onClick={() => rename(save)} />
                      <Action icon="⟳" label={text.update} onClick={() => {
                        setProblem(undefined)
                        setBooks(undefined)
                        setUpdating(save)
                      }} />
                      <Action icon="⭳" label={text.export} onClick={() => void exportGame(save)} />
                      {desktop && <Action icon="↗" label={text.openFolder} onClick={() => void desktop!.show(save.id)} />}
                      <Action icon="×" label={text.remove} onClick={() => remove(save)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="p-3">
              <div className="d-flex align-items-baseline">
                <h2 className="h6 me-auto">{updating ? text.updateOf(updating.name) : text.newGame}</h2>
                {updating && <button className="btn btn-sm btn-link p-0" onClick={() => setUpdating(undefined)}>{text.cancelUpdate}</button>}
              </div>
              {BUILT_IN.map(({ book, goals }) => (
                <div key={book.name} className="game-row">
                  <span className="game-name">{book.name}</span>
                  <span className="small text-body-secondary mx-3">{text.goals(goals)}</span>
                  <button className="btn btn-sm btn-primary" disabled={isReading} onClick={() => void run(() => use(book))}>{begin}</button>
                </div>
              ))}
              <div className={`drop-area ${isOver ? 'over' : ''}`} aria-busy={isReading}>
                <p className="mb-2">{isReading ? text.reading : updating ? text.dropMap : text.dropHere}</p>
                <button className="btn btn-sm btn-outline-secondary me-2" disabled={isReading} onClick={() => folderInput.current?.click()}>{text.chooseFolder}</button>
                <button className="btn btn-sm btn-outline-secondary" disabled={isReading} onClick={() => zipInput.current?.click()}>{text.chooseZip}</button>
                <input ref={folderInput} webkitdirectory="" {...inputProps} />
                <input ref={zipInput} accept=".zip" {...inputProps} />
              </div>
              {books && (
                <div className="mt-3">
                  <p className="mb-1">{text.chooseBook(books.length)}</p>
                  <ul className="game-list book-list">
                    {books.map((book) => (
                      <li key={book.path} className="game-row">
                        <span className="game-name">{book.name}<span className="small text-body-secondary ms-2">{book.path}</span></span>
                        <button className="btn btn-sm btn-primary" onClick={() => void run(() => use(book))}>{begin}</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {problem && <Problem error={problem} />}
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

/** 為什麼不能使用，以及在哪個檔案的哪一行。 */
export function Problem({ error }: { error: UserError }) {
  const text = useText()
  return (
    <div className="alert alert-danger mt-3 mb-0 text-start" role="alert">
      {error.describe(text)}
      {error.errors.length !== 0 && (
        <ul className="problem-list">
          {error.errors.map((line, i) => <li key={i}>{line}</li>)}
          {error.hidden !== 0 && <li>{text.moreErrors(error.hidden)}</li>}
        </ul>
      )}
    </div>
  )
}

const ROWS = 14
const COLUMNS = 12

/** 背景的裝飾，不能影響閱讀。 */
function Formulas() {
  return (
    <div className="formulas" aria-hidden>
      {Array.from({ length: ROWS }, (_, row) => (
        <div key={row}>
          {Array.from({ length: COLUMNS }, (_, column) => <TeX key={column} latex={FORMULAS[(row * 3 + column) % FORMULAS.length]!} />)}
        </div>
      ))}
    </div>
  )
}

async function store(name: string, game: ReturnType<typeof startGame>): Promise<string> {
  return whenStored(storage().then((storage) => addGame(storage, name, game)))
}

/** 存不進去和檔案的內容無關，所以分開說明。 */
async function whenStored<T>(writing: Promise<T>): Promise<T> {
  try {
    return await writing
  } catch (error) {
    console.error(error)
    throw new UserError((text) => text.notStored)
  }
}

/** 讀取一份存檔，期間不能有別的分頁正在玩。 */
async function withSave<T>(id: string, run: (files: Files, storage: Storage) => Promise<T>): Promise<T> {
  let result: { value: T } | undefined
  const isUnused = await whenUnused(id, async () => {
    const all = await storage()
    const found = await all.read(id)
    if (!found) throw new UserError((text) => text.missingGame)
    result = { value: await run(found.files, all) }
  })
  if (!isUnused || !result) throw new UserError((text) => text.isOpen)
  return result.value
}

/** Windows 的檔名不能有這些字。 */
function toFolderName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_')
}

function download(name: string, content: Uint8Array<ArrayBuffer>): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/zip' }))
  Object.assign(document.createElement('a'), { href: url, download: `${toFolderName(name)}.zip` }).click()
  URL.revokeObjectURL(url)
}
