import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'

// 在背景啟動真正的 VS Code，執行 suite.ts。使用暫時的設定和範例書的複本，不影響平常使用的 VS Code。
// 用 CODE=/path/to/code 指定要用哪一個 VS Code

const root = fileURLToPath(new URL('../..', import.meta.url))
const temp = mkdtempSync(join(tmpdir(), 'mmv3-'))
const result = join(temp, 'result.txt')
const suite = join(root, 'out/suite.cjs')

buildSync({ entryPoints: [join(root, 'test/vscode/suite.ts')], outfile: suite, bundle: true, platform: 'node', format: 'cjs', external: ['vscode'] })
const fixtures = join(root, '../mmv3/test/fixtures/valid')
cpSync(join(fixtures, 'markdown-book'), join(temp, 'book'), { recursive: true })
cpSync(join(fixtures, 'macro-book'), join(temp, 'book/macro'), { recursive: true })      // 有設定檔的另一本書
try {
  const { error, stderr } = spawnSync(process.env.CODE ?? 'code', [
    '--verbose',              // 等到結束才返回
    '--ozone-platform=headless', '--disable-gpu',
    `--user-data-dir=${join(temp, 'user')}`, `--extensions-dir=${join(temp, 'extensions')}`,
    '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', '--disable-updates', '--disable-telemetry',
    `--extensionDevelopmentPath=${root}`, `--extensionTestsPath=${suite}`,
    join(temp, 'book'),
  ], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, MMV3_TEST_RESULT: result } })
  const report = existsSync(result) ? readFileSync(result, 'utf8') : `VS Code 沒有執行測試：${error ?? stderr.slice(-2000)}`
  console.log(report)
  // 最後一行是 "ok" 才算通過，中途結束也會被發現
  process.exitCode = report.trimEnd().endsWith('\nok') ? 0 : 1
} finally {
  rmSync(temp, { recursive: true, force: true })
}
