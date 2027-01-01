import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    // Raise warning threshold — pages are large by design (surveillance app)
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/recharts')) {
            return 'vendor-charts';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (id.includes('node_modules/')) {
            return 'vendor-misc';
          }
          // Page chunk groups
          if (id.includes('DashboardPage') || id.includes('LiveSurveillancePage') || id.includes('CameraManagementPage')) {
            return 'pages-core';
          }
          if (id.includes('AIDetectionPage') || id.includes('VideoEnhancementPage') || id.includes('PersonMatchingPage') || id.includes('BorderMonitoringPage')) {
            return 'pages-intel';
          }
          if (id.includes('AlertsPage') || id.includes('VehiclesPage') || id.includes('IncidentInvestigationPage') || id.includes('EventHistoryPage')) {
            return 'pages-incidents';
          }
          if (id.includes('InfrastructureHealthPage') || id.includes('AnalyticsPage') || id.includes('ReportsPage') || id.includes('SettingsPage')) {
            return 'pages-admin';
          }
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      // Proxy /api/* → backend for dev (avoids CORS in dev builds)
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/camera': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        ws: true,
      },
      '/static': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  // VITE_API_URL can override the backend URL (set in .env.local for prod)
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version),
  },
})
