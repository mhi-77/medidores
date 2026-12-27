import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En desarrollo, Vite sirve las pantallas y le pasa /api al Worker local (npm run dev:api).
export default defineConfig({
  plugins: [react()],
  // Mes en que se publica (AAAA-MM), para los créditos.
  define: {
    'import.meta.env.VITE_ACTUALIZADA': JSON.stringify(new Date().toLocaleDateString('sv', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(0, 7)),
  },
  server: { proxy: { '/api': 'http://localhost:8787' } },
})
