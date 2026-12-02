import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import process from 'node:process'
import { buildStamp } from './src/presentation/buildStamp.js'

// Short commit shown in Acceso, to check which version a browser is running.
function appVersion() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7)
  try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return 'local' }
}

export default defineConfig({
  // Build code ddMMyyyyHHmmss in Lima time; with `npm run dev` it is the server start time.
  define: { 'import.meta.env.VITE_MILFI_VERSION': JSON.stringify(appVersion()), 'import.meta.env.VITE_MILFI_BUILD': JSON.stringify(buildStamp()) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from src/main.jsx so a new version reloads the page once it is active.
      injectRegister: false,
      // Manifest icons are precached by the plugin; the Apple icon is not in the manifest.
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Only the static shell is precached: page, compiled JS and CSS, manifest and icons.
        globPatterns: ['**/*.{js,css,html}'],
        // Opening any MilFi address offline loads the shell; it then says that data need a connection.
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/(auth|rest|storage|functions|realtime|graphql)\/v1\//],
        // Financial data are never cached: every request to another origin (the Supabase
        // project from VITE_SUPABASE_URL: Auth, REST, Storage, Functions) and every
        // Supabase-style path on this origin goes to the network only. Writes (POST, PATCH,
        // DELETE) are never matched by a route, so the service worker never touches them.
        // The Quicksand font is the one cross-origin static file kept, so the shell keeps its look.
        runtimeCaching: [
          { urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com', handler: 'StaleWhileRevalidate',
            options: { cacheName: 'milfi-font-css', expiration: { maxEntries: 4 } } },
          { urlPattern: ({ url }) => url.hostname === 'fonts.gstatic.com', handler: 'CacheFirst',
            options: { cacheName: 'milfi-font-files', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 8, maxAgeSeconds: 365 * 24 * 60 * 60 } } },
          { urlPattern: ({ sameOrigin }) => !sameOrigin, handler: 'NetworkOnly' },
          { urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(auth|rest|storage|functions|realtime|graphql)\/v1\//.test(url.pathname), handler: 'NetworkOnly' },
        ],
      },
      manifest: {
        id: '/',
        name: 'MilFi — Finanzas M&F',
        short_name: 'MilFi',
        description: 'Finanzas de Milton y Fiorella: gastos, presupuestos, metas y control de la pareja.',
        lang: 'es-PE',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        categories: ['finance'],
        theme_color: '#FDFAF7',
        background_color: '#FDFAF7',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // The same art inside the central safe circle (80 %), so no launcher mask cuts it.
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    })
  ],
})
