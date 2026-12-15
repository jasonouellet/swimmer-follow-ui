import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'
import { createLocalApi } from './scripts/local-api.mjs'

export default defineConfig(({ mode }) => {
  const { API_BASE_URL = 'http://localhost:8080' } = loadEnv(mode, process.cwd(), 'API_BASE_URL')
  const proxy = { '/v1/swimmers': { target: API_BASE_URL, changeOrigin: true } }
  return {
    server: {
      host: '127.0.0.1',
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**'] },
      proxy,
    },
    preview: { host: '127.0.0.1', proxy },
    plugins: [
      react(),
      {
        name: 'local-swimmer-api',
        configureServer(server) {
          server.middlewares.use(createLocalApi({ directory: fileURLToPath(new URL('./data/nageurs', import.meta.url)) }))
        },
        configurePreviewServer(server) {
          server.middlewares.use(createLocalApi({ directory: fileURLToPath(new URL('./data/nageurs', import.meta.url)) }))
        },
      },
    ],
  }
})
