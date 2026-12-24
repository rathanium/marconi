import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Older Android WebViews (Chrome 80+) must be able to run the app.
  build: { target: ['es2020', 'chrome80'] },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      // Registered in main.tsx on the web only: service workers inside the Android app break loading.
      injectRegister: null,
      manifest: {
        name: 'Marconi',
        short_name: 'Marconi',
        description: 'Chat and call your friends',
        theme_color: '#0f766e',
        background_color: '#0b1416',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
