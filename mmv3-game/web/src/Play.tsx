import { useLastCheck } from 'mmv3-ui/check.ts'
import DeclarationList from 'mmv3-ui/DeclarationList.tsx'
import Editor, { type EditorHandle } from 'mmv3-ui/Editor.tsx'
import { anchorPosition, resolveLink } from 'mmv3-ui/markdown.ts'
import { isMarkdown } from 'mmv3-ui/path.ts'
import Preview from 'mmv3-ui/Preview.tsx'
import { findDefinition, lineLocator, type Check } from 'mmv3-view'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ELSEWHERE, findDeclaration, submit, type SubmitResult } from '../../src/index.ts'
import Contents from './Contents.tsx'
import { countGoals, toPages, type GameStore } from './game.ts'
import type { PageProps } from './GamePage.tsx'
import { useText } from './i18n.ts'
import { countByFile, firstPage, toChapters, toOutline, type Chapter, type Quest } from './outline.ts'
import ProgressBar from './ProgressBar.tsx'
import Quests from './Quests.tsx'
import { useSetting } from './settings.ts'
import { useCheck, type GameCheck } from './useCheck.ts'

/** 打開一個檔案時，編輯器的游標要停在哪裡。預覽會跟著捲動。 */
interface Location {
  path: string
  cursor?: number             // 沒有寫時是上次離開的位置
}

/** 遊戲的主畫面。 */
export default function Play({ store, tools, dark, vim, say }: PageProps & { store: GameStore }) {
  const text = useText()
  const game = useSyncExternalStore(store.subscribe, store.get)
  const { session, work, canEdit } = game
  const { map } = session

  const pages = useMemo(() => toPages(session), [session])
  const outline = useMemo(() => toOutline(map), [map])
  const chapters = useMemo(() => toChapters(session), [session])
  const counts = useMemo(() => countByFile(session), [session])
  const { proved, total } = useMemo(() => countGoals(session), [session])

  // 第一次打開時，從第一個還沒證明的目標開始
  const [open, setOpen] = useState(() => (
    store.lastOpen !== undefined && pages.has(store.lastOpen) ? store.lastOpen : findNext(chapters)?.file ?? firstPage(map)
  ))
  const [elsewhere, setElsewhere] = useState('')              // 找不到檔案的宣告，每次打開時由預覽提供
  const [target, setTarget] = useState<Omit<Location, 'path'>>({})
  const [visited, setVisited] = useState<Location[]>([])      // 每次跳走之前的位置，最近的在最後
  const [line, setLine] = useState<number>()                  // 游標在第幾行。剛打開檔案，還不知道時是 undefined
  const [report, setReport] = useState<string>()              // 剛才提交的結果
  const chapterOf = (path: string) => chapters.find(({ quests }) => quests.some(({ file }) => file === path))
  const [chapterPath, setChapterPath] = useState(() => (chapterOf(open) ?? chapters.find(({ quests }) => findNext([{ quests }])))?.path)
  const chapter = chapters.find(({ path }) => path === chapterPath) ?? chapters[0]
  const [list, setList] = useSetting('list', '1')
  const cursor = useRef(0)
  const editor = useRef<EditorHandle>(null)

  useEffect(() => {
    const before = document.title
    document.title = `${game.name} · ${before}`
    return () => void (document.title = before)
  }, [game.name])

  const contentOf = (path: string) => (path === ELSEWHERE ? elsewhere : work.get(path) ?? pages.get(path)?.content)
  const content = contentOf(open)!
  const readOnly = !canEdit || (pages.get(open)?.readOnly ?? true)
  const check = useCheck({ session, work, pages, path: open, elsewhere, text })
  // 還沒證明的目標不能引用，它們在主線任務裡
  const usable = useMemo(() => check && {
    ...check,
    result: { ...check.result, declarations: check.result.declarations.filter((declaration) => check.stateOf(declaration)?.kind !== 'unproved') },
  }, [check])

  const last = useLastCheck(check)
  const quest = useMemo(() => {
    const names = new Set(chapters.flatMap(({ quests }) => quests).filter(({ file }) => file === open).map(({ name }) => name))
    return last && line !== undefined ? questAt(last, open, line, names) : [...names][0]
  }, [last, open, line, chapters])

  const show = ({ path, ...target }: Location) => {
    if (path === ELSEWHERE) setElsewhere(check?.sources.get(ELSEWHERE) ?? elsewhere)
    else store.open(path)
    setOpen(path)
    setTarget(target)
    setLine(undefined)
    setReport(undefined)
    setChapterPath(chapterOf(path)?.path ?? chapter?.path)
  }
  /** 和 show 相同，但之後可以跳回現在的位置。 */
  const jump = (location: Location) => {
    if (location.path !== open || location.cursor !== cursor.current) setVisited([...visited, { path: open, cursor: cursor.current }])
    show(location)
  }
  const previous = visited.at(-1)
  const goBack = () => {
    if (!previous) return false
    setVisited(visited.slice(0, -1))
    show(previous)
    return true
  }
  const goToDefinition = (position: number) => {
    const found = check && findDefinition(check, open, position)
    if (!found) return false
    // 已經在定義上時不用跳
    if (found.path !== open || found.origin.from !== found.selection.from) jump({ path: found.path, cursor: found.selection.from })
    return true
  }
  const openLink = (path: string, anchor: string) => {
    const source = contentOf(path)
    if (source === undefined) return say({ title: text.missingFile(path) })
    const cursor = anchorPosition(path, source, anchor)
    // 其他檔案沒有這個位置時從頭開始，和瀏覽器相同
    if (path !== open || cursor !== undefined) jump({ path, cursor: cursor ?? 0 })
  }
  /** 編輯器裡的連結。預覽裡的由它自己處理。 */
  const followLink = (href: string) => {
    const found = resolveLink(open, href)
    if (found) openLink(found.path, found.anchor)
    // 地圖可能來自別人，不能打開 javascript: 之類的連結
    else if (/^https?:/i.test(href)) window.open(href, '_blank', 'noopener')
  }
  const openQuest = ({ name, file }: Quest) => {
    // 玩家可能已經刪掉它了，這時只打開檔案
    const range = findDeclaration(file, contentOf(file)!, name)
    jump({ path: file, ...(range && { cursor: range.from }) })
  }

  const edit = useCallback((content: string) => {
    store.edit(open, content)
    setReport(undefined)
  }, [store, open])

  const send = () => {
    if (readOnly) return
    // 可能還在等待檢查，所以用目前的內容再算一次
    const result = submit(session, open, content)
    if (countNew(result) === 0) return setReport(text.nothingToSubmit)
    const apply = () => {
      store.apply(result.session)
      setReport(describe(result))
      const after = countGoals(result.session)
      if (after.proved === total && proved !== total) say({ title: text.complete, help: text.completeHelp(total) })
    }
    if (result.waiting.length === 0) return apply()
    say({
      title: text.breaks(result.waiting.length),
      help: text.breaksHelp(result.waiting.join(', ')),
      accept: text.submit,
      isDanger: true,
      onAccept: apply,
    })
  }
  const describe = ({ accepted, replaced, restored }: SubmitResult) => (
    [text.submitted([...accepted, ...replaced].join(', ')), ...(restored.length === 0 ? [] : [text.restored(restored.join(', '))])].join(' · ')
  )

  const submitByKey = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.key !== 'Enter' || document.querySelector('dialog[open]')) return
    // CodeMirror 的 Ctrl+Enter 是新增一行，所以要比它先處理
    event.preventDefault()
    event.stopPropagation()
    send()
  })
  useEffect(() => {
    const handle = (event: KeyboardEvent) => submitByKey(event)
    window.addEventListener('keydown', handle, { capture: true })
    return () => window.removeEventListener('keydown', handle, { capture: true })
  }, [])

  const count = check ? countNew(check.submission) : 0
  return (
    <div className="vh-100 d-flex flex-column">
      <header className="d-flex align-items-center gap-3 px-3 py-2 border-bottom">
        <h1 className="game-title"><a href="#" title={text.toCover}>{text.title}</a></h1>
        <span className="text-truncate">{game.name}</span>
        <ProgressBar proved={proved} total={total} />
        <span className="me-auto" />
        {previous && (
          <button className="btn btn-sm btn-outline-secondary" onClick={goBack}
            title={`${text.backTo(previous.path)}${vim ? ' (Ctrl+O)' : ''}`}>{text.back}</button>
        )}
        {tools}
      </header>
      {!game.saved && <div className="alert alert-danger rounded-0 mb-0 py-2" role="alert">{text.notSaved}</div>}
      {!canEdit && <div className="alert alert-warning rounded-0 mb-0 py-2" role="status">{text.openElsewhere}</div>}
      {chapter && <Quests chapters={chapters} chapter={chapter} current={quest} onChapter={setChapterPath} onOpen={openQuest} />}

      <div className="d-flex flex-grow-1 overflow-hidden">
        <nav className="sidebar border-end overflow-auto p-2" aria-label={text.files}>
          <Contents items={outline} current={open} counts={counts} onOpen={(path) => show({ path })} />
        </nav>

        <main className="pane d-flex flex-column">
          <div className="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
            <span className="text-truncate font-monospace small" title={open}>{open.slice(open.lastIndexOf('/') + 1)}</span>
            {readOnly && <span className="badge text-bg-secondary">{text.readOnly}</span>}
            <span className="me-auto" />
            {!readOnly && (
              <button className="btn btn-sm btn-primary text-nowrap" disabled={check !== undefined && count === 0} title={text.submitHelp} onClick={send}>
                {text.submit}{count !== 0 && ` ${count}`}
              </button>
            )}
          </div>
          <div className="flex-grow-1 overflow-hidden">
            <Editor key={open} ref={editor} path={open} project={game.id} content={content} check={check} diagnostics={check?.result.diagnostics ?? []}
              target={target} dark={dark} vimEnabled={vim} readOnly={readOnly} onChange={edit} goToDefinition={goToDefinition}
              followLink={followLink} goBack={goBack} onCursor={(position, line) => {
                cursor.current = position
                setLine(line)
              }} />
          </div>
          <footer className="d-flex gap-3 px-3 py-1 border-top small">
            <Status check={check} report={report} />
            {!readOnly && isMarkdown(open) && (
              <button className="btn btn-sm btn-link p-0 border-0 ms-auto text-decoration-none text-nowrap" title="Alt+Enter"
                onClick={() => editor.current?.insertBlock()}>{text.newBlock}</button>
            )}
          </footer>
        </main>

        <div className="pane border-start d-flex flex-column">
          <section className="preview-pane p-3" aria-label={text.preview}>
            <Preview key={open} check={check} path={open} line={line} dark={dark} onOpen={openLink} />
          </section>
          <DeclarationList check={usable} file={open} isOpen={list === '1'} onToggle={(isOpen) => setList(isOpen ? '1' : '0')}
            onOpen={(path, cursor) => jump({ path, cursor })} />
        </div>
      </div>
    </div>
  )
}

function findNext(chapters: readonly Pick<Chapter, 'quests'>[]): Quest | undefined {
  return chapters.flatMap(({ quests }) => quests).find(({ state }) => state !== 'proved')
}

/** 游標所在的目標，或它前面最近的一個。都沒有時是第一個。 */
function questAt({ sources, result }: Check, file: string, line: number, names: ReadonlySet<string>): string | undefined {
  const locate = lineLocator(sources.get(file) ?? '')
  const quests = result.declarations.filter((declaration) => declaration.file === file && names.has(declaration.name ?? ''))
  return (quests.findLast(({ range }) => locate(range.from).line <= line) ?? quests[0])?.name
}

/** 提交後 environment 會多出或換掉幾個。 */
function countNew({ accepted, replaced }: SubmitResult): number {
  return accepted.length + replaced.length
}

/** 目前的檔案提交的話會怎樣。剛提交完時是結果。 */
function Status({ check, report }: { check: GameCheck | undefined; report: string | undefined }) {
  const text = useText()
  const parts: { tone: string; shown: string }[] = []
  if (check) {
    const { submission, result } = check
    const errors = result.diagnostics.length
    const ready = countNew(submission)
    const unwritten = submission.unwritten.length
    if (errors !== 0) parts.push({ tone: 'text-danger', shown: `✗ ${text.errors(errors)}` })
    if (ready !== 0) parts.push({ tone: 'text-primary', shown: `✓ ${text.ready(ready)}` })
    if (unwritten !== 0) parts.push({ tone: 'text-body-secondary', shown: `○ ${text.unwritten(unwritten)}` })
    if (parts.length === 0 && submission.skipped.length !== 0) parts.push({ tone: 'text-success', shown: `✓ ${text.allAdded}` })
  }
  return (
    <div className="d-flex gap-3 text-nowrap overflow-hidden" role="status">
      {report !== undefined && <span className="text-truncate" title={report}>{report}</span>}
      {check ? parts.map(({ tone, shown }) => <span key={tone} className={tone}>{shown}</span>) : <span className="text-body-secondary">{text.checking}</span>}
    </div>
  )
}
