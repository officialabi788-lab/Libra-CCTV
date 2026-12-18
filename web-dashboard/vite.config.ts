import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // GitHub Pages serves the site at /Libra-CCTV/ — asset URLs must be relative to it.
  base: '/Libra-CCTV/',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173 },
  build: { outDir: 'dist' }
})
