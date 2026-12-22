import { Component } from 'react'
import type { ReactNode } from 'react'

const reloadKey = 'spp-reloaded-for-update'

// After a deploy, a page that was open (or cached) still runs the old code,
// whose separately loaded parts no longer exist on the server. Reload once
// to get the new version; the guard stops a loop if the server is the problem.
export function reloadForUpdate() {
  try {
    const last = Number(sessionStorage.getItem(reloadKey) ?? 0)
    if (Date.now() - last < 30_000) return false
    sessionStorage.setItem(reloadKey, String(Date.now()))
  } catch { return false }
  window.location.reload()
  return true
}

window.addEventListener('vite:preloadError', event => {
  if (reloadForUpdate()) event.preventDefault()
})

// Shows a way out instead of a blank page when a screen fails to load or crashes.
// Moving elsewhere (a new resetKey) tries again.
export class AppErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    if (/dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message)) {
      reloadForUpdate()
    }
  }

  componentDidUpdate(previous: { resetKey: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <main className="public-shell">
      <h1>This page didn’t load</h1>
      <p>Shaadi Planner Pro may have just been updated. Reload the page to continue. Nothing you saved is lost.</p>
      <p><button type="button" onClick={() => window.location.reload()}>Reload</button> <a href="/">Go to the home page</a></p>
    </main>
  }
}
