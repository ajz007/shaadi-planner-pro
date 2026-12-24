import { useState, useSyncExternalStore } from 'react'

type InstallEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
const dismissedKey = 'spp-install-dismissed'
const listeners = new Set<() => void>()
let offer: InstallEvent | undefined
let installed = false
const changed = () => listeners.forEach(listener => listener())
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

const link = (rel: string, href: string) => document.head.append(Object.assign(document.createElement('link'), { rel, href }))
const meta = (name: string, content: string) => document.head.append(Object.assign(document.createElement('meta'), { name, content }))

// Only the planner itself can be installed. Guests open invitations and RSVP
// pages from the same site, and those must not offer to install a planner.
export function offerInstall() {
  link('manifest', '/app.webmanifest')
  link('apple-touch-icon', '/apple-touch-icon.png')
  meta('apple-mobile-web-app-title', 'Shaadi Planner')
  meta('theme-color', '#3e1929')
  // The browser offers once, soon after loading, often before My weddings is on screen.
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); offer = event as InstallEvent; changed() })
  window.addEventListener('appinstalled', () => { offer = undefined; installed = true; changed() })
}

const isApp = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
// iPads call themselves Macs, but Macs have no touch screen.
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const wasDismissed = () => { try { return localStorage.getItem(dismissedKey) !== null } catch { return false } }

// An offer works once.
async function acceptOffer() {
  const current = offer
  if (!current) return
  offer = undefined
  await current.prompt().catch(() => {})
  const { outcome } = await current.userChoice
  changed()
  return outcome
}

// The home page always says how to get the app, because someone came looking for it.
export function useInstall() {
  const current = useSyncExternalStore(subscribe, () => offer)
  const done = useSyncExternalStore(subscribe, () => installed)
  return {
    inApp: isApp(), done, install: current && (() => void acceptOffer()),
    device: isApple() ? 'apple' as const : /Android/.test(navigator.userAgent) ? 'android' as const : 'computer' as const,
  }
}

export function InstallApp() {
  const current = useSyncExternalStore(subscribe, () => offer)
  const done = useSyncExternalStore(subscribe, () => installed)
  const [hidden, setHidden] = useState(wasDismissed)
  if (done) return <p role="status" className="notice-saved">Installed. Open Shaadi Planner from your home screen or apps.</p>
  if (hidden || isApp() || (!current && !isApple())) return null
  function dismiss() {
    try { localStorage.setItem(dismissedKey, '1') } catch { /* It is offered again next time. */ }
    setHidden(true)
  }
  async function install() {
    if (await acceptOffer() === 'dismissed') dismiss()
  }
  return <section className="focus-card install-app" aria-labelledby="install-app-title">
    <img src="/icon-192.png" alt="" width="48" height="48" />
    <div><h2 id="install-app-title">Open your planner in one tap</h2>
      <p>{current ? 'Install it as an app. It opens on your weddings and always stays up to date.'
        : 'In your browser’s Share menu, choose Add to Home Screen. The first time you open it from there, you’ll sign in again.'}</p></div>
    <div className="focus-actions">
      {current && <button type="button" onClick={() => void install()}>Install</button>}
      <button type="button" className="focus-secondary" onClick={dismiss}>{current ? 'Not now' : 'Got it'}</button>
    </div>
  </section>
}

const watchConnection = (listener: () => void) => {
  window.addEventListener('online', listener); window.addEventListener('offline', listener)
  return () => { window.removeEventListener('online', listener); window.removeEventListener('offline', listener) }
}
export function ConnectionNotice() {
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine)
  // The empty region stays, so screen readers announce what appears in it.
  return <div role="status" className="connection-notice">{!online && <p><strong>You’re offline.</strong> This page may be out of date, and changes won’t save until you’re connected.</p>}</div>
}
