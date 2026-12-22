import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'PhotoList LATAM',
        short_name: 'PhotoList',
        description: 'Foto → precios de reventa en MercadoLibre',
        lang: 'es',
        theme_color: '#FFE600',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ],
  server: {
    port: 5173
  },
  test: {
    environment: 'jsdom',
    env: { VITE_MOCK: 'false', VITE_API_BASE_URL: 'https://api.test' }
  }
})
