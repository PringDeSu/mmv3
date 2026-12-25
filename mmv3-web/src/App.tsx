import { findDefinition, type Check } from 'mmv3-view'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCheck } from './check.ts'
import DeclarationList from './DeclarationList.tsx'
import Editor, { type EditorHandle } from './Editor.tsx'
import {
  createFile, deleteFiles, FileError, isInside, isMarkdown, mergeFiles, moveFiles, movePath, splitExtension, toFilePath, toFolderPath, toTree,
} from './files.ts'
import FileTree from './FileTree.tsx'
import { lockKeyboard, useKeyboardLock } from './keyboardLock.ts'
import { anchorPosition, resolveLink } from './markdown.ts'
import MessageBox, { type Message } from './MessageBox.tsx'
import Preview from './Preview.tsx'
import Settings from './Settings.tsx'
import { updateProject, useProject, useSetting } from './store.ts'
import { useDarkMode } from './theme.ts'
import { fromZip, toZip } from './zip.ts'

/** 打開一個檔案時，編輯器的游標要停在哪裡。預覽會跟著捲動。 */
interface Location {
  path: string
  cursor?: number             // 沒有寫時是上次離開的位置
}

export default function App() {
  const { files, start, saved } = useProject()
  const [open, setOpen] = useSetting('open', 'ch1/inference.mmv3.md')
  const [target, setTarget] = useState<Omit<Location, 'path'>>({})
  const [visited, setVisited] = useState<Location[]>([])      // 每次跳走之前的位置，最近的在最後
  const cursor = useRef(0)
  const [line, setLine] = useState<number>()                  // 游標在第幾行。剛打開檔案，還不知道時是 undefined
  const editor = useRef<EditorHandle>(null)
  const [theme, setTheme] = useSetting('theme', 'system')
  const dark = useDarkMode(theme)
  const [vim, setVim] = useSetting('vim', '1')
  const [lockCtrlW, setLockCtrlW] = useSetting('lock-ctrl-w', '0')
  const zipInput = useRef<HTMLInputElement>(null)
  const settings = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState<Message>()

  const lockWanted = vim === '1' && lockCtrlW === '1'
  const locked = useKeyboardLock(lockWanted)
  const lock = async () => {
    if (await lockKeyboard()) return
    setLockCtrlW('0')
    setMessage({ title: '這個瀏覽器無法鎖定 Ctrl+W' })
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
    if (source === undefined) return setMessage({ title: `沒有「${path}」這個檔案` })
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

  const create = (folder: string) => setMessage({
    title: '新增檔案',
    text: '輸入路徑，例如 ch1/a1i。沒有寫副檔名時是 .mmv3.md。',
    path: folder && `${folder}/`,
    accept: '新增',
    onAccept: (input) => {
      const path = toFilePath(input)
      updateProject(({ files }) => ({ files: createFile(files, path) }))
      show({ path })
    },
  })

  const rename = (from: string, isFolder: boolean) => setMessage({
    title: '改名或移動',
    text: '其他檔案的 include 和 import 不會跟著修改。',
    path: from,
    accept: '確定',
    onAccept: (input) => {
      // 沒有寫副檔名時維持原本的格式。.mmv3 變成 Markdown 的話，內容就不會檢查了
      const to = isFolder ? toFolderPath(input) : toFilePath(input, splitExtension(from)[1])
      updateProject(({ files, start }) => ({ files: moveFiles(files, from, to), start: start && movePath(start, from, to) }))
      show({ path: movePath(open, from, to) })
    },
  })

  const remove = (target: string, isFolder: boolean) => {
    const count = [...files.keys()].filter((path) => isInside(path, target)).length
    setMessage({
      title: isFolder ? `刪除資料夾「${target}」和裡面的 ${count} 個檔案？` : `刪除「${target}」？`,
      text: '刪除後無法復原。',
      accept: '刪除',
      isDanger: true,
      onAccept: () => updateProject(({ files, start }) => ({
        files: deleteFiles(files, target),
        start: start && isInside(start, target) ? undefined : start,
      })),
    })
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
        title: `取代 ${replaced.length} 個檔案？`,
        text: `這些檔案的內容會換成 ZIP 裡的：\n${replaced.slice(0, 10).map(([path]) => path).join('\n')}${replaced.length > 10 ? '\n…' : ''}`,
        accept: '取代',
        isDanger: true,
        onAccept: merge,
      })
    } catch (error) {
      if (!(error instanceof FileError)) throw error
      setMessage({ title: '沒有匯入任何檔案', text: error.message })
    }
  }

  return (
    <div className="vh-100 d-flex flex-column">
      <header className="d-flex align-items-center gap-2 px-3 py-2 border-bottom">
        <h1 className="h5 mb-0">mmv3 playground</h1>
        {previous !== -1 && (
          <button className="btn btn-sm btn-outline-secondary" onClick={goBack}
            title={`回到 ${visited[previous].path}${vim === '1' ? '（Ctrl+O）' : ''}`}>← 返回</button>
        )}
        <span className="me-auto" />
        {lockWanted && !locked && (
          <button className="btn btn-sm btn-warning" title="不在全螢幕時，Ctrl+W 會關閉分頁" onClick={() => void lock()}>
            Ctrl+W 還沒鎖定，按這裡進入全螢幕
          </button>
        )}
        <button className="btn btn-sm btn-outline-secondary" onClick={() => zipInput.current?.click()}>匯入 ZIP</button>
        <button className="btn btn-sm btn-outline-secondary" onClick={exportZip} disabled={files.size === 0}>匯出 ZIP</button>
        <button className="btn btn-sm btn-outline-secondary" title="Ctrl+," onClick={() => settings.current?.showModal()}>⚙ 設定</button>
        <input ref={zipInput} type="file" accept=".zip" hidden onChange={({ target }) => {
          if (target.files?.[0]) void importZip(target.files[0])
          target.value = ''   // 才能再選一次同一個檔案
        }} />
      </header>
      <Settings ref={settings} theme={theme} vimMode={vim === '1'} lockCtrlW={lockCtrlW === '1'}
        onTheme={setTheme}
        onVimMode={(enabled) => setVim(enabled ? '1' : '0')}
        onLockCtrlW={(enabled) => {
          setLockCtrlW(enabled ? '1' : '0')
          if (enabled) void lock()
        }} />
      {message && <MessageBox {...message} onClose={() => setMessage(undefined)} />}

      {!saved && (
        <div className="alert alert-danger rounded-0 mb-0 py-2" role="alert">
          最新的修改存不進瀏覽器（空間不足，或瀏覽器不允許儲存），關閉分頁後會消失。請先匯出 ZIP。
        </div>
      )}

      <div className="d-flex flex-grow-1 overflow-hidden">
        <nav className="sidebar border-end overflow-auto p-2" aria-label="檔案">
          <button className="btn btn-sm btn-primary w-100 mb-2" onClick={() => create('')}>+ 新增檔案</button>
          <FileTree folder={tree} current={current} start={start} errors={errors}
            onOpen={(path) => show({ path })} onCreate={create} onRename={rename} onDelete={remove}
            onStart={(start) => updateProject(() => ({ start }))} />
        </nav>

        <main className="pane d-flex flex-column">
          {current === undefined || content === undefined ? (
            <p className="m-auto text-body-secondary">從左邊選擇或新增檔案</p>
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
                    onClick={() => editor.current?.insertBlock()}>+ mmv3 區塊</button>
                )}
              </footer>
            </>
          )}
        </main>

        {current !== undefined && (
          <div className="pane border-start d-flex flex-column">
            <section className="preview-pane p-3" aria-label="預覽">
              <Preview key={current} check={check} path={current} line={line} dark={dark} onOpen={openLink} />
            </section>
            <DeclarationList check={check} file={current} onOpen={(path, cursor) => jump({ path, cursor })} />
          </div>
        )}
      </div>
    </div>
  )
}

function Status({ check, start, count }: { check: Check | undefined; start: string | undefined; count: number }) {
  const total = check?.result.diagnostics.length
  return (
    <div className="d-flex gap-3" role="status">
      {!check ? <span className="text-body-secondary">檢查中…</span> : (
        <>
          {check.result.ok
            ? <span className="text-success text-nowrap">✓ 沒有錯誤</span>
            : <span className="text-danger text-nowrap">✗ {total} 個錯誤，這個檔案有 {count} 個</span>}
          <span className="text-body-secondary">
            從 {check.entry} 開始檢查{start !== undefined && check.entry !== start && `（起點 ${start} 沒有用到這個檔案）`}
          </span>
        </>
      )}
    </div>
  )
}
