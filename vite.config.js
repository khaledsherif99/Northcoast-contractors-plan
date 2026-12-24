import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/Northcoast-contractors-plan/',
  plugins: [
    react(),
    VitePWA({
      filename: 'sw.js', // the old page's file name, so phones that have it get this one
      registerType: 'prompt',
      manifestFilename: 'manifest.json',
      workbox: { globPatterns: ['**/*.{js,css,html,png,woff2}'], cleanupOutdatedCaches: true, importScripts: ['push.js'] },
      manifest: {
        // opened from the Home Screen it looks like an app: no browser bar
        id: './', name: 'SCAS Residential', short_name: 'SCAS', description: 'Construction progress, invoices and VO for SCAS Residential projects',
        start_url: './', scope: './', display: 'standalone', orientation: 'any', background_color: '#eef2f5', theme_color: '#1d5f8e',
        icons: [192, 512].map((s) => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any' })),
      },
    }),
  ],
  test: { environment: 'jsdom', setupFiles: './tests/setup.js', env: { VITE_EMULATOR: '1' } },
})
