import react from '@vitejs/plugin-react'
import { shareModules } from 'mmv3-ui/vite.ts'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [shareModules(), react()],
})
