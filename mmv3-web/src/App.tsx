import DeclarationList from 'mmv3-ui/DeclarationList.tsx'
import Editor, { type EditorHandle } from 'mmv3-ui/Editor.tsx'
import { lockKeyboard, useKeyboardLock } from 'mmv3-ui/keyboardLock.ts'
import { anchorPosition, resolveLink } from 'mmv3-ui/markdown.ts'
import MessageBox, { type Message } from 'mmv3-ui/MessageBox.tsx'
import { isMarkdown } from 'mmv3-ui/path.ts'
import Preview from 'mmv3-ui/Preview.tsx'
import Settings from 'mmv3-ui/Settings.tsx'
import { LanguageContext, useLanguage } from 'mmv3-ui/text.ts'
import { useDarkMode } from 'mmv3-ui/theme.ts'
import { findDefinition, type Check } from 'mmv3-view'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCheck } from './check.ts'
import {
  createFile, deleteFiles, FileError, isInside, mergeFiles, moveFiles, movePath, setStart, SETTINGS, startOf, toFilePath, toFolderPath, toNewPath, toTree,
} from './files.ts'
import FileTree from './FileTree.tsx'
import { texts, useText } from './i18n.ts'
import { updateProject, useProject, useSetting } from './store.ts'
import { fromZip, toZip } from './zip.ts'

/** 打開一個檔案時，編輯器的游標要停在哪裡。預覽會跟著捲動。 */
interface Location {
  path: string
  cursor?: number             // 沒有寫時是上次離開的位置
}

export default function App() {
  const { files, start: savedStart, saved } = useProject()
  const start = startOf(files, savedStart)
  const [open, setOpen] = useSetting('open', 'ch1/inference.mmv3.md')
  const [target, setTarget] = useState<Omit<Location, 'path'>>({})
  const [visited, setVisited] = useState<Location[]>([])      // 每次跳走之前的位置，最近的在最後
  const cursor = useRef(0)
  const [line, setLine] = useState<number>()                  // 游標在第幾行。剛打開檔案，還不知道時是 undefined
  const editor = useRef<EditorHandle>(null)
  const [languageSetting, setLanguage] = useSetting('language', 'en')
  const language = useLanguage(languageSetting)
  const text = texts[language]
  const [theme, setTheme] = useSetting('theme', 'system')
  const dark = useDarkMode(theme)
  const [vim, setVim] = useSetting('vim', '1')
  const [lockCtrlW, setLockCtrlW] = useSetting('lock-ctrl-w', '0')
  const [list, setList] = useSetting('list', '1')
  const zipInput = useRef<HTMLInputElement>(null)
  const settings = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState<Message>()

  const lockWanted = vim === '1' && lockCtrlW === '1'
  const locked = useKeyboardLock(lockWanted)
  const lock = async () => {
    if (await lockKeyboard()) return
    setLockCtrlW('0')
    setMessage({ title: text.cannotLock })
  }

  useEffect(() => {
    const toggleSettings = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.key !== ',') return
      event.preventDefault()
      if (settings.current?.open) settings.current.close()
      else settings.current?.showModal()
    }
    window.addEventListener('keydown', toggleSettings)
    return () => window.removeEventListener('keydown', toggleSettings)
  }, [])

  const tree = useMemo(() => toTree(files.keys()), [files])
  const content = files.get(open)
  const current = content === undefined ? undefined : open
  const check = useCheck(files, start, current)
  const diagnostics = useMemo(() => check?.result.diagnostics.filter(({ file }) => file === current) ?? [], [check, current])
  const errors = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { file } of check?.result.diagnostics ?? []) counts.set(file, (counts.get(file) ?? 0) + 1)
    return counts
  }, [check])

  const show = ({ path, ...target }: Location) => {
    setOpen(path)
    setTarget(target)
    setLine(undefined)
  }
  /** 和 show 相同，但之後可以跳回現在的位置。 */
  const jump = (location: Location) => {
    const isSame = location.path === current && location.cursor === cursor.current
    if (current !== undefined && !isSame) setVisited([...visited, { path: current, cursor: cursor.current }])
    show(location)
  }
  const previous = visited.findLastIndex(({ path }) => files.has(path))     // 略過已經刪除的檔案
  const goBack = () => {
    if (previous === -1) return false
    setVisited(visited.slice(0, previous))
    show(visited[previous])
    return true
  }
  const goToDefinition = (position: number) => {
    const found = check && current !== undefined && findDefinition(check, current, position)
    if (!found) return false
    // 已經在定義上時不用跳
    if (found.path !== current || found.origin.from !== found.selection.from) jump({ path: found.path, cursor: found.selection.from })
    return true
  }
  const openLink = (path: string, anchor: string) => {
    const source = files.get(path)
    if (source === undefined) return setMessage({ title: text.missingFile(path) })
    const cursor = anchorPosition(path, source, anchor)
    // 其他檔案沒有這個位置時從頭開始，和瀏覽器相同
    if (path !== current || cursor !== undefined) jump({ path, cursor: cursor ?? 0 })
  }
  /** 編輯器裡的連結。預覽裡的由它自己處理。 */
  const followLink = (href: string) => {
    const found = resolveLink(open, href)
    if (found) openLink(found.path, found.anchor)
    // 檔案可能來自別人的 ZIP，不能打開 javascript: 之類的連結
    else if (/^https?:/i.test(href)) window.open(href, '_blank', 'noopener')
  }

  const edit = useCallback(
    (content: string) => updateProject(({ files }) => ({ files: new Map(files).set(open, content) })),
    [open],
  )

  /** 使用者可以修正時，讓 MessageBox 顯示原因。 */
  const explain = (run: (input: string) => void) => (input: string) => {
    try {
      run(input)
    } catch (error) {
      if (!(error instanceof FileError)) throw error
      return error.describe(text)
    }
  }

  const create = (folder: string) => setMessage({
    title: text.newFile,
    help: text.newFileHelp,
    path: folder && `${folder}/`,
    accept: text.create,
    onAccept: explain((input) => {
      const path = toFilePath(input)
      updateProject(({ files }) => ({ files: createFile(files, path) }))
      show({ path })
    }),
  })

  const rename = (from: string, isFolder: boolean) => setMessage({
    title: text.rename,
    help: text.renameHelp,
    path: from,
    accept: text.apply,
    onAccept: explain((input) => {
      const to = isFolder ? toFolderPath(input) : toNewPath(from, input)
      updateProject(({ files, start }) => ({ files: moveFiles(files, from, to), start: start && movePath(start, from, to) }))
      show({ path: movePath(open, from, to) })
    }),
  })

  const remove = (target: string, isFolder: boolean) => {
    const count = [...files.keys()].filter((path) => isInside(path, target)).length
    setMessage({
      title: isFolder ? text.removeFolder(target, count) : text.removeFile(target),
      help: text.removeHelp,
      accept: text.remove,
      isDanger: true,
      onAccept: () => updateProject(({ files, start }) => ({
        files: deleteFiles(files, target),
        start: start && isInside(start, target) ? undefined : start,
      })),
    })
  }

  /** 起點寫進設定檔。已經是起點時打開設定檔；它是以前存在瀏覽器裡的起點時，則是取消。 */
  const toggleStart = (path: string) => {
    if (path === start) {
      if (files.has(SETTINGS)) show({ path: SETTINGS })
      else updateProject(() => ({ start: undefined }))
      return
    }
    try {
      updateProject(({ files }) => ({ files: setStart(files, path), start: undefined }))
    } catch (error) {
      if (!(error instanceof FileError)) throw error
      setMessage({ title: text.entryNotSet, help: error.describe(text) })
    }
  }

  const exportZip = () => {
    const url = URL.createObjectURL(new Blob([toZip(files)], { type: 'application/zip' }))
    Object.assign(document.createElement('a'), { href: url, download: 'mmv3.zip' }).click()
    URL.revokeObjectURL(url)
  }

  const importZip = async (file: File) => {
    try {
      const added = fromZip(new Uint8Array(await file.arrayBuffer()))
      mergeFiles(files, added)          // 不能合併時先說明，不用再問是否取代
      // 等待回答時，其他分頁可能會修改檔案，所以要和當時的內容合併
      const merge = () => updateProject(({ files }) => ({ files: mergeFiles(files, added) }))
      const replaced = [...added].filter(([path, content]) => files.has(path) && files.get(path) !== content)
      if (replaced.length === 0) return merge()
      setMessage({
        title: text.replaceFiles(replaced.length),
        help: `${text.replaceHelp}\n${replaced.slice(0, 10).map(([path]) => path).join('\n')}${replaced.length > 10 ? '\n…' : ''}`,
        accept: text.replace,
        isDanger: true,
        onAccept: merge,
      })
    } catch (error) {
      if (!(error instanceof FileError)) throw error
      setMessage({ title: text.notImported, help: error.describe(text) })
    }
  }

  return (
    <LanguageContext value={language}>
      <div className="vh-100 d-flex flex-column">
        <header className="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
          <h1 className="h5 mb-0">mmv3 playground</h1>
          {previous !== -1 && (
            <button className="btn btn-sm btn-outline-secondary" onClick={goBack}
              title={`${text.backTo(visited[previous].path)}${vim === '1' ? ' (Ctrl+O)' : ''}`}>{text.back}</button>
          )}
          <span className="me-auto" />
          {lockWanted && !locked && (
            <button className="btn btn-sm btn-warning" title={text.notLockedHelp} onClick={() => void lock()}>
              {text.notLocked}
            </button>
          )}
          <button className="btn btn-sm btn-outline-secondary" onClick={() => zipInput.current?.click()}>{text.importZip}</button>
          <button className="btn btn-sm btn-outline-secondary" onClick={exportZip} disabled={files.size === 0}>{text.exportZip}</button>
          <button className="btn btn-sm btn-outline-secondary" title="Ctrl+," onClick={() => settings.current?.showModal()}>⚙ {text.settings}</button>
          <input ref={zipInput} type="file" accept=".zip" hidden onChange={({ target }) => {
            if (target.files?.[0]) void importZip(target.files[0])
            target.value = ''   // 才能再選一次同一個檔案
          }} />
        </header>
        <Settings ref={settings} language={languageSetting} theme={theme} vimMode={vim === '1'} lockCtrlW={lockCtrlW === '1'}
          onLanguage={setLanguage}
          onTheme={setTheme}
          onVimMode={(enabled) => setVim(enabled ? '1' : '0')}
          onLockCtrlW={(enabled) => {
            setLockCtrlW(enabled ? '1' : '0')
            if (enabled) void lock()
          }} />
        {message && <MessageBox {...message} onClose={() => setMessage(undefined)} />}

        {!saved && (
          <div className="alert alert-danger rounded-0 mb-0 py-2" role="alert">
            {text.notSaved}
          </div>
        )}

        <div className="d-flex flex-grow-1 overflow-hidden">
          <nav className="sidebar border-end overflow-auto p-2" aria-label={text.files}>
            <button className="btn btn-sm btn-primary w-100 mb-2" onClick={() => create('')}>+ {text.newFile}</button>
            <FileTree folder={tree} current={current} start={start} hasSettings={files.has(SETTINGS)} errors={errors}
              onOpen={(path) => show({ path })} onCreate={create} onRename={rename} onDelete={remove}
              onStart={toggleStart} />
          </nav>

          <main className="pane d-flex flex-column">
            {current === undefined || content === undefined ? (
              <p className="m-auto text-body-secondary">{text.noFileOpen}</p>
            ) : (
              <>
                <div className="flex-grow-1 overflow-hidden">
                  <Editor key={current} ref={editor} path={current} content={content} check={check} diagnostics={diagnostics} target={target}
                    dark={dark} vimEnabled={vim === '1'} onChange={edit} goToDefinition={goToDefinition}
                    followLink={followLink} goBack={goBack} onCursor={(position, line) => {
                      cursor.current = position
                      setLine(line)
                    }} />
                </div>
                <footer className="d-flex gap-3 px-3 py-1 border-top small">
                  <Status check={check} start={start} count={diagnostics.length} />
                  {isMarkdown(current) && (
                    <button className="btn btn-sm btn-link p-0 border-0 ms-auto text-decoration-none text-nowrap" title="Alt+Enter"
                      onClick={() => editor.current?.insertBlock()}>{text.newBlock}</button>
                  )}
                </footer>
              </>
            )}
          </main>

          {current !== undefined && (
            <div className="pane border-start d-flex flex-column">
              <section className="preview-pane p-3" aria-label={text.preview}>
                <Preview key={current} check={check} path={current} line={line} dark={dark} onOpen={openLink} />
              </section>
              <DeclarationList check={check} file={current} isOpen={list === '1'} onToggle={(isOpen) => setList(isOpen ? '1' : '0')}
                onOpen={(path, cursor) => jump({ path, cursor })} />
            </div>
          )}
        </div>
      </div>
    </LanguageContext>
  )
}

function Status({ check, start, count }: { check: Check | undefined; start: string | undefined; count: number }) {
  const text = useText()
  return (
    <div className="d-flex gap-3" role="status">
      {!check ? <span className="text-body-secondary">{text.checking}</span> : (
        <>
          {check.result.ok
            ? <span className="text-success text-nowrap">✓ {text.noErrors}</span>
            : <span className="text-danger text-nowrap">✗ {text.errors(check.result.diagnostics.length, count)}</span>}
          <span className="text-body-secondary">
            {text.checkedFrom(check.entry)}{start !== undefined && check.entry !== start && text.unusedEntry(start)}
          </span>
        </>
      )}
    </div>
  )
}
