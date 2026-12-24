import type { ReactNode, Ref } from 'react'

interface Props {
  ref: Ref<HTMLDialogElement>   // 用 showModal() 開啟
  theme: string
  vimMode: boolean
  lockCtrlW: boolean
  onTheme: (theme: string) => void
  onVimMode: (enabled: boolean) => void
  onLockCtrlW: (enabled: boolean) => void
}

export default function Settings({ ref, theme, vimMode, lockCtrlW, onTheme, onVimMode, onLockCtrlW }: Props) {
  return (
    <dialog ref={ref} className="settings" aria-labelledby="settings-title"
      onClick={({ target, currentTarget }) => target === currentTarget && currentTarget.close()}>
      <form method="dialog" className="d-flex align-items-center px-3 py-2 border-bottom">
        <h2 id="settings-title" className="h6 mb-0 me-auto">設定</h2>
        <button className="btn-close" aria-label="關閉" />
      </form>
      <div className="p-3">
        <div className="setting">
          <label htmlFor="theme" className="fw-semibold mb-1">主題</label>
          <select id="theme" className="form-select form-select-sm w-auto" value={theme} onChange={(event) => onTheme(event.target.value)}>
            <option value="system">跟隨系統</option>
            <option value="light">淺色</option>
            <option value="dark">深色</option>
          </select>
        </div>
        <Checkbox id="vim" title="Vim mode" checked={vimMode} onChange={onVimMode}>用 Vim 的按鍵編輯。</Checkbox>
        {vimMode && (
          <Checkbox id="lock-ctrl-w" title="Vim：鎖定 Ctrl+W" checked={lockCtrlW} onChange={onLockCtrlW}>
            <p className="mb-0">在 insert mode 往回刪到空白為止，和 terminal 一樣，不會關閉分頁。</p>
            <p className="mb-0">瀏覽器只允許在全螢幕時這樣做，所以開啟後會進入全螢幕。長按 Esc 或取消勾選就會離開。</p>
          </Checkbox>
        )}
      </div>
    </dialog>
  )
}

interface CheckboxProps {
  id: string
  title: string
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode           // 說明
}

function Checkbox({ id, title, checked, onChange, children }: CheckboxProps) {
  return (
    <div className="setting form-check">
      <input id={id} className="form-check-input" type="checkbox" aria-describedby={`${id}-help`}
        checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <label htmlFor={id} className="form-check-label fw-semibold">{title}</label>
      <div id={`${id}-help`} className="small text-body-secondary">{children}</div>
    </div>
  )
}
