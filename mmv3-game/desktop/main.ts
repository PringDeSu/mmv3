import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, ipcMain, Menu, net, protocol, session, shell, type IpcMainInvokeEvent } from 'electron'
import type { Desktop } from './api.ts'
import { findEditor, openInEditor } from './editor.ts'
import { Saves } from './saves.ts'

// 下載版的視窗，見 docs/plan.md 的「下載版」

const SCHEME = 'mmv3-game'
const ORIGIN = `${SCHEME}://app`
// 打包之後網頁在旁邊，見 package.json 的 build.files
const WEB = [join(import.meta.dirname, 'web'), join(import.meta.dirname, '../web/dist')].find(existsSync)

// 都要在 ready 之前。userData 也由名稱決定
app.setName('mmv3-game')
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }])

if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)

function start(): void {
  if (!WEB) throw new Error('the web page has not been built; run "npm run build" in mmv3-game')
  const folder = app.commandLine.getSwitchValue('saves')
  const saves = new Saves(folder === '' ? join(app.getPath('documents'), 'mmv3-game') : resolve(folder), (path) => shell.trashItem(path))
  serve(WEB)
  // 不需要攝影機、通知之類的
  session.defaultSession.setPermissionRequestHandler((_, permission, answer) => answer(permission === 'clipboard-sanitized-write'))
  setMenu()
  const window = openWindow()
  connect(saves, window)

  app.on('second-instance', () => {
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.on('window-all-closed', () => app.quit())
  let isDone = false
  app.on('will-quit', async (event) => {
    if (isDone) return
    // 等最後的修改寫完
    event.preventDefault()
    await saves.idle()
    isDone = true
    // 這個事件處理完之前，再次要求結束會被忽略
    setImmediate(() => app.quit())
  })
}

/** 網頁的檔案。不用 file://，因為那樣所有的檔案都算同一個來源。 */
function serve(root: string): void {
  const html = readFileSync(join(root, 'index.html'), 'utf8')
  // index.html 裡決定主題的程式不能放在別的檔案，所以只允許它
  const inline = [...html.matchAll(/<script>([^]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code!).digest('base64')}'`)
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${inline.join(' ')}`,
    // KaTeX 和 CodeMirror 直接設定樣式
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    // 地圖的說明可以有圖片
    "img-src 'self' data: https:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
  protocol.handle(SCHEME, async ({ url }) => {
    const path = decodeURIComponent(new URL(url).pathname)
    const file = join(root, path === '/' ? 'index.html' : path)
    if (!file.startsWith(join(root, '/')) || !existsSync(file)) return new Response(null, { status: 404 })
    const { body, headers } = await net.fetch(pathToFileURL(file).href)
    return new Response(body, { headers: { 'Content-Type': headers.get('Content-Type') ?? 'application/octet-stream', 'Content-Security-Policy': policy } })
  })
}

function openWindow(): BrowserWindow {
  const place = join(app.getPath('userData'), 'window.json')
  const { width = 1400, height = 900, isMaximized = false } = readObject(place) as { width?: number; height?: number; isMaximized?: boolean }
  const window = new BrowserWindow({
    width, height, minWidth: 800, minHeight: 500, show: false,
    icon: join(import.meta.dirname, 'icon.png'),
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs') },
  })
  window.setMenuBarVisibility(false)
  window.once('ready-to-show', () => {
    if (isMaximized) window.maximize()
    window.show()
  })
  window.on('close', () => {
    const { width, height } = window.getNormalBounds()
    writeFileSync(place, JSON.stringify({ width, height, isMaximized: window.isMaximized() }))
  })

  // 地圖裡的連結可能來自別人，只能用系統的瀏覽器打開網站
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => {
    // Node 的 URL 不認得自己的 scheme，不能用 origin 比較
    if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault()
  })
  void window.loadURL(`${ORIGIN}/`)
  return window
}

/** preload.cjs 的另一邊。 */
function connect(saves: Saves, window: BrowserWindow): void {
  const methods: Record<keyof Desktop | 'unwatch', (...args: never[]) => unknown> = {
    list: () => saves.list(),
    read: (id: string) => saves.read(id),
    create: (...args: Parameters<Desktop['create']>) => saves.create(...args),
    write: (...args: Parameters<Desktop['write']>) => saves.write(...args),
    rename: (id: string, name: string) => saves.rename(id, name),
    remove: (id: string) => saves.remove(id),
    watch: (id: string) => saves.watch(id, (change) => window.webContents.send('changed', id, change)),
    unwatch: (id: string) => saves.unwatch(id),
    async show(id: string, path?: string, position: readonly [number, number] = [1, 1]) {
      const place = saves.locate(id, path)
      if (path !== undefined) {
        // 每次都重新尋找，因為可能剛裝好
        const editor = findEditor()
        if (editor !== undefined && position.every(Number.isInteger) && await openInEditor(editor, saves.locate(id), place, position)) return
      }
      const problem = await shell.openPath(place)
      // 沒有程式能打開時，至少讓玩家看到它在哪裡
      if (problem !== '') shell.showItemInFolder(place)
    },
  }
  ipcMain.handle('desktop', (event: IpcMainInvokeEvent, method: keyof typeof methods, ...args: unknown[]) => {
    if (event.senderFrame?.origin !== ORIGIN || !Object.hasOwn(methods, method)) throw new Error('not allowed')
    return (methods[method] as (...args: unknown[]) => unknown)(...args)
  })
  window.on('focus', () => void saves.rescan())
  window.on('closed', () => saves.unwatch())
}

/** 只留下需要的快捷鍵。預設的有 Ctrl+W 和 Ctrl+R，和 Vim 的衝突。 */
function setMenu(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    // macOS 的複製和貼上要靠選單
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }, { role: 'editMenu' }] as const : []),
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' },
      ],
    },
  ]))
}

function readObject(path: string): object {
  try {
    return Object(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return {}
  }
}
