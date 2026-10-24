import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Content script: one self-contained IIFE injected on demand with
// chrome.scripting.executeScript({ files: ['assets/content.js'] }).
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/assets',
    emptyOutDir: false,
    target: 'es2022',
    lib: {
      entry: resolve(__dirname, 'src/content/index.ts'),
      name: 'OpenChromeContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
  },
})
