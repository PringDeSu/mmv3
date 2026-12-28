import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'

// 用 VS Code 打開玩家的檔案。系統預設的程式常常不適合，例如 Linux 把 .mmv3 當成純文字，可能用 LibreOffice 打開

type Env = Record<string, string | undefined>

/** 有 VS Code 或 VSCodium 時回傳它的位置。 */
export function findEditor(env: Env = process.env, platform: string = process.platform): string | undefined {
  return candidates(env, platform).find((path) => existsSync(path))
}

function candidates(env: Env, platform: string): string[] {
  if (platform === 'win32') {
    // PATH 裡的是 .cmd，要經過 shell 才能執行，所以直接用安裝的位置
    const roots = [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles].filter((root) => root !== undefined && root !== '')
    return ['Microsoft VS Code/Code.exe', 'VSCodium/VSCodium.exe'].flatMap((path) => roots.map((root) => join(root!, path)))
  }
  const folders = (env.PATH ?? '').split(delimiter).filter((folder) => folder !== '')
  // 從 Finder 打開的程式沒有 shell 的 PATH
  if (platform === 'darwin') folders.push(...['Visual Studio Code', 'VSCodium'].map((name) => `/Applications/${name}.app/Contents/Resources/app/bin`))
  return ['code', 'codium'].flatMap((name) => folders.map((folder) => join(folder, name)))
}

/** 打開資料夾和裡面的檔案，已經打開時使用同一個視窗。回傳是否成功。 */
export function openInEditor(editor: string, folder: string, file: string, [line, column]: readonly [number, number]): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(editor, [folder, '--goto', `${file}:${line}:${column}`], { detached: true, stdio: 'ignore', env: cleanEnv(process.env) })
    child.once('error', () => done(false))
    child.once('spawn', () => {
      child.unref()
      done(true)
    })
  })
}

/** AppImage 讓程式先使用它自己的函式庫，不能傳給別的程式。 */
export function cleanEnv(env: Env): Env {
  const { APPDIR, LD_LIBRARY_PATH } = env
  if (!APPDIR || LD_LIBRARY_PATH === undefined) return env
  const folders = LD_LIBRARY_PATH.split(':').filter((folder) => folder !== '' && !folder.startsWith(APPDIR))
  return { ...env, LD_LIBRARY_PATH: folders.length === 0 ? undefined : folders.join(':') }
}
