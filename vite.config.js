import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En desarrollo, Vite sirve las pantallas y le pasa /api al Worker local (npm run dev:api).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:8787' } },
})
