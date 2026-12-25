import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    // mmv3 和 mmv3-view 是本機連結，有自己的 node_modules。沒有這行會載入兩份 Lezer 和 KaTeX，CodeMirror 可能出錯
    dedupe: ['@lezer/common', '@lezer/lr', '@lezer/highlight', '@lezer/markdown', 'katex'],
    // @vscode/markdown-it-katex 會載入 CommonJS 的 KaTeX。沒有這行會打包兩份
    alias: [{ find: /^katex$/, replacement: 'katex/dist/katex.mjs' }],
  },
})
