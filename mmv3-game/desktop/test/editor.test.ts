import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanEnv, findEditor, openInEditor } from '../editor.ts'

const isWindows = process.platform === 'win32'

test('尋找 VS Code', { skip: isWindows }, (context) => {
  const root = mkdtempSync(join(tmpdir(), 'mmv3-editor-'))
  context.after(() => rmSync(root, { recursive: true }))
  const add = (path: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), '')
    return join(root, path)
  }
  const env = { PATH: `:${join(root, 'a')}:${join(root, 'b')}` }
  assert.equal(findEditor({}, 'linux'), undefined)
  assert.equal(findEditor(env, 'linux'), undefined)
  const codium = add('a/codium')
  assert.equal(findEditor(env, 'linux'), codium)
  const code = add('b/code')
  assert.equal(findEditor(env, 'linux'), code, '兩個都有時用 VS Code')

  // Windows 不看 PATH
  assert.equal(findEditor({ ...env, LOCALAPPDATA: root, ProgramFiles: '' }, 'win32'), undefined)
  const exe = add('Programs/Microsoft VS Code/Code.exe')
  assert.equal(findEditor({ LOCALAPPDATA: root }, 'win32'), exe)
})

test('打開檔案', { skip: isWindows }, async (context) => {
  const root = mkdtempSync(join(tmpdir(), 'mmv3-editor-'))
  context.after(() => rmSync(root, { recursive: true }))
  const editor = join(root, 'code'), output = join(root, 'output')
  writeFileSync(editor, `#!/bin/sh\nprintf '%s\\n' "$@" > '${output}.tmp' && mv '${output}.tmp' '${output}'\n`)
  chmodSync(editor, 0o755)
  assert.equal(await openInEditor(editor, '/文件/a b', '/文件/a b/work/x.mmv3', [3, 7]), true)
  while (!existsSync(output)) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(readFileSync(output, 'utf8'), '/文件/a b\n--goto\n/文件/a b/work/x.mmv3:3:7\n')
  assert.equal(await openInEditor(join(root, 'missing'), '/a', '/a/b', [1, 1]), false)
})

test('不把 AppImage 的函式庫傳給編輯器', () => {
  assert.equal(cleanEnv({ APPDIR: '/tmp/.mount_x', LD_LIBRARY_PATH: '/tmp/.mount_x/usr/lib:' }).LD_LIBRARY_PATH, undefined)
  assert.equal(cleanEnv({ APPDIR: '/tmp/.mount_x', LD_LIBRARY_PATH: '/tmp/.mount_x/usr/lib:/opt/lib' }).LD_LIBRARY_PATH, '/opt/lib')
  assert.equal(cleanEnv({ LD_LIBRARY_PATH: '/opt/lib' }).LD_LIBRARY_PATH, '/opt/lib')
})
