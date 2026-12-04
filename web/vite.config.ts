import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // caminhos relativos: o build funciona em qualquer endereço (GitHub Pages)
  base: './',
  plugins: [react()],
  // o site publicado é a pasta docs/ do repositório (GitHub Pages: main /docs)
  build: { outDir: '../docs', emptyOutDir: true, chunkSizeWarningLimit: 2500 },
  server: { fs: { allow: ['..'] } },
})
