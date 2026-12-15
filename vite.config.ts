import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { createLocalApi } from './scripts/local-api.mjs'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**'] },
  },
  preview: { host: '127.0.0.1' },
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
})
