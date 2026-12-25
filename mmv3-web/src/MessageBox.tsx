import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { FileError, splitExtension } from './files.ts'
import { useText } from './i18n.ts'

export interface Message {
  title: string
  help?: string
  path?: string               // 有這個時請使用者輸入路徑，這是一開始的內容
  accept?: string             // 確定按鈕的文字。沒有時只是通知，只能關閉
  isDanger?: boolean
  onAccept?: (path: string) => void     // throw FileError 時顯示原因，不關閉
}

interface Props extends Message {
  onClose: () => void         // 要在這時候移除，太早移除時 focus 不會回到原本的地方
}

/** 代替瀏覽器的 alert、confirm 和 prompt。出現之後就會打開，每次都要重新建立。 */
export default function MessageBox({ title, help, path, accept, isDanger, onAccept, onClose }: Props) {
  const text = useText()
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const [input, setInput] = useState(path ?? '')
  const [problem, setProblem] = useState('')

  useLayoutEffect(() => {
    if (dialog.current!.open) return
    dialog.current!.showModal()
    if (!field.current) return button.current!.focus()
    // 只選取名稱，改名時通常不會改資料夾和副檔名
    const { value } = field.current
    field.current.focus()
    field.current.setSelectionRange(value.lastIndexOf('/') + 1, splitExtension(value)[0].length)
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    try {
      onAccept?.(input)
    } catch (error) {
      if (!(error instanceof FileError)) throw error
      setProblem(error.describe(text))
      return
    }
    dialog.current!.close()
  }

  return (
    <dialog ref={dialog} className="message-box" aria-labelledby="message-title" aria-describedby="message-help" onClose={onClose}>
      <form className="p-3" onSubmit={submit}>
        <h2 id="message-title" className="h6">{title}</h2>
        {help !== undefined && <p id="message-help" className="message-help small text-body-secondary mb-2">{help}</p>}
        {path !== undefined && (
          <input ref={field} className={`form-control font-monospace ${problem === '' ? '' : 'is-invalid'}`} aria-labelledby="message-title"
            spellCheck={false} autoComplete="off" value={input} onChange={(event) => {
              setInput(event.target.value)
              setProblem('')
            }} />
        )}
        {problem !== '' && <div className="text-danger small mt-1" role="alert">{problem}</div>}
        <div className="d-flex justify-content-end gap-2 mt-3">
          {accept !== undefined && (
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => dialog.current!.close()}>{text.cancel}</button>
          )}
          <button ref={button} className={`btn btn-sm ${isDanger ? 'btn-danger' : 'btn-primary'}`}>{accept ?? text.close}</button>
        </div>
      </form>
    </dialog>
  )
}
