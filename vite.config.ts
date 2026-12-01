import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base relativa para o app funcionar em qualquer endereço (GitHub Pages, subpasta, etc.)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: [
        fileURLToPath(new URL('./index.html', import.meta.url)),
        fileURLToPath(new URL('./avaliacao-whatsapp/index.html', import.meta.url)),
      ],
    },
  },
})
