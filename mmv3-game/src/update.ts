import { expandDerive, syntaxTree, type Declaration } from 'mmv3'
import { PLAYER_PREFIX, type GameMap, type MapTheorem } from './map.ts'
import { namesOf, rebuild, settle, type Session } from './session.ts'
import { compareStatement } from './statement.ts'
import { ACCEPTED, bookFiles, checkFiles, type Entry } from './submit.ts'

/** 和新的地圖不同的舊定理改成這個開頭，引用它的證明才不會失效。 */
const OLD_PREFIX = `${PLAYER_PREFIX}old.`

export interface UpdateResult {
  session: Session
  added: string[]               // 新的地圖才有的定理
  renamed: [string, string][]   // 玩家的定理改了名稱，[舊的, 新的]
  reopened: string[]            // 原本在 environment 裡，現在要重新證明的目標
  waiting: string[]             // 暫時不成立，放在 pending
}

/** 換成新的地圖，盡量保留玩家的紀錄，規則見 docs/plan.md 的「更新地圖」。套用之前應該先給玩家看。 */
export function updateMap(session: Session, map: GameMap): UpdateResult {
  const files = bookFiles(session.map, session.accepted)
  const theorems = new Map(checkFiles(files).declarations.flatMap((declaration) =>
    declaration.file === ACCEPTED && declaration.kind === 'theorem' ? [[declaration.name!, declaration] as const] : []))
  const targets = findTargets(session.map, map, theorems)
  const expand = (name: string) => {
    const theorem = theorems.get(name)
    return theorem && expandDerive(theorem, files.get(ACCEPTED)!)
  }

  // 維持原本名稱的：改成 my.old. 之後仍然不成立的，例如 symbol 改了名稱，之後才看得出是哪個目標的證明。
  // Pending 裡的也是，因為沒有人引用它們，而且作者可能只是改回原本的樣子
  const unmoved = new Set(namesOf(session.pending))
  for (;;) {
    const { entries, renames, old } = migrate(session, map, targets, unmoved, expand)
    const { accepted, waiting } = rebuild(map, entries)
    // 地圖附的新證明可能引用玩家後來才證明的定理，所以要再試一次才知道
    const settled = settle({ map, accepted, pending: waiting })
    const failed = [...old].filter(([, name]) => settled.session.pending.some((entry) => entry.name === name))
    if (failed.length !== 0) {
      for (const [name] of failed) unmoved.add(name)
      continue
    }
    const now = new Set(namesOf(settled.session.accepted))
    const moved = new Set([...targets.values()].filter((name) => name !== undefined))
    return {
      session: settled.session,
      added: [...map.theorems.keys()].filter((name) => !session.map.theorems.has(name) && !moved.has(name)),
      renamed: [...renames],
      reopened: namesOf(session.accepted).flatMap((name) => {
        const target = targets.get(name) ?? name
        const theorem = map.theorems.get(target)
        return theorem && !theorem.given && !now.has(target) ? [target] : []
      }),
      waiting: namesOf(settled.session.pending),
    }
  }
}

/**
 * 舊地圖的每個定理是新地圖的哪一個，不再適用時是 undefined。
 * 名稱不見了，而且剛好有一個新的定理敘述相同，就當作改名。
 */
function findTargets(from: GameMap, to: GameMap, proved: ReadonlyMap<string, Declaration>): Map<string, string | undefined> {
  const fresh = new Set([...to.theorems.values()].filter(({ name }) => !from.theorems.has(name)))
  return new Map([...from.theorems.values()].map(({ name, statement }) => {
    // 玩家的 distinct variables 可能比地圖少，所以用玩家證明的敘述
    const actual = proved.get(name)?.statement ?? statement
    const fits = (theorem: MapTheorem) => compareStatement(actual, theorem.statement) === undefined
    const same = to.theorems.get(name)
    if (same) return [name, fits(same) ? name : undefined]
    const [candidate, ...others] = [...fresh].filter(fits)
    if (!candidate || others.length !== 0) return [name, undefined]
    fresh.delete(candidate)
    return [name, candidate.name]
  }))
}

function migrate(session: Session, map: GameMap, targets: ReadonlyMap<string, string | undefined>, unmoved: ReadonlySet<string>, expand: (name: string) => string | undefined): {
  entries: Entry[]
  renames: Map<string, string>  // entries 裡改了名稱的
  old: Map<string, string>      // 其中改成 my.old. 的
} {
  const all = [...session.accepted, ...session.pending]
  const used = new Set(namesOf(all))
  const cites = new Map([...targets].flatMap(([name, target]) => (target !== undefined && target !== name ? [[name, target] as const] : [])))
  const renames = new Map<string, string>()
  const old = new Map<string, string>()

  const kept = all.flatMap((entry): Entry[] => {
    const { name, kind, given } = entry
    if (kind !== 'theorem' || !targets.has(name)) return [entry]
    const target = targets.get(name) ?? (unmoved.has(name) ? name : undefined)
    if (target === undefined) {
      // 由 macro 產生的要展開，因為玩家的定理不能使用 derive
      const source = given ? expand(name) ?? entry.source : entry.source
      const renamed = unusedName(`${OLD_PREFIX}${name}`, used)
      cites.set(name, renamed)
      renames.set(name, renamed)
      old.set(name, renamed)
      return [{ ...entry, name: renamed, source, given: false }]
    }
    if (given) {
      // 證明是地圖給的，所以使用新的地圖附的證明。沒有的話就要自己證明
      const theorem = map.theorems.get(target)
      if (!theorem?.given) return []
      if (target !== name) renames.set(name, target)
      return [{ ...entry, name: target, source: theorem.source }]
    }
    if (target !== name) renames.set(name, target)
    return [{ ...entry, name: target }]
  })
  // 地圖附的證明已經使用新的名稱
  return { entries: kept.map((entry) => (entry.given ? entry : { ...entry, source: renameStatements(entry.source, cites) })), renames, old }
}

function unusedName(name: string, used: Set<string>): string {
  let unused = name
  for (let i = 2; used.has(unused); i++) unused = `${name}-${i}`
  used.add(unused)
  return unused
}

/** 修改定理自己的名稱和它引用的名稱。用語法樹尋找，才不會改到同名的 symbol 或證明的行。 */
function renameStatements(source: string, renames: ReadonlyMap<string, string>): string {
  let result = ''
  let end = 0
  syntaxTree('entry.mmv3', source).iterate({
    enter: ({ name, from, to, node }) => {
      const parent = node.parent?.name
      if (name !== 'Cite' && !(name === 'Name' && (parent === 'TheoremDef' || parent === 'DeriveDef'))) return
      const renamed = renames.get(source.slice(from, to))
      if (renamed === undefined) return
      result += source.slice(end, from) + renamed
      end = to
    },
  })
  return result + source.slice(end)
}
