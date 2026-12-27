import { codeBlocks, show, syntaxTree, type Range, type StatementDetail } from 'mmv3'

/**
 * 把 .mmv3.md 變成 .mmv3：區塊以外的文字換成空白，換行不變，所以每個位置都和原檔相同。
 * 引用和清單裡的區塊也不會留下 ">"。其他檔案的內容不變。
 */
export function toPlain(path: string, source: string): string {
  let plain = ''
  let end = 0
  for (const { from, to } of codeBlocks(path, source).flatMap(({ content }) => content)) {
    plain += blank(source.slice(end, from)) + source.slice(from, to)
    end = to
  }
  return plain + blank(source.slice(end))
}

/** 換成一樣長的空白，換行不變。 */
export function blank(text: string): string {
  return text.replace(/[^\r\n]/g, ' ')
}

/** 大括號裡的證明，包含註解，但不含前後的空白。source 是一個 theorem，沒有證明時是 undefined，例如 derive。 */
export function proofRange(source: string): Range | undefined {
  const theorem = syntaxTree('theorem.mmv3', source).topNode.getChild('Program')?.getChild('Declaration')?.getChild('TheoremDef')
  const by = theorem?.getChild('ByKeyword')
  let first = by?.nextSibling
  // "by" 和 "{" 之間的註解不是證明
  while (first?.name === 'Comment' && !source.slice(first.prevSibling!.to, first.from).includes('{')) first = first.nextSibling
  return first ? { from: first.from, to: theorem!.lastChild!.to } : undefined
}

/** 證明只有空的 "qed: ;"，拉出來的檔案裡還沒寫的證明都是這樣。 */
export const UNWRITTEN = 'qed: ;'

export function isUnwritten(source: string): boolean {
  const proof = proofRange(source)
  return proof !== undefined && /^qed\s*:\s*;$/.test(source.slice(proof.from, proof.to).replace(/\/\/.*/g, '').trim())
}

/** 只有換行和縮排不同時也算相同，例如從清單裡移到外面。 */
export function isSameSource(a: string, b: string): boolean {
  const normalize = (source: string) => source.replace(/\s*\n\s*/g, '\n')
  return normalize(a) === normalize(b)
}

/** 名稱和敘述的原始碼，不含開頭的 theorem。每個 term 最多有 limit 個 symbol，其餘以 "…" 代替。 */
export function writeStatement(name: string, { dvars, hyps, concl }: StatementDetail, limit?: number): string {
  const distinct = dvars.map((group) => group.map((variable) => variable.name).join(' ')).join(', ')
  const premises = hyps.length === 0 ? '{}' : `{ ${hyps.map((hyp) => show(hyp!, limit)).join(', ')} }`
  return `${name}(${distinct}) ${premises} = ${show(concl!, limit)}`
}
