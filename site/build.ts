import { execSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 把首頁和兩個網頁放在 site/dist，就是整個網站。要先安裝所有專案，見 mmv3/docs/development.md

const root = join(import.meta.dirname, '..')
const out = join(import.meta.dirname, 'dist')
rmSync(out, { recursive: true, force: true })
mkdirSync(out)

for (const [name, project, output] of [['game', 'mmv3-game', 'web/dist'], ['web', 'mmv3-web', 'dist']] as const) {
  execSync('npm run build', { cwd: join(root, project), stdio: 'inherit' })
  cpSync(join(root, project, output), join(out, name), { recursive: true })
}

// 首頁。REPOSITORY 是公開的 repo，例如 someone/mmv3，沒有時不放連結
const repository = process.env.REPOSITORY
const footer = repository ? `<footer><a href="https://github.com/${repository}">GitHub</a></footer>` : ''
writeFileSync(join(out, 'index.html'), readFileSync(join(import.meta.dirname, 'index.html'), 'utf8').replace('<!-- footer -->', footer))
cpSync(join(root, 'mmv3-game/web/public/favicon.svg'), join(out, 'favicon.svg'))
cpSync(join(root, 'mmv3-ui/node_modules/katex/dist/fonts/KaTeX_Main-Regular.woff2'), join(out, 'KaTeX_Main-Regular.woff2'))
