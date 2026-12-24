import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import './index.css'
import App from './App.tsx'
import { Capacitor } from '@capacitor/core'

// Web only: the Android app loads from inside the APK and must not use a service worker.
if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {})
}

/** Shows what went wrong instead of a blank screen. */
class Crash extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(e: unknown) {
    return { err: e instanceof Error ? `${e.message}\n${e.stack ?? ''}`.slice(0, 1200) : String(e) }
  }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div style={{ padding: 24, color: '#e8ebf2', font: '14px/1.5 sans-serif' }}>
        <b>COHA ran into a problem.</b>
        <br />
        Please send a screenshot of this screen.
        <pre style={{ whiteSpace: 'pre-wrap', color: '#f28b82', fontSize: 12 }}>{this.state.err}</pre>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
      <App />
    </Crash>
  </StrictMode>,
)
