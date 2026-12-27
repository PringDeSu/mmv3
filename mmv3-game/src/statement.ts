import { show, type StatementDetail, type Term } from 'mmv3'

export interface Mismatch {
  code: 'GAME_STATEMENT' | 'GAME_DVARS'
  message: string
}

/**
 * 能不能把 actual 當作 expected 使用，不行時回傳原因。兩者可以來自不同次檢查，但是都要有完整的敘述。
 * 變數的名稱也要相同，因為其他證明的 substitution 會用到。Distinct variables 可以比較少，那是更強的定理。
 */
export function compareStatement(actual: StatementDetail, expected: StatementDetail): Mismatch | undefined {
  const different = (message: string): Mismatch => ({ code: 'GAME_STATEMENT', message })
  if (actual.hyps.length !== expected.hyps.length) {
    return different(`the map states ${expected.hyps.length} hypotheses, but this has ${actual.hyps.length}`)
  }
  const isSame = termComparer()
  for (const [i, hyp] of expected.hyps.entries()) {
    if (!isSame(actual.hyps[i]!, hyp!)) return different(`hypothesis !${i} must be "${show(hyp!)}" as in the map, but this is "${show(actual.hyps[i]!)}"`)
  }
  if (!isSame(actual.concl!, expected.concl!)) {
    return different(`the conclusion must be "${show(expected.concl!)}" as in the map, but this is "${show(actual.concl!)}"`)
  }
  const allowed = distinctPairs(expected)
  const [extra] = [...distinctPairs(actual)].filter(([key]) => !allowed.has(key))
  if (!extra) return undefined
  const [a, b] = extra[1]
  return { code: 'GAME_DVARS', message: `"${a}" and "${b}" are not distinct in the map, so they cannot be distinct here` }
}

/**
 * 每次檢查的 Term 是不同的物件，所以要沿著結構比較。同一次檢查裡相同的 Term 是同一個物件，
 * 所以記住比過的就不會重複，也不用展開。深度由使用者決定，所以不用遞迴。
 */
function termComparer(): (a: Term, b: Term) => boolean {
  const same = new Map<Term, Term>()
  return (a, b) => {
    const stack: [Term, Term][] = [[a, b]]
    while (stack.length !== 0) {
      const [x, y] = stack.pop()!
      const known = same.get(x)
      if (known === y) continue
      if (known || x.sym.name !== y.sym.name || x.children.length !== y.children.length) return false
      same.set(x, y)
      for (const [i, child] of x.children.entries()) stack.push([child, y.children[i]!])
    }
    return true
  }
}

/** 只在證明裡出現的變數不算，它們本來就和所有變數不同。 */
function distinctPairs({ dvars, hyps, concl }: StatementDetail): Map<string, [string, string]> {
  const used = new Set([...hyps, concl].flatMap((term) => term!.vars.map(({ name }) => name)))
  const pairs = new Map<string, [string, string]>()
  for (const group of dvars) {
    const names = group.map(({ name }) => name).filter((name) => used.has(name)).sort()
    for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) pairs.set(`${a} ${b}`, [a, b])
  }
  return pairs
}
