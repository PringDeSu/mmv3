import { checkBook, toJson } from 'mmv3'
import { loadMap, newSession, progress } from '../../src/index.ts'
import type { Book } from './import.ts'

const sources = import.meta.glob<string>(
  ['./maps/macro-book/**/*.mmv3', './maps/macro-book/**/*.mmv3.md', './maps/macro-book/book.settings.json'],
  { query: '?raw', import: 'default', eager: true },
)
const files = new Map(Object.entries(sources).map(([path, content]) => [path.slice('./maps/macro-book/'.length), content]))

/** 內建的地圖，用來學怎麼玩。 */
export const BUILT_IN: Book = { name: 'macro-book', path: 'macro-book', entry: 'book.settings.json', files }

const result = loadMap(BUILT_IN.entry, (path) => files.get(path))
if (!result.ok) throw new Error('the built-in map has errors')
const session = newSession(result.map)

export const BUILT_IN_GOALS = progress(session).total

/** 封面背景的公式。 */
export const FORMULAS = toJson(checkBook(BUILT_IN.entry, (path) => files.get(path))).declarations
  .flatMap(({ statement }) => (statement?.concl ? [statement.concl.latex] : []))
