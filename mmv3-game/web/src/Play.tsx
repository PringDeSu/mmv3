import { useLastCheck } from 'mmv3-ui/check.ts'
import DeclarationList from 'mmv3-ui/DeclarationList.tsx'
import Editor, { type EditorHandle } from 'mmv3-ui/Editor.tsx'
import { anchorPosition, resolveLink } from 'mmv3-ui/markdown.ts'
import { isMarkdown, splitExtension } from 'mmv3-ui/path.ts'
import Preview from 'mmv3-ui/Preview.tsx'
import { findDefinition, lineLocator, type Check } from 'mmv3-view'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ELSEWHERE, findDeclaration, remove, submit, type SubmitResult } from '../../src/index.ts'
import { desktop } from './desktop.ts'
import { UserError } from './errors.ts'
import { countGoals, placeOf, toPages, type GameStore, type Outside, type Step } from './game.ts'
import type { PageProps } from './GamePage.tsx'
import { useText, type Text } from './i18n.ts'
import { countByFile, firstPage, toChapters, toOutline, type Chapter, type Quest } from './outline.ts'
import { checkUnused, isOwn, listOwn, ownName, toOwnPath } from './ownFiles.ts'
import ProgressBar from './ProgressBar.tsx'
import Quests from './Quests.tsx'
import { useSetting } from './settings.ts'
import Sidebar, { Action } from './Sidebar.tsx'
import { useCheck, type GameCheck } from './useCheck.ts'

/** 打開一個檔案時，編輯器的游標要停在哪裡。預覽會跟著捲動。 */
interface Location {
  path: string
  cursor?: number             // 沒有寫時是上次離開的位置
  content?: string            // path 是 ELSEWHERE 時的內容，沒有寫時由預覽提供
}

/** 遊戲的主畫面。 */
export default function Play({ store, tools, dark, vim, say }: PageProps & { store: GameStore }) {
  const text = useText()
  const game = useSyncExternalStore(store.subscribe, store.get)
  const { session, work, past, canEdit } = game
  const { map } = session

  const pages = useMemo(() => toPages(session), [session])
  const outline = useMemo(() => toOutline(map), [map])
  const chapters = useMemo(() => toChapters(session), [session])
  const counts = useMemo(() => countByFile(session), [session])
  const { proved, total } = useMemo(() => countGoals(session), [session])

  const [elsewhere, setElsewhere] = useState('')              // 找不到檔案的宣告，每次打開時決定
  const contentOf = (path: string) => (path === ELSEWHERE ? elsewhere : work.get(path) ?? pages.get(path)?.content)
  const [chosen, setChosen] = useState(store.lastOpen)
  // 第一次打開時，從第一個還沒證明的目標開始。檔案刪除之後也是
  const hasChosen = chosen !== undefined && contentOf(chosen) !== undefined
  const open = hasChosen ? chosen : findNext(chapters)?.file ?? firstPage(map)
  // 要記住，否則證明之後會自己跳到下一個
  if (!hasChosen) setChosen(open)
  const own = useMemo(() => listOwn(work.keys()), [work])
  const pending = useMemo(() => session.pending.map(({ name }) => name), [session])
  const accepted = useMemo(() => new Set(session.accepted.map(({ name }) => name)), [session])
  const [target, setTarget] = useState<{ cursor?: number }>({})
  const [visited, setVisited] = useState<Location[]>([])      // 每次跳走之前的位置，最近的在最後
  const [line, setLine] = useState<number>()                  // 游標在第幾行。剛打開檔案，還不知道時是 undefined
  // 剛才提交的結果。存檔重新載入之後就不適用了
  const [said, setSaid] = useState<{ store: GameStore; report: string | undefined }>()
  const report = said?.store === store ? said.report : undefined
  const setReport = useCallback((report: string | undefined) => setSaid({ store, report }), [store])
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

  const content = contentOf(open)!
  const readOnly = !canEdit || open === ELSEWHERE || pages.get(open)?.readOnly === true
  // 和還沒改過時相同的話，重新開始不會改變任何東西
  const canRestart = !readOnly && !isOwn(open) && content !== pages.get(open)!.content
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

  const show = ({ path, cursor, content }: Location) => {
    if (path === ELSEWHERE) setElsewhere(content ?? check?.sources.get(ELSEWHERE) ?? elsewhere)
    else store.open(path)
    setChosen(path)
    setTarget({ cursor })
    setLine(undefined)
    setReport(undefined)
    setChapterPath(chapterOf(path)?.path ?? chapter?.path)
  }
  /** 和 show 相同，但之後可以跳回現在的位置。 */
  const jump = (location: Location) => {
    if (location.path !== open || location.cursor !== cursor.current) {
      setVisited([...visited, { path: open, cursor: cursor.current, ...(open === ELSEWHERE && { content: elsewhere }) }])
    }
    show(location)
  }
  const previousIndex = visited.findLastIndex(({ path }) => contentOf(path) !== undefined)     // 略過已經刪除的檔案
  const previous = visited[previousIndex]
  const goBack = () => {
    if (!previous) return false
    setVisited(visited.slice(0, previousIndex))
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
  const openLink = (target: string, anchor: string) => {
    const sourceOf = (path: string) => check?.sources.get(path) ?? contentOf(path)
    // 連結的路徑不會以 / 開頭，見 mmv3-ui 的 resolveLink
    const path = sourceOf(target) === undefined ? `/${target}` : target
    const source = sourceOf(path)
    if (source === undefined) return say({ title: text.missingFile(target) })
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
  /** 不再成立的宣告。找不到在哪個檔案時，直接顯示它的內容。 */
  const openPending = (name: string) => {
    const file = map.theorems.get(name)?.file
    for (const path of [...(file === undefined ? [] : [file]), ...work.keys()]) {
      const range = findDeclaration(path, contentOf(path)!, name)
      if (range) return jump({ path, cursor: range.from })
    }
    jump({ path: ELSEWHERE, cursor: 0, content: `${session.pending.find((entry) => entry.name === name)!.source}\n` })
  }

  const edit = useCallback((content: string) => {
    store.edit(open, content)
    setReport(undefined)
  }, [store, open, setReport])

  const send = () => {
    if (readOnly) return
    // 可能還在等待檢查，所以用目前的內容再算一次
    const result = submit(session, open, content)
    if (countNew(result) === 0) return setReport(text.nothingToSubmit)
    const apply = () => setReport(accept(result))
    if (result.waiting.length === 0) return apply()
    say({
      title: text.breaks(result.waiting.length),
      help: text.breaksHelp(result.waiting.join(', ')),
      accept: text.submit,
      isDanger: true,
      onAccept: apply,
    })
  }
  /** 套用提交的結果，回傳給玩家看的說明。 */
  const accept = ({ session, accepted, replaced, restored }: SubmitResult): string => {
    const names = [...accepted, ...replaced]
    const [before, after] = [countGoals(store.get().session), countGoals(session)]
    store.apply(session, { kind: 'submit', names })
    if (after.proved === after.total && before.proved !== before.total) say({ title: text.complete, help: text.completeHelp(after.total) })
    return [text.submitted(names.join(', ')), ...(restored.length === 0 ? [] : [text.restored(restored.join(', '))])].join(' · ')
  }

  /** 在其他編輯器存檔就是提交，因為那裡沒有按鈕。需要玩家同意的留給這裡的按鈕。 */
  const receive = useEffectEvent((files: readonly Outside[]) => {
    const { path, position } = files.at(-1)!
    if (path === open) setTarget({ cursor: position })
    else jump({ path, cursor: position })
    // 對話框裡的決定是根據現在的 environment
    if (document.querySelector('dialog[open]')) return
    const reports = files.flatMap(({ path, content }) => {
      const result = submit(store.get().session, path, content)
      if (countNew(result) === 0) return []
      return result.waiting.length === 0 ? accept(result) : text.notSubmitted(result.waiting.join(', '))
    })
    setReport(reports.length === 0 ? undefined : reports.join(' · '))
  })
  useEffect(() => store.onOutside((files) => receive(files)), [store])
  const openOutside = async () => {
    // 還沒改過的只在畫面上
    if (!work.has(open)) store.edit(open, content)
    await store.settled()
    const lines = content.slice(0, cursor.current).split('\n')
    await desktop!.show(game.id, placeOf(open), [lines.length, lines.at(-1)!.length + 1])
  }

  const undo = () => {
    const step = store.undo()
    if (step) setReport(text.undone(step.names.join(', ')))
  }
  const removeName = (name: string) => {
    const result = remove(session, name)
    if (result.ok) {
      store.apply(result.session, { kind: 'remove', names: [name] })
      setReport(text.removed(name))
    } else if (result.reason === 'used') say({ title: text.stillUsed(name), help: text.stillUsedHelp(result.names.join(', ')) })
  }

  const createFile = () => say({
    title: text.newFile,
    help: text.newFileHelp,
    path: '',
    accept: text.create,
    onAccept: (input) => explain(() => {
      const path = toOwnPath(input)
      checkUnused(path, listOwn(work.keys()))
      store.edit(path, '')
      show({ path })
    }, text),
  })
  const renameFile = (from: string) => say({
    title: text.rename,
    path: from.slice(from.indexOf('/', 1) + 1),
    accept: text.apply,
    onAccept: (input) => explain(() => {
      // 沒有寫副檔名時維持原本的格式，否則 Markdown 會變成都是錯誤
      const to = toOwnPath(input, splitExtension(from)[1])
      if (to === from) return
      checkUnused(to, listOwn(work.keys()).filter((path) => path !== from))
      store.changeFiles(new Map([[from, undefined], [to, work.get(from)!]]))
      if (from === open) show({ path: to })
    }, text),
  })
  const deleteFile = (path: string) => say({
    title: text.removeFile(ownName(path)),
    help: text.removeFileHelp,
    accept: text.remove,
    isDanger: true,
    onAccept: () => {
      store.changeFiles(new Map([[path, undefined]]))
      if (path === open) show({ path: findNext(chapters)?.file ?? firstPage(map) })
    },
  })
  const restart = () => say({
    title: text.restartFile(open.slice(open.lastIndexOf('/') + 1)),
    help: text.restartHelp,
    accept: text.restart,
    isDanger: true,
    onAccept: () => {
      store.changeFiles(new Map([[open, undefined]]))
      setReport(undefined)
    },
  })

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
        {past.length !== 0 && canEdit && (
          <button className="btn btn-sm btn-outline-secondary" title={describeUndo(past.at(-1)!, text)} onClick={undo}>↶ {text.undo}</button>
        )}
        <span className="me-auto" />
        {previous && (
          <button className="btn btn-sm btn-outline-secondary" onClick={goBack}
            title={`${text.backTo(toShown(previous.path))}${vim ? ' (Ctrl+O)' : ''}`}>{text.back}</button>
        )}
        {tools}
      </header>
      {!game.saved && <div className="alert alert-danger rounded-0 mb-0 py-2" role="alert">{text.notSaved}</div>}
      {!canEdit && <div className="alert alert-warning rounded-0 mb-0 py-2" role="status">{text.openElsewhere}</div>}
      {chapter && <Quests chapters={chapters} chapter={chapter} current={quest} onChapter={setChapterPath} onOpen={openQuest} />}

      <div className="d-flex flex-grow-1 overflow-hidden">
        <Sidebar outline={outline} counts={counts} own={own} pending={pending} current={open} canEdit={canEdit}
          onOpen={(path) => show({ path })} onCreate={createFile} onRename={renameFile} onDelete={deleteFile}
          onPending={openPending} onDropPending={removeName} />

        <main className="pane d-flex flex-column">
          <div className="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
            <span className="text-truncate font-monospace small" title={toShown(open)}>{open.slice(open.lastIndexOf('/') + 1)}</span>
            {readOnly && <span className="badge text-bg-secondary">{text.readOnly}</span>}
            <span className="me-auto" />
            {desktop && !readOnly && <Action icon="↗" label={text.openOutside} onClick={() => void openOutside()} />}
            {canRestart && <button className="btn btn-sm btn-outline-secondary text-nowrap" onClick={restart}>{text.restart}</button>}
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
            onOpen={(path, cursor) => jump({ path, cursor })}
            action={canEdit ? (declaration) => (
              accepted.has(declaration.name!) && check?.stateOf(declaration)?.kind === 'accepted' && (
                <Action icon="×" label={text.removeFrom(declaration.name!)} onClick={() => removeName(declaration.name!)} />
              )
            ) : undefined} />
        </div>
      </div>
    </div>
  )
}

/** 不在地圖裡的檔案以 / 開頭，那只是用來和地圖的區分。 */
function toShown(path: string): string {
  return path.replace(/^\//, '')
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

/** 使用者可以修正時，讓 MessageBox 顯示原因。 */
function explain(run: () => void, text: Text): string | undefined {
  try {
    run()
    return undefined
  } catch (error) {
    if (!(error instanceof UserError)) throw error
    return error.describe(text)
  }
}

function describeUndo({ kind, names }: Step, text: Text): string {
  return (kind === 'submit' ? text.undoSubmit : text.undoRemove)(names.join(', '))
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
