import { resolve } from 'node:path'
import { crx } from '@crxjs/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const manifest = {
  manifest_version: 3,
  name: 'ReqLens',
  version: '0.0.0',
  description: 'Inspect and decrypt network requests in real-time.',
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  devtools_page: 'devtools.html',
  action: {
    default_title: 'ReqLens',
  },
  permissions: [
    'storage',
    'debugger',
  ],
}

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
  ],
  server: {
    cors: true,
    headers: {
      'Access-Control-Allow-Origin': '*',
    },
    port: 5173,
    strictPort: true,
    hmr: {
      clientPort: 5173,
    },
  },
  build: {
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        devtools: resolve(__dirname, 'devtools.html'),
        panel: resolve(__dirname, 'panel.html'),
      },
    },
  },
})
