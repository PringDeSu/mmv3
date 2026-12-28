import react from '@vitejs/plugin-react'
import { shareModules } from 'mmv3-ui/vite.ts'
import { defineConfig } from 'vite'

export default defineConfig({
  // 相對路徑，這樣放在網站的哪個資料夾都可以
  base: './',
  plugins: [shareModules(), react()],
  // 5174 才不會和 mmv3-web 的開發伺服器互相影響
  server: { port: 5174 },
})
