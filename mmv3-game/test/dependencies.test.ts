import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// npm 不檢查用 file: 連結的版本，所以在這裡檢查。規則見 ../mmv3/docs/development.md 的「版本和依賴」

const root = new URL('../', import.meta.url)
const read = (folder: string) => JSON.parse(readFileSync(new URL(`${folder}/package.json`, root), 'utf8'))

test('連結的 repo 是需要的版本', () => {
  const { dependencies, devDependencies, engines } = read('.')
  for (const [name, spec] of Object.entries<string>({ ...dependencies, ...devDependencies })) {
    if (!spec.startsWith('file:')) continue
    const { version } = read(spec.slice('file:'.length))
    const [, minimum, major] = /^\^((\d+)\.\d+\.\d+)$/.exec(engines[name]) ?? assert.fail(`engines 要寫需要的 ${name} 版本，例如 "^1.0.0"`)
    const isNewEnough = version.localeCompare(minimum, 'en', { numeric: true }) >= 0
    assert.ok(version.startsWith(`${major}.`) && isNewEnough, `需要 ${name} ${engines[name]}，但 ${spec.slice('file:'.length)} 是 ${version}`)
  }
})
