import { markdown } from '@codemirror/lang-markdown'
import { indentService, languageDataProp, LanguageSupport, LRLanguage, syntaxTree } from '@codemirror/language'
import { styleTags, tags } from '@lezer/highlight'
import { EditorView, type EditorState, type Extension, type TransactionSpec } from '@uiw/react-codemirror'
import { parser } from 'mmv3'
import { isSource } from 'mmv3-view'
import { isMarkdown } from './files.ts'

// 節點的名稱見 ../mmv3/src/syntax/mmv3.grammar
const language = LRLanguage.define({
  parser: parser.configure({
    props: [
      styleTags({
        'IncludeKeyword ImportKeyword TypeKeyword VarKeyword AxiomKeyword TheoremKeyword DeriveKeyword ByKeyword': tags.keyword,
        Comment: tags.lineComment,
        RawString: tags.string,
        ColorCode: tags.color,
        'TypeDef/Name Type Parameter': tags.typeName,
        'SymbolDef/Name AxiomDef/Name TheoremDef/Name DeriveDef/Name': tags.definition(tags.variableName),
        'ProofLine/Name Arg': tags.labelName,
        Macro: tags.macroName,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: '//' },
    closeBrackets: { brackets: ['(', '[', '{', '"'] },
    indentOnInput: /^\s*[)\]}]$/,
  },
})

const DECLARATION = /^\s*(include|import|type|var|axiom|theorem|derive)\b/

/** pos 所在的 mmv3 原始碼：.mmv3 是整份檔案，Markdown 是其中一個區塊。在說明文字裡時是 undefined。 */
function sourceAt(state: EditorState, pos: number) {
  let node = syntaxTree(state).resolveInner(pos, -1)
  while (node.parent && !node.type.isTop) node = node.parent
  return node.type.prop(languageDataProp) === language.data ? node : undefined
}

/** pos 所在的 Markdown 連結指到哪裡。不在連結上時是 undefined。 */
export function linkAt(state: EditorState, pos: number): string | undefined {
  const inner = syntaxTree(state).resolveInner(pos, 1)
  let node: typeof inner | null = inner
  while (node && node.name !== 'Link' && node.name !== 'Autolink') node = node.parent
  const url = node?.getChild('URL')
  // [文字](<a b.md>) 的路徑可以有空白，外面的 <> 不算
  return url ? state.sliceDoc(url.from, url.to).replace(/^<|>$/g, '') : undefined
}

/** 在 Markdown 裡新增一個 mmv3 區塊，游標在裡面。這一行有文字時放在它下面，在其他區塊裡時放在那個區塊下面。 */
export function newBlock(state: EditorState): TransactionSpec {
  const current = state.doc.lineAt(state.selection.main.head)
  const inner = syntaxTree(state).resolveInner(current.to, -1)
  let block: typeof inner | null = inner
  while (block && block.name !== 'FencedCode') block = block.parent

  const { from, to, text } = block ? state.doc.lineAt(block.to) : current
  // 在清單裡時對齊它的文字，才會是清單的一部分
  const indent = /^\s*(([-*+]|\d+[.)])\s+)?/.exec(text)![0].replace(/\S/g, ' ')
  const isEmpty = text.trim() === ''
  const start = isEmpty ? from : to
  const opening = `${isEmpty ? '' : '\n\n'}${indent}\`\`\`mmv3\n${indent}`
  return {
    changes: { from: start, to, insert: `${opening}\n${indent}\`\`\`` },
    selection: { anchor: start + opening.length },
    scrollIntoView: true,
    userEvent: 'input',
  }
}

// 依還沒關閉的括號縮排。寫到一半時語法樹常常不完整，所以直接看文字，從最近的宣告開始算
const indentation = indentService.of((context, pos) => {
  const source = sourceAt(context.state, pos)
  if (!source) return undefined
  // 清單裡的區塊，每一行都要對齊開頭的 ```，否則會離開清單
  const base = source.parent ? context.column(source.parent.from) : 0
  const after = context.textAfterPos(pos)
  if (DECLARATION.test(after)) return base

  const { doc } = context.state
  let line = doc.lineAt(pos)
  while (line.from > source.from && !DECLARATION.test(line.text)) line = doc.line(line.number - 1)
  const before = doc.sliceString(Math.max(line.from, source.from), pos).replace(/"[^"]*"|\/\/.*/g, '').trimEnd()

  const count = (brackets: RegExp) => before.match(brackets)?.length ?? 0
  const depth = count(/[([{]/g) - count(/[)\]}]/g)
  if (/^\s*[)\]}]/.test(after)) return base + Math.max(depth - 1, 0) * context.unit
  // 不在括號裡，但宣告還沒寫完，例如 include 之後換行
  if (depth <= 0) return base + (before === '' || /[;}]$/.test(before) ? 0 : context.unit)
  return base + depth * context.unit
})

const mmv3 = new LanguageSupport(language, indentation)

const mmv3Markdown = [
  markdown({ codeLanguages: (info) => (info === 'mmv3' ? language : null) }),
  indentation,
  EditorView.lineWrapping,
]

/** 依副檔名決定語言，和核心的規則相同。設定檔是一般文字。 */
export function languageFor(path: string): Extension {
  return isMarkdown(path) ? mmv3Markdown : isSource(path) ? mmv3 : []
}
