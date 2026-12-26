import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const envDir = fileURLToPath(new URL('..', import.meta.url))

export default defineConfig(({ mode }) => {
  const { N52_API_PORT = '8000' } = loadEnv(mode, envDir, 'N52_API_PORT')
  // Keep the browser's Host header: the API compares it with Origin.
  const proxy = { '/api': { target: `http://127.0.0.1:${N52_API_PORT}`, changeOrigin: false } }
  return {
    plugins: [react()],
    // 5173 belongs to the mobile lab client: the lab backends allow that origin only.
    server: { host: '127.0.0.1', port: 5176, proxy },
    preview: { proxy },
  }
})
