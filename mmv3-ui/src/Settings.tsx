import type { ReactNode, Ref } from 'react'
import { useText } from './text.ts'

interface Props {
  ref: Ref<HTMLDialogElement>   // 用 showModal() 開啟
  language: string
  theme: string
  vimMode: boolean
  lockCtrlW?: boolean           // 沒有時不顯示，例如不在瀏覽器裡，Ctrl+W 不會關閉分頁
  onLanguage: (language: string) => void
  onTheme: (theme: string) => void
  onVimMode: (enabled: boolean) => void
  onLockCtrlW: (enabled: boolean) => void
}

export default function Settings({ ref, language, theme, vimMode, lockCtrlW, onLanguage, onTheme, onVimMode, onLockCtrlW }: Props) {
  const text = useText()
  return (
    <dialog ref={ref} className="settings" aria-labelledby="settings-title"
      onClick={({ target, currentTarget }) => target === currentTarget && currentTarget.close()}>
      <form method="dialog" className="d-flex align-items-center px-3 py-2 border-bottom">
        <h2 id="settings-title" className="h6 mb-0 me-auto">{text.settings}</h2>
        <button className="btn-close" aria-label={text.close} />
      </form>
      <div className="p-3">
        <Select id="language" title={text.languageLabel} value={language} onChange={onLanguage}
          options={{ en: 'English', zh: '中文', system: text.system }} />
        <Select id="theme" title={text.theme} value={theme} onChange={onTheme}
          options={{ system: text.system, light: text.light, dark: text.dark }} />
        <Checkbox id="vim" title="Vim mode" checked={vimMode} onChange={onVimMode}>{text.vimHelp}</Checkbox>
        {vimMode && lockCtrlW !== undefined && (
          <Checkbox id="lock-ctrl-w" title={text.lock} checked={lockCtrlW} onChange={onLockCtrlW}>
            <p className="mb-0">{text.lockHelp}</p>
            <p className="mb-0">{text.lockFullScreen}</p>
          </Checkbox>
        )}
      </div>
    </dialog>
  )
}

interface SelectProps {
  id: string
  title: string
  value: string
  options: Record<string, string>       // 值 → 顯示的文字
  onChange: (value: string) => void
}

function Select({ id, title, value, options, onChange }: SelectProps) {
  return (
    <div className="setting">
      <label htmlFor={id} className="fw-semibold mb-1">{title}</label>
      <select id={id} className="form-select form-select-sm w-auto" value={value} onChange={(event) => onChange(event.target.value)}>
        {Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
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
