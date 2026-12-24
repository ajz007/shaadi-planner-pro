declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

import { forgetProfessionalCampaign } from './ProfessionalCampaign'

const choiceKey = 'spp-google-analytics'
const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id']
const creationKey = 'spp-guide-creation'
const sourceKey = 'spp-first-guide'
let localChoice: string | undefined
function forgetGuide() {
  try { sessionStorage.removeItem(sourceKey); sessionStorage.removeItem(creationKey) } catch { /* storage unavailable */ }
}
export function guideSource(first?: string): Record<string,string> {
  if (analyticsChoice() !== 'yes') { forgetGuide(); return {} }
  try {
    const stored = JSON.parse(sessionStorage.getItem(sourceKey) || 'null')
    const valid = (v: unknown): v is string => typeof v === 'string' && /^\/blog\/[a-z0-9-]{1,100}\/$/.test(v)
    const now = Date.now()
    if (valid(stored?.path) && Number.isFinite(stored.at) && stored.at <= now && now - stored.at < 86400000)
      return { first_guide: stored.path }
    forgetGuide()
    if (valid(first)) {
      sessionStorage.setItem(sourceKey, JSON.stringify({ path:first, at:now }))
      return { first_guide:first }
    }
  } catch { forgetGuide() }
  return {}
}

// Hold just a flag until the next measured public page. Never load GA in a private wedding.
export function rememberGuideCreation() {
  if (!guideSource().first_guide) return
  try { sessionStorage.setItem(creationKey,'yes') } catch { /* unavailable */ }
}
function reportGuideCreation() {
  try {
    if (sessionStorage.getItem(creationKey) === 'yes' && guideSource().first_guide) {
      sessionStorage.removeItem(creationKey)
      sendEvent('blog_wedding_created',{})
    }
  } catch { /* unavailable */ }
}

let initializedID = ''
// Whether a public or payment page is on screen. Elsewhere, such as the studio, analytics stays off.
let measuring = false

// Analytics is on by default; a visitor can switch it off under Privacy choices.
export function analyticsChoice() {
  if (localChoice) return localChoice
  try { return localStorage.getItem(choiceKey) ?? 'yes' } catch { return 'yes' }
}

export function rememberAnalytics(allow: boolean) {
  if (!allow) { forgetProfessionalCampaign(); revoke() }
  localChoice = undefined
  try { localStorage.setItem(choiceKey, allow ? 'yes' : 'no') } catch { localChoice = allow ? 'yes' : 'no' }
}

export function pauseAnalytics() {
  measuring = false
  if (initializedID) Reflect.set(window, 'ga-disable-' + initializedID, true)
}

// Events wait here until the page has set up Google Analytics, which happens
// only for visitors who allowed it; otherwise they are never sent.
const pendingEvents: [string, Record<string, unknown>][] = []

function revoke() {
  pauseAnalytics()
  pendingEvents.length = 0
  forgetGuide()
}

if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('storage', event => {
  if (event.key && event.key !== choiceKey) return
  localChoice = undefined
  if (analyticsChoice() !== 'yes') revoke()
})

function sendEvent(name: string, params: Record<string, unknown>) {
  if (analyticsChoice() !== 'yes') return revoke()
  window.gtag?.('event', name, { ...guideSource(), ...params, send_to: initializedID, event_callback: () => { if (!measuring) pauseAnalytics() } })
}

// Records a storefront event, such as a purchase, for Google Analytics and
// the Google Ads conversions imported from it.
export function trackStorefrontEvent(name: string, params: Record<string, unknown>) {
  if (analyticsChoice() !== 'yes') return revoke()
  if (initializedID && !Reflect.get(window, 'ga-disable-' + initializedID)) sendEvent(name, params)
  else if (pendingEvents.length < 10) pendingEvents.push([name, params])
}

export function trackStorefrontPage(id: string, path: string) {
  if (analyticsChoice() !== 'yes') return revoke()
  measuring = true
  const location = start(id, path)
  window.gtag?.('event', 'page_view', { ...location, ...guideSource(), send_to: id })
  reportGuideCreation()
  for (const [name, params] of pendingEvents.splice(0)) sendEvent(name, params)
}

// Turns Google Analytics on for a checkout opened inside the private studio,
// for visitors who allow it. It is told the payment page's address and a fixed
// title, never the wedding's, and goes off again once the event is sent
// (sendEvent). Returns false when there is nothing to send to.
export async function startCheckoutAnalytics() {
  if (measuring || analyticsChoice() !== 'yes') return measuring
  const response = await fetch('/api/storefront-analytics')
  const id = response.status === 200 ? (await response.json())?.measurementID : ''
  if (analyticsChoice() !== 'yes' || typeof id !== 'string' || !/^G-[A-Z0-9]+$/.test(id)) return false
  start(id, '/shop/purchase', { page_title: 'Checkout' })
  return true
}

function start(id: string, path: string, extra: Record<string, unknown> = {}) {
  const page = new URL(path, window.location.origin)
  const query = new URLSearchParams(window.location.search)
  for (const key of campaignKeys) {
    const value = query.get(key)
    if (value && /^[\w.-]{1,120}$/.test(value)) page.searchParams.set(key, value)
  }
  const referrer = document.referrer ? new URL(document.referrer).origin + '/' : ''
  const location = { page_location: page.href, page_referrer: referrer }
  Reflect.set(window, 'ga-disable-' + id, false)
  window.dataLayer ??= []
  const gtag = window.gtag ??= function () { window.dataLayer?.push(arguments) }
  if (initializedID !== id) {
    initializedID = id
    gtag('js', new Date())
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
    script.referrerPolicy = 'origin'
    document.head.append(script)
  }
  gtag('config', id, {
    ...location,
    ...extra,
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  })
  return location
}
