import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Built output is committed under ../public/elsevier-board so the site's
// existing "no build command" Cloudflare setup serves it unchanged.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: '../public/elsevier-board', emptyOutDir: true, sourcemap: false },
})
