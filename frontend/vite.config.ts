import { fileURLToPath, URL } from 'node:url'

import { createLogger, defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const logger = createLogger()
const logError = logger.error.bind(logger)
logger.error = (message, options) => {
  // Vite includes the request URL on proxy failure. Redact only the log.
  if (message.includes('http proxy error: ')) {
    const path = message.split('http proxy error: ')[1]?.split(/[?\n\x1b]/, 1)[0]
    logError(`HTTP proxy error: ${path ?? '(unknown path)'}`, { timestamp: true })
    return
  }
  logError(message, options)
}

export default defineConfig({
  customLogger: logger,
  plugins: [vue()],
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
    proxy: {
      '/auth': 'http://localhost:3000',
      '/api': 'http://localhost:3000',
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
