import { useEffect, useRef } from 'react'
import { useText } from './i18n.ts'
import type { Chapter, Quest } from './outline.ts'

interface Props {
  chapters: readonly Chapter[]
  chapter: Chapter
  current: string | undefined           // 游標所在的目標，會標示出來
  onChapter: (path: string) => void
  onOpen: (quest: Quest) => void
}

const SYMBOLS = { proved: '✓', unproved: '○', waiting: '✗' }

/** 主線任務：一章的所有目標，依書的順序。 */
export default function Quests({ chapters, chapter, current, onChapter, onOpen }: Props) {
  const text = useText()
  const titles = { proved: text.proved, unproved: text.notProved, waiting: text.noLongerHolds }
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const [shown] = list.current?.getElementsByClassName('active') ?? []
    ;(shown ?? list.current?.firstElementChild)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [chapter.path, current])

  return (
    <nav className="quests border-bottom" aria-label={text.quests}>
      <select className="form-select form-select-sm" aria-label={text.chapter} value={chapter.path} onChange={({ target }) => onChapter(target.value)}>
        {chapters.map(({ path, title, proved, quests }) => (
          <option key={path} value={path}>{proved === quests.length ? '✓ ' : ''}{title}　{proved}/{quests.length}</option>
        ))}
      </select>
      <ul ref={list} className="quest-list">
        {chapter.quests.map((quest) => (
          <li key={quest.name}>
            <button className={`quest ${quest.state} ${quest.name === current ? 'active' : ''}`} title={titles[quest.state]} aria-current={quest.name === current} onClick={() => onOpen(quest)}>
              {SYMBOLS[quest.state]} {quest.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
