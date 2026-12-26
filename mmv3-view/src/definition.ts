import { fileLinks, syntaxTree, type Declaration, type Range } from 'mmv3'
import type { Check } from './checker.ts'

// 跳到定義。只負責尋找，怎麼跳過去由編輯器決定

export interface Definition {
  origin: Range               // 游標所在的名稱
  path: string                // 以下是定義的位置
  range: Range                // 整個宣告
  selection: Range            // 宣告裡的名稱
}

type Node = ReturnType<typeof syntaxTree>['topNode']
type Kind = 'type' | 'symbol' | 'statement'

// 語法樹裡的哪些 node 是名稱，見核心的 mmv3.grammar
const USES: Record<string, Kind> = { Type: 'type', Parameter: 'type', Symbol: 'symbol', Var: 'symbol', Cite: 'statement' }
const DECLARATIONS: Record<string, Kind> = { TypeDef: 'type', SymbolDef: 'symbol', AxiomDef: 'statement', TheoremDef: 'statement', DeriveDef: 'statement' }

/** 游標在名稱的結尾時也算。還不能使用的名稱，例如宣告在後面的，仍然可以跳過去。 */
export function findDefinition(check: Check, path: string, offset: number): Definition | undefined {
  const source = check.sources.get(path)
  if (source === undefined) return undefined
  const tree = syntaxTree(path, source)
  return definitionOf(check, path, source, tree.resolveInner(offset, 1)) ?? definitionOf(check, path, source, tree.resolveInner(offset, -1))
}

function definitionOf(check: Check, path: string, source: string, node: Node): Definition | undefined {
  const origin = { from: node.from, to: node.to }
  const text = source.slice(node.from, node.to)
  const parent = node.parent?.name ?? ''

  if (node.name === 'Arg') {
    const target = findFact(source, node, text)
    return target && { origin, path, ...target }
  }
  if (node.name === 'RawString') {
    const link = fileLinks(path, source).find(({ range }) => range.from === node.from + 1)
    if (link?.path === undefined || !check.sources.has(link.path)) return undefined
    const start = { from: 0, to: 0 }
    return { origin: link.range, path: link.path, range: start, selection: start }
  }
  const kind = node.name === 'Name' ? DECLARATIONS[parent] : USES[node.name]
  const found = kind && findDeclaration(check, kind, text)
  return found && { origin, path: found.file, range: found.range, selection: found.nameRange! }
}

/** 名稱重複時，選通過的那一個，和檢查時相同。 */
export function findDeclaration({ result }: Check, kind: Kind, name: string): Declaration | undefined {
  let index = indexes.get(result)
  if (!index) {
    index = new Map()
    for (const declaration of result.declarations) {
      const key = `${kindOf(declaration)} ${declaration.name}`
      const known = index.get(key)
      if (!known || (!known.ok && declaration.ok)) index.set(key, declaration)
    }
    indexes.set(result, index)
  }
  return index.get(`${kind} ${name}`)
}

// 每個結果只整理一次，因為每張 derive 的卡片都要尋找它的來源
const indexes = new WeakMap<Check['result'], Map<string, Declaration>>()

function kindOf({ kind }: Declaration): Kind {
  return kind === 'axiom' || kind === 'theorem' ? 'statement' : kind
}

/** "!0" 是同一個定理的 hypothesis，"@0" 是某一行證明。 */
function findFact(source: string, node: Node, text: string): Pick<Definition, 'range' | 'selection'> | undefined {
  const theorem = node.parent?.parent
  const toRange = ({ from, to }: Range) => ({ from, to })
  const hyp = theorem?.getChildren('Hypothesis').find((_, i) => `!${i}` === text)
  if (hyp) return { range: toRange(hyp), selection: toRange(hyp) }
  for (const line of theorem?.getChildren('ProofLine') ?? []) {
    const name = line.getChild('Name')
    if (name && `@${source.slice(name.from, name.to)}` === text) return { range: toRange(line), selection: toRange(name) }
  }
  return undefined
}
