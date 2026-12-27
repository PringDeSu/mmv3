#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import type { StatementDetail } from 'mmv3'
import { createSave, Failure, formatDiagnostics, isSystemError, openSave, readMap, writeFolder, writeSave, writeUpdate } from './disk.ts'
import {
  environment, exportBook, progress, readPage, remove, replace, submit, updateMap, writeStatement, type MapTheorem, type Session,
} from './index.ts'

// exit code：0 成功、1 有宣告沒通過或沒有做到、2 用法錯誤或讀不到檔案

const USAGE = `usage: mmv3-game <command>

  new <map> <folder>         start a game; the map is a folder with book.settings.json, or the first file of a book
  status                     what is proved, and what is left
  read [file]                read the map, without the proofs of the goals you have not proved yet
  show [name]                everything you can use, or one theorem in full
  submit <file>...           add your declarations from .mmv3 or .mmv3.md files
  remove <name>              remove one of your declarations
  replace <name> <file>      replace one of your declarations [--apply]
  update [map]               move to the new version of the map [--apply]
  export <folder>            write everything as a book

Run every command except "new" in the folder of the game.
update only says what would change until you add --apply. So does replace,
if any of your other declarations would no longer hold.`

const SHOW_LIMIT = 1000       // 每個 term 最多顯示幾個 symbol。Term 展開後可能指數成長

interface Command {
  args: [minimum: number, maximum: number]
  apply?: true                // 可以使用 --apply
  run(args: string[], apply: boolean): boolean    // 回傳有沒有做到
}

const commands: Record<string, Command> = {
  new: {
    args: [2, 2],
    run: ([path, folder]) => {
      const { source, map } = readMap(path!)
      const { session } = createSave(folder!, source, map)
      print(`started in ${folder}`, score(session), `cd there and try "status" and "read"`)
      return true
    },
  },

  status: {
    args: [0, 0],
    run: () => {
      const { session } = openSave('.')
      for (const { path, proved, total, theorems } of progress(session).chapters) {
        print(`${path}: ${proved}/${total}`)
        for (const theorem of theorems) if (!theorem.accepted) print(`  ${describe(session.map.theorems.get(theorem.name)!)}`)
      }
      const own = session.accepted.filter(({ name }) => !session.map.theorems.has(name)).length
      if (own !== 0) print(`your own declarations: ${own}`)
      if (session.pending.length !== 0) print(`waiting: ${list(session.pending)}`)
      print(score(session))
      return true
    },
  },

  read: {
    args: [0, 1],
    run: ([file]) => {
      const { session } = openSave('.')
      if (file === undefined) {
        print(...[...session.map.files.keys()].filter((path) => !path.endsWith('.json')))
        return true
      }
      const page = readPage(session, file)
      if (page === undefined) throw new Failure(`there is no "${file}" in the map; use "read" to list its files`, 2)
      print(page.trimEnd())
      return true
    },
  },

  show: {
    args: [0, 1],
    run: ([name]) => {
      const { session } = openSave('.')
      const known = environment(session)
      if (name === undefined) {
        for (const { declaration: { kind, name, statement }, source } of known) {
          print(statement ? `${kind} ${writeStatement(name!, statement)}` : source.replace(/\s+/g, ' '))
        }
        return true
      }

      const found = known.filter(({ declaration }) => declaration.name === name)
      const waiting = session.pending.find((entry) => entry.name === name)
      const theorem = session.map.theorems.get(name)
      if (found.length === 0 && !waiting && !theorem) throw new Failure(`there is no "${name}"`, 2)
      // derive 的原始碼看不出敘述，所以另外寫出來
      const printStatement = (statement: StatementDetail) => print(`// ${writeStatement(name, statement, SHOW_LIMIT)}`)
      for (const { declaration: { derived, statement }, source } of found) {
        if (derived) printStatement(statement!)
        print(source)
      }
      if (waiting) print('// waiting until it holds again', waiting.source)
      if (!theorem || session.accepted.some((entry) => entry.name === name)) return true
      print(`// ${theorem.file}${theorem.given ? ', comes with its proof' : ''}`)
      if (theorem.given && !theorem.proof) printStatement(theorem.statement)
      print(theorem.given ? theorem.source : `theorem ${writeStatement(name, theorem.statement, SHOW_LIMIT)}: by {\n  qed: ;\n}`)
      return true
    },
  },

  submit: {
    args: [1, Infinity],
    run: (paths) => {
      const save = openSave('.')
      const drafts = paths.map((path) => [path, readDraft(path)] as const)
      let ok = true
      for (const [path, source] of drafts) {
        const { session, accepted, skipped, restored, diagnostics } = submit(save.session, path, source)
        save.session = session
        if (accepted.length !== 0) print(`accepted: ${accepted.join(', ')}`)
        if (restored.length !== 0) print(`no longer waiting: ${restored.join(', ')}`)
        if (skipped.length !== 0) print(`already accepted: ${skipped.join(', ')}`)
        if (diagnostics.length !== 0) print(formatDiagnostics(diagnostics, () => source))
        if (accepted.length + skipped.length + diagnostics.length === 0) print(`${path}: nothing to submit`)
        ok &&= diagnostics.length === 0
      }
      writeSave(save)
      print(score(save.session))
      return ok
    },
  },

  remove: {
    args: [1, 1],
    run: ([name]) => {
      const save = openSave('.')
      const result = remove(save.session, name!)
      if (!result.ok) {
        print(result.reason === 'used' ? `"${name}" is used by ${result.names.join(', ')}; remove them first` : `you have no "${name}"`)
        return false
      }
      writeSave({ ...save, session: result.session })
      print(`removed: ${name}`, score(result.session))
      return true
    },
  },

  replace: {
    args: [2, 2],
    apply: true,
    run: ([name, path], apply) => {
      const save = openSave('.')
      const source = readDraft(path!)
      const result = replace(save.session, name!, path!, source)
      if (!result.ok) {
        print(result.reason === 'not-found' ? `you have no "${name}"`
          : result.reason === 'not-in-source' ? `there is no "${name}" in ${path}`
          : formatDiagnostics(result.diagnostics, () => source))
        return false
      }
      if (result.waiting.length !== 0) {
        print(`these no longer hold, and wait until they do: ${result.waiting.join(', ')}`)
        if (!confirmed(apply)) return true
      }
      writeSave({ ...save, session: result.session })
      print(`replaced: ${name}`, score(result.session))
      return true
    },
  },

  update: {
    args: [0, 1],
    apply: true,
    run: ([path], apply) => {
      const save = openSave('.')
      const { source, map } = readMap(path ?? save.source)
      if (isSameFiles(map.files, save.session.map.files) && map.path === save.session.map.path) {
        print('the map has not changed')
        if (source !== save.source) writeSave({ ...save, source })
        return true
      }
      const { session, added, renamed, reopened, waiting } = updateMap(save.session, map)
      if (added.length !== 0) print(`new theorems: ${added.join(', ')}`)
      for (const [from, to] of renamed) print(`renamed: ${from} -> ${to}`)
      if (reopened.length !== 0) print(`to prove again: ${reopened.join(', ')}`)
      if (waiting.length !== 0) print(`waiting until they hold again: ${waiting.join(', ')}`)
      print(`${score(save.session)} -> ${score(session)}`)
      if (!confirmed(apply)) return true
      writeUpdate({ ...save, source, session })
      print('updated; the previous game is in backup/')
      return true
    },
  },

  export: {
    args: [1, 1],
    run: ([folder]) => {
      const { session } = openSave('.')
      if (existsSync(folder!) && readdirSync(folder!).length !== 0) throw new Failure(`"${folder}" is not empty`, 2)
      writeFolder(folder!, exportBook(session))
      print(`written to ${folder}; check it with: mmv3 ${folder}/book.settings.json`)
      return true
    },
  },
}

function print(...lines: string[]): void {
  for (const line of lines) console.log(line)
}

function score(session: Session): string {
  const { proved, total } = progress(session)
  return `${proved}/${total} goals proved${proved === total && total !== 0 ? ', the map is complete!' : ''}`
}

function list(entries: readonly { name: string }[]): string {
  return entries.map(({ name }) => name).join(', ')
}

function describe({ name, statement, given, file }: MapTheorem): string {
  return `${writeStatement(name, statement)}${given ? `  // comes with its proof in ${file}` : ''}`
}

function confirmed(apply: boolean): boolean {
  if (!apply) print('nothing is changed yet; add --apply to do it')
  return apply
}

function readDraft(path: string): string {
  if (!/\.mmv3(\.md)?$/.test(path)) throw new Failure(`"${path}" must be a .mmv3 or .mmv3.md file`, 2)
  return readFileSync(path, 'utf8')
}

function isSameFiles(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...a].every(([path, source]) => b.get(path) === source)
}

function main(argv: string[]): number {
  const { values, positionals: [name, ...args] } = parseArgs({ args: argv, allowPositionals: true, options: { apply: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } } })
  if (values.help) {
    print(USAGE)
    return 0
  }
  const command = name !== undefined && Object.hasOwn(commands, name) ? commands[name] : undefined
  if (!command || args.length < command.args[0] || args.length > command.args[1] || (values.apply && !command.apply)) {
    throw new Failure(USAGE, 2)
  }
  return command.run(args, values.apply) ? 0 : 1
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  const isBadOption = error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS')
  if (!(error instanceof Failure) && !isSystemError(error) && !isBadOption) throw error
  console.error((error as Error).message)
  process.exitCode = error instanceof Failure ? error.code : 2
}
