import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    // mmv3 是本機連結，有自己的 node_modules。沒有這行會載入兩份 Lezer，CodeMirror 可能出錯
    dedupe: ['@lezer/common', '@lezer/lr'],
  },
})
