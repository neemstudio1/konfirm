import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 8080,
    strictPort: true,
    // Docker sur Windows ne transmet pas les changements de fichiers : on les cherche.
    watch: { usePolling: true, interval: 500 },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
})
