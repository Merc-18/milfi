import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { registerSW } from 'virtual:pwa-register'
import { watchConnection } from './store/connectionStore.js'
import { watchInstall } from './pwa/install.js'
import { hasUnsavedForm, watchUnsavedForms } from './pwa/unsavedForms.js'

// Before React mounts: the install event can fire as soon as the page loads.
watchInstall()
watchConnection()
watchUnsavedForms()

// autoUpdate: when a new deployment's service worker activates, the page reloads
// itself, so no browser keeps showing an older version. Updates are also checked
// when the app returns to the foreground and every hour, but never while a form
// with typed changes is on screen (the reload would discard them) or offline.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    const check = () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false || hasUnsavedForm()) return
      registration.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    setInterval(check, 60 * 60 * 1000)
  },
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
