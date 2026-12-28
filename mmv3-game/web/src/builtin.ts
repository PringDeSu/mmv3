import { checkBook, toJson } from 'mmv3'
import { loadMap, newSession, progress } from '../../src/index.ts'
import type { Book } from './import.ts'

const sources = import.meta.glob<string>(
  ['./maps/**/*.mmv3', './maps/**/*.mmv3.md', './maps/**/book.settings.json'],
  { query: '?raw', import: 'default', eager: true },
)

function toBook(name: string): Book {
  const folder = `./maps/${name}/`
  const files = Object.entries(sources).flatMap(([path, content]) => (path.startsWith(folder) ? [[path.slice(folder.length), content] as const] : []))
  return { name, path: name, entry: 'book.settings.json', files: new Map(files) }
}

function countGoals({ name, entry, files }: Book): number {
  const result = loadMap(entry, (path) => files.get(path))
  if (!result.ok) throw new Error(`the built-in map "${name}" has errors`)
  return progress(newSession(result.map)).total
}

const MACRO_BOOK = toBook('macro-book')

/** 內建的地圖，依封面的順序。教學在最前面，用來學語言和怎麼玩。 */
export const BUILT_IN = [toBook('tutorial'), MACRO_BOOK, toBook('set-mmv3')].map((book) => ({ book, goals: countGoals(book) }))

/** 封面背景的公式。 */
export const FORMULAS = toJson(checkBook(MACRO_BOOK.entry, (path) => MACRO_BOOK.files.get(path))).declarations
  .flatMap(({ statement }) => (statement?.concl ? [statement.concl.latex] : []))
