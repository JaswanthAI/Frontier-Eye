import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Proxy /api/* → backend for dev (avoids CORS in dev builds)
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/camera': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  // VITE_API_URL can override the backend URL (set in .env.local for prod)
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version),
  },
})
