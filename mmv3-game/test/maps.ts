import assert from 'node:assert/strict'
import { loadMap, newSession, submit, type GameMap, type Session } from '../src/index.ts'

// 測試共用的小地圖。每個部分是一個檔案

export const base = `type wff #0000ff;
var wff ph() = "p";
var wff ps() = "q";
var wff ch() = "r";
wff imp(wff, wff) = "$0 > $1";
axiom ax-mp() { ph, imp ph ps } = ps;
axiom ax-1() {} = imp ph (imp ps ph);
axiom ax-2() {} = imp (imp ph (imp ps ch)) (imp (imp ph ps) (imp ph ch));
`
export const a1i = 'theorem a1i() { ph } = imp ps ph: by { 0: ax-1[..]; qed: ax-mp !0 @0; }'
export const a2i = 'theorem a2i() { imp ph (imp ps ch) } = imp (imp ph ps) (imp ph ch): by { 0: ax-2[..]; qed: ax-mp !0 @0; }'
export const syl = 'theorem syl() { imp ph ps, imp ps ch } = imp ph ch: by { 0: a1i[ps: ph] !1; 1: a2i @0; qed: ax-mp !0 @1; }'
/** 不引用其他定理的 syl。 */
export const sylAlone = 'theorem syl() { imp ph ps, imp ps ch } = imp ph ch: by { 0: ax-1[ph: imp ps ch, ps: ph]; 1: ax-mp !1 @0; 2: ax-2[..]; 3: ax-mp @1 @2; qed: ax-mp !0 @3; }'
export const macros = { inference: { imp: 'imp', mp: 'ax-mp' } }

export function makeMap(parts: string[], settings: object = {}): GameMap {
  const files: Record<string, string> = {
    'book.settings.json': JSON.stringify({ entry: './book.mmv3', ...settings }),
    'book.mmv3': `include ${parts.map((_, i) => `"./${i}.mmv3"`).join(', ')};`,
    ...Object.fromEntries(parts.map((part, i) => [`${i}.mmv3`, part])),
  }
  const result = loadMap('book.settings.json', (path) => files[path])
  return result.ok ? result.map : assert.fail(JSON.stringify(result.diagnostics))
}

/** 依序提交，全部都要通過。 */
export function play(map: GameMap, ...sources: string[]): Session {
  return sources.reduce((session, source) => {
    const result = submit(session, 'draft.mmv3', source)
    assert.deepEqual(result.diagnostics, [])
    return result.session
  }, newSession(map))
}
