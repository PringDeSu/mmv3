// @ts-check
// sandbox 裡只能使用 CommonJS，也不能載入其他檔案
const { contextBridge, ipcRenderer } = require('electron')

/** @param {string} method */
const call = (method) => (/** @type {unknown[]} */ ...args) => ipcRenderer.invoke('desktop', method, ...args)

/** @type {import('./api.ts').Desktop} */
const desktop = {
  list: call('list'),
  read: call('read'),
  create: call('create'),
  write: call('write'),
  rename: call('rename'),
  remove: call('remove'),
  show: call('show'),
  watch(id, listener) {
    /**
     * @param {unknown} _
     * @param {string} changed
     * @param {import('./api.ts').OutsideChange} change
     */
    const receive = (_, changed, change) => {
      if (changed === id) listener(change)
    }
    ipcRenderer.on('changed', receive)
    void call('watch')(id)
    return () => {
      ipcRenderer.off('changed', receive)
      void call('unwatch')(id)
    }
  },
}

contextBridge.exposeInMainWorld('desktop', desktop)
