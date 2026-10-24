import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Served by the testbed Go server at /spa/. /testbed.css and /testbed.js live
// in testbed/pages and are served from the site root, so they are left alone.
export default defineConfig({
  base: '/spa/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 8701,
    proxy: {
      '/testbed.css': 'http://localhost:8700',
      '/testbed.js': 'http://localhost:8700',
      '/api': 'http://localhost:8700',
    },
  },
})
