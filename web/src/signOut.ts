// Wedding details this browser keeps between visits: the invitation studio's
// full preview, and guest filters named after families. On a shared or lost
// phone they would outlast the sign-in, so signing out clears them.
export function clearSavedWeddingData() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === 'shaadi-invitation-preview' || key.startsWith('shaadi-guest-filters:')) localStorage.removeItem(key)
    }
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('shaadi-family-preview:')) sessionStorage.removeItem(key)
    }
  } catch { /* Storage may be disabled, and then nothing was kept. */ }
}
