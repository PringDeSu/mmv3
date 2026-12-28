import { fileURLToPath } from 'node:url'

// 給使用這些元件的 vite.config.ts。只在 Node 執行，元件不能 import 它

const SHARED = /^(@lezer\/(common|lr|highlight|markdown)|katex)$/
const HERE = fileURLToPath(new URL('./Editor.tsx', import.meta.url))

/** 和 Vite 的 Plugin 相容的部分。不依賴 vite，因為每個程式使用自己的版本。 */
interface SharePlugin {
  name: string
  enforce: 'pre'
  config(): { resolve: { dedupe: string[] } }
  resolveId(
    this: { resolve(id: string, importer: string, options: { skipSelf: boolean }): Promise<{ id: string } | null> },
    id: string,
  ): Promise<{ id: string } | null> | undefined
}

/**
 * 讓這幾個套件只載入一份。mmv3、mmv3-view 和 mmv3-ui 是連結的，有自己的 node_modules，不處理的話 React 和
 * CodeMirror 會出錯，KaTeX 會重複打包。React 使用程式自己的，其他的使用 mmv3-ui 的，所以程式不用安裝它們。
 */
export function shareModules(): SharePlugin {
  return {
    name: 'mmv3-ui:share-modules',
    enforce: 'pre',
    config: () => ({ resolve: { dedupe: ['react', 'react-dom'] } }),
    resolveId(id) {
      if (!SHARED.test(id)) return undefined
      // @vscode/markdown-it-katex 會載入 CommonJS 的 KaTeX，所以指定同一個檔案
      return this.resolve(id === 'katex' ? 'katex/dist/katex.mjs' : id, HERE, { skipSelf: true })
    },
  }
}
