import type { Message } from 'mmv3-ui/MessageBox.tsx'
import TeX from 'mmv3-ui/TeX.tsx'
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { BUILT_IN, BUILT_IN_GOALS, FORMULAS } from './builtin.ts'
import { addGame } from './game.ts'
import { useText } from './i18n.ts'
import { findGames, ImportError, openFiles, startGame, toZip, type Book } from './import.ts'
import { whenUnused } from './lock.ts'
import ProgressBar from './ProgressBar.tsx'
import { goTo } from './route.ts'
import { storage, type SaveInfo, type Storage } from './storage.ts'
import { fromDrop, fromInput, readUpload } from './upload.ts'

interface Props {
  tools: ReactNode
  say: (message: Message) => void
}

/** 選擇存檔、地圖，或匯入自己的。 */
export default function Cover({ tools, say }: Props) {
  const text = useText()
  const [saves, setSaves] = useState<SaveInfo[]>()
  const [problem, setProblem] = useState<ImportError>()
  const [books, setBooks] = useState<Book[]>()                // 匯入的檔案裡有很多本，等玩家選擇
  const [isReading, setReading] = useState(false)
  const [isOver, setOver] = useState(false)                   // 正拖著檔案經過
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)

  const refresh = useCallback(() => storage().then((storage) => storage.list()).then(setSaves, (error: unknown) => {
    console.error(error)
    setSaves([])
    setProblem(new ImportError((text) => text.notStored))
  }), [])
  useEffect(() => {
    void refresh()
    // 其他分頁可能改變了
    const update = () => void refresh()
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [refresh])

  /** 建立存檔並打開它。make 不能完成時 throw ImportError，會顯示在畫面上。 */
  const begin = async (make: () => Promise<{ name: string } & ReturnType<typeof startGame> | undefined>) => {
    setProblem(undefined)
    setBooks(undefined)
    setReading(true)
    try {
      const made = await make()
      if (made) goTo(await store(made))
    } catch (error) {
      if (!(error instanceof ImportError)) console.error(error)
      setProblem(error instanceof ImportError ? error : new ImportError((text) => text.notRead))
    } finally {
      setReading(false)
    }
  }
  const start = (book: Book) => begin(async () => ({ name: book.name, ...startGame(book) }))
  const load = (chosen: Promise<[path: string, file: File][]>) => begin(async () => {
    const { name, files } = await readUpload(await chosen)
    const found = findGames(files, name)
    if (found.kind === 'save') return { name: found.name, ...openFiles(found.files) }
    if (found.books.length === 1) return { name: found.books[0]!.name, ...startGame(found.books[0]!) }
    setBooks(found.books)
    return undefined
  })

  /** 使用或改變已經有的存檔。 */
  const change = async (run: (storage: Storage) => Promise<void>) => {
    setProblem(undefined)
    try {
      await run(await storage())
      await refresh()
    } catch (error) {
      console.error(error)
      setProblem(new ImportError((text) => text.notStored))
    }
  }
  const rename = ({ id, name }: SaveInfo) => say({
    title: text.rename,
    path: name,
    accept: text.apply,
    onAccept: (input) => {
      const name = input.trim()
      if (name === '') return text.noName
      void change((storage) => storage.write(id, new Map(), { name }))
    },
  })
  const remove = ({ id, name }: SaveInfo) => say({
    title: text.removeGame(name),
    help: text.removeHelp,
    accept: text.remove,
    isDanger: true,
    onAccept: () => void change(async (storage) => {
      if (!await whenUnused(id, () => storage.remove(id))) say({ title: text.isOpen })
    }),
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
                      <a className="game-open" href={`#${save.id}`}>
                        <span className="game-name">{save.name}</span>
                        <ProgressBar {...save} />
                      </a>
                      <Action icon="✎" label={text.rename} onClick={() => rename(save)} />
                      <Action icon="⭳" label={text.export} onClick={() => void exportGame(save)} />
                      <Action icon="×" label={text.remove} onClick={() => remove(save)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="p-3">
              <h2 className="h6">{text.newGame}</h2>
              <div className="game-row">
                <span className="game-name">{BUILT_IN.name}</span>
                <span className="small text-body-secondary mx-3">{text.goals(BUILT_IN_GOALS)}</span>
                <button className="btn btn-sm btn-primary" disabled={isReading} onClick={() => void start(BUILT_IN)}>{text.start}</button>
              </div>
              <div className={`drop-area ${isOver ? 'over' : ''}`} aria-busy={isReading}>
                <p className="mb-2">{isReading ? text.reading : text.dropHere}</p>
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
                        <button className="btn btn-sm btn-primary" onClick={() => void start(book)}>{text.start}</button>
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
export function Problem({ error }: { error: ImportError }) {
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

function Action({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return <button className="game-action" title={label} aria-label={label} onClick={onClick}>{icon}</button>
}

const ROWS = 14
const COLUMNS = 8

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

/** 存不進去和檔案的內容無關，所以分開說明。 */
async function store({ name, ...game }: { name: string } & ReturnType<typeof startGame>): Promise<string> {
  try {
    return await addGame(await storage(), name, game)
  } catch (error) {
    console.error(error)
    throw new ImportError((text) => text.notStored)
  }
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
