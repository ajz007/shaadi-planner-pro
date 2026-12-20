// Counts steps of the invitation funnel on our own server. Each step is
// reported at most once per browser tab, with the campaign source that
// brought the visitor (utm_source), and nothing else about them.
export type FunnelStep = 'landing_view' | 'design_preview' | 'try_names' | 'start_click' | 'guest_edit' | 'guest_save' | 'wedding_created' | 'studio_open' | 'video_render' | 'preview_link' | 'pack_checkout' | 'invitation_published' | 'upgrade_checkout'

const sourceKey = 'spp-funnel-source'
const seenKey = 'spp-funnel-seen'

function remembered(key: string) {
  try { return sessionStorage.getItem(key) ?? '' } catch { return '' }
}

function remember(key: string, value: string) {
  try { sessionStorage.setItem(key, value) } catch { /* Count again on the next page instead. */ }
}

// Ad clicks often arrive without utm_source: Google Ads auto-tagging adds only
// gclid (or gbraid/wbraid on iOS), and Meta adds fbclid. Those are named here
// so paid visits don't count as direct.
function adSource(query: URLSearchParams) {
  if (query.has('gclid') || query.has('gbraid') || query.has('wbraid')) return 'google-ads'
  if (query.has('fbclid')) return 'meta-ads'
  return ''
}

export function funnelSource() {
  const query = new URLSearchParams(window.location.search)
  const source = query.get('utm_source')?.toLowerCase() || adSource(query)
  if (/^[a-z0-9_.-]{1,40}$/.test(source)) remember(sourceKey, source)
  return remembered(sourceKey)
}

export function trackFunnel(step: FunnelStep) {
  const seen = remembered(seenKey).split(',')
  if (seen.includes(step)) return
  remember(seenKey, [...seen.filter(Boolean), step].join(','))
  void fetch('/api/funnel', {
    method: 'POST', keepalive: true, credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ step, source: funnelSource() }),
  }).catch(() => {})
}
