import { check, codeBlocks, syntaxTree, type Range } from 'mmv3'
import type { Session } from './session.ts'
import { blank, toPlain, UNWRITTEN } from './source.ts'
import { namesOf } from './submit.ts'

// 地圖的檔案給玩家看的樣子，規則見 docs/plan.md 的「拉出檔案」

interface Edit {
  range: Range
  text: string
}

/** 用來閱讀的內容，還沒證明的目標不顯示證明。沒有這個檔案時是 undefined。 */
export function readPage({ map, accepted }: Session, file: string): string | undefined {
  const names = new Set(namesOf(accepted))
  const hidden = [...map.theorems.values()].filter((theorem) => theorem.file === file && !theorem.given && !names.has(theorem.name))
  const source = map.files.get(file)
  return source === undefined ? undefined : applyEdits(source, hidden.map(({ proof }) => ({ range: proof!, text: '…' })))
}

/**
 * 給玩家編輯的內容，寫完可以直接提交。玩家證明過的定理使用自己的證明，附證明的定理保留地圖的，其他的還沒寫。
 * 沒有這個檔案，或裡面沒有定理時是 undefined。
 */
export function pullPage({ map, accepted, pending }: Session, file: string): string | undefined {
  const source = map.files.get(file)
  const theorems = [...map.theorems.values()].filter((theorem) => theorem.file === file)
  if (source === undefined || theorems.length === 0) return undefined
  const own = new Map([...pending, ...accepted].map((entry) => [entry.name, entry]))
  return applyEdits(source, [
    ...findImports(file, source),
    ...theorems.flatMap(({ name, given, range, proof }): Edit[] => {
      const entry = own.get(name)
      if (entry && !entry.given) return [{ range, text: fitBlock(file, source, range.from, entry.source) }]
      return given ? [] : [{ range: proof!, text: UNWRITTEN }]
    }),
  ])
}

/** 一個宣告在檔案裡的位置。檔案可能是玩家改過的，所以不一定有。 */
export function findDeclaration(path: string, source: string, name: string): Range | undefined {
  return check(toPlain(path, source)).declarations.find((declaration) => declaration.name === name)?.range
}

function applyEdits(source: string, edits: readonly Edit[]): string {
  // 從後面開始，前面的位置才不會改變
  return edits.toSorted((a, b) => b.range.from - a.range.from)
    .reduce((text, { range: { from, to }, text: inserted }) => text.slice(0, from) + inserted + text.slice(to), source)
}

/** Environment 裡的都能用，所以拿掉 import。那一行沒有其他內容時，整行都拿掉。 */
function findImports(file: string, source: string): Edit[] {
  const imports = syntaxTree(file, source).topNode.getChildren('Program').flatMap((program) => program.getChildren('ImportDef'))
  return imports.map(({ from, to }) => {
    const start = source.lastIndexOf('\n', from - 1) + 1
    const end = source.indexOf('\n', to) + 1 || source.length
    const isAlone = /^[\s>]*$/.test(source.slice(start, from)) && source.slice(to, end).trim() === ''
    return { range: isAlone ? { from: start, to: end } : { from, to }, text: '' }
  })
}

/** 要放進 page 的 from 的宣告。它可能在引用或清單裡，這時每一行都要有相同的開頭，否則區塊會中斷。 */
function fitBlock(file: string, page: string, from: number, source: string): string {
  const { range } = codeBlocks(file, page).find(({ range }) => range.from <= from && from < range.to)!
  const start = page.slice(page.lastIndexOf('\n', range.from - 1) + 1, range.from).replace(/[^>\s]/g, ' ')
  const [first, ...rest] = source.split('\n')
  // 從同一個檔案提交的，開頭已經換成空白了
  const isIndented = rest.every((line) => line.trim() === '' || line.startsWith(blank(start)))
  return [first, ...rest.map((line) => (start + (isIndented ? line.slice(start.length) : line)).trimEnd())].join('\n')
}
