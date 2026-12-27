import react from '@vitejs/plugin-react'
import { shareModules } from 'mmv3-ui/vite.ts'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [shareModules(), react()],
  // 5174 才不會和 mmv3-web 的開發伺服器互相影響
  server: { port: 5174 },
})
