import { lockKeyboard, useKeyboardLock } from 'mmv3-ui/keyboardLock.ts'
import MessageBox, { type Message } from 'mmv3-ui/MessageBox.tsx'
import Settings from 'mmv3-ui/Settings.tsx'
import { LanguageContext, useLanguage } from 'mmv3-ui/text.ts'
import { useDarkMode } from 'mmv3-ui/theme.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import Cover from './Cover.tsx'
import { desktop } from './desktop.ts'
import GamePage from './GamePage.tsx'
import { texts } from './i18n.ts'
import { useRoute } from './route.ts'
import { useSetting } from './settings.ts'

/** 封面、遊戲，以及兩邊都有的設定和訊息。 */
export default function App() {
  const id = useRoute()
  const [languageSetting, setLanguage] = useSetting('language', 'en')
  const language = useLanguage(languageSetting)
  const text = texts[language]
  const [theme, setTheme] = useSetting('theme', 'system')
  const dark = useDarkMode(theme)
  const [vim, setVim] = useSetting('vim', '1')
  const [lockCtrlW, setLockCtrlW] = useSetting('lock-ctrl-w', '0')
  const settings = useRef<HTMLDialogElement>(null)
  const [box, setBox] = useState<{ key: number; message: Message }>()
  const boxes = useRef(0)
  const say = useCallback((message: Message) => setBox({ key: ++boxes.current, message }), [])

  const lockWanted = !desktop && vim === '1' && lockCtrlW === '1'
  const locked = useKeyboardLock(lockWanted)
  const lock = async () => {
    if (await lockKeyboard()) return
    setLockCtrlW('0')
    say({ title: text.cannotLock })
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

  const tools = (
    <>
      {lockWanted && !locked && (
        <button className="btn btn-sm btn-warning" title={text.notLockedHelp} onClick={() => void lock()}>{text.notLocked}</button>
      )}
      <button className="btn btn-sm btn-outline-secondary" title="Ctrl+," onClick={() => settings.current?.showModal()}>⚙ {text.settings}</button>
    </>
  )

  return (
    <LanguageContext value={language}>
      <Settings ref={settings} language={languageSetting} theme={theme} vimMode={vim === '1'} lockCtrlW={desktop ? undefined : lockCtrlW === '1'}
        onLanguage={setLanguage}
        onTheme={setTheme}
        onVimMode={(enabled) => setVim(enabled ? '1' : '0')}
        onLockCtrlW={(enabled) => {
          setLockCtrlW(enabled ? '1' : '0')
          if (enabled) void lock()
        }} />
      {box && (
        // 按確定之後可能又有新的訊息，不能連它也關閉
        <MessageBox key={box.key} {...box.message} onClose={() => setBox((current) => (current === box ? undefined : current))} />
      )}
      {id === ''
        ? <Cover tools={tools} say={say} />
        : <GamePage key={id} id={id} tools={tools} dark={dark} vim={vim === '1'} say={say} />}
    </LanguageContext>
  )
}
