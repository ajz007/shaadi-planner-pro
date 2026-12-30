// Campaign label capture is restricted to the professional public pages and
// the existing Site analytics choice. Session storage survives same-tab OAuth
// on the same origin; it is not an identity, user ID or a cross-site cookie.
const key = 'spp-professional-campaign-v1'
const label = /^[A-Za-z0-9_.-]{1,80}$/
const lifetime = 24 * 60 * 60 * 1000
export type ProfessionalCampaign = { source: string; medium: string; campaign: string }

export function parseProfessionalCampaign(search: string): ProfessionalCampaign | undefined {
  const query = new URLSearchParams(search)
  const source = query.get('utm_source') || ''
  if (!label.test(source)) return
  const safe = (name: string) => {
    const value = query.get(name) || ''
    return label.test(value) ? value : ''
  }
  return { source, medium: safe('utm_medium'), campaign: safe('utm_campaign') }
}
function allowed() {
  try { return localStorage.getItem('spp-google-analytics') !== 'no' } catch { return false }
}
export function forgetProfessionalCampaign() {
  try { sessionStorage.removeItem(key) } catch { /* storage unavailable */ }
}
export function readProfessionalCampaign(now = Date.now()): ProfessionalCampaign | undefined {
  if (!allowed()) { forgetProfessionalCampaign(); return }
  try {
    const record = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (record && Number.isFinite(record.at) && record.at <= now && now - record.at < lifetime &&
      typeof record.source === 'string' && label.test(record.source) &&
      typeof record.medium === 'string' && (!record.medium || label.test(record.medium)) &&
      typeof record.campaign === 'string' && (!record.campaign || label.test(record.campaign))) {
      return { source: record.source, medium: record.medium, campaign: record.campaign }
    }
  } catch { /* invalid or unavailable storage */ }
  forgetProfessionalCampaign()
}
export function captureProfessionalCampaign(search = window.location.search, now = Date.now()) {
  if (!allowed()) { forgetProfessionalCampaign(); return }
  const route = window.location.pathname
  if (!['/for-wedding-planners', '/for-wedding-planners/demo', '/for-wedding-planners/pricing', '/for-wedding-planners/getting-started'].includes(route)) return
  if (readProfessionalCampaign(now)) return // first touch, not a later click
  const campaign = parseProfessionalCampaign(search)
  if (campaign) {
    try { sessionStorage.setItem(key, JSON.stringify({ ...campaign, at: now })) } catch { /* storage unavailable */ }
  }
}
