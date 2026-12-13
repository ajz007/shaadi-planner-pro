import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { analyticsChoice, pauseAnalytics, rememberAnalytics, trackStorefrontPage } from './shopAnalytics'
import { marketingChoice, rememberAttribution, rememberMarketing, setPixelConsent, trackPage, trackProduct } from './shopMeta'
import './shop-measurement.css'

const ShopPixel = createContext('')

export function useShopPixel() {
  return useContext(ShopPixel)
}

export function ShopMeasurement({ pageKey, analyticsPath, item, demo, children }: {
  pageKey?: string
  analyticsPath?: string
  item?: { id: string; amount: number }
  demo: boolean
  children: ReactNode
}) {
  const [id, setId] = useState('')
  const [choice, setChoice] = useState(marketingChoice)
  const [analyticsID, setAnalyticsID] = useState('')
  const [googleChoice, setGoogleChoice] = useState(analyticsChoice)
  const [choosing, setChoosing] = useState(false)
  const lastPage = useRef('')
  const enabled = Boolean(pageKey)
  const pixelID = enabled && choice === 'yes' ? id : ''
  const analyticsEnabled = Boolean(analyticsPath)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    fetch('/api/excel/shop', { signal: controller.signal })
      .then(response => { if (response.ok) return response.json() })
      .then(data => { if (data?.metaPixelID) setId(data.metaPixelID) })
      .catch(() => {})
    const syncChoice = () => setChoice(marketingChoice())
    window.addEventListener('storage', syncChoice)
    return () => {
      controller.abort()
      window.removeEventListener('storage', syncChoice)
    }
  }, [enabled])

  useEffect(() => {
    if (!analyticsEnabled) return
    const controller = new AbortController()
    fetch('/api/storefront-analytics', { signal: controller.signal })
      .then(response => { if (response.status === 200) return response.json() })
      .then(data => {
        if (typeof data?.measurementID === 'string' && /^G-[A-Z0-9]+$/.test(data.measurementID)) {
          setAnalyticsID(data.measurementID)
        }
      })
      .catch(() => {})
    const syncChoice = () => setGoogleChoice(analyticsChoice())
    window.addEventListener('storage', syncChoice)
    return () => {
      controller.abort()
      window.removeEventListener('storage', syncChoice)
    }
  }, [analyticsEnabled])

  useEffect(() => {
    if (!analyticsPath || !analyticsID || googleChoice !== 'yes') return
    trackStorefrontPage(analyticsID, analyticsPath)
    return pauseAnalytics
  }, [analyticsID, analyticsPath, googleChoice])

  useLayoutEffect(() => {
    setPixelConsent(Boolean(pixelID))
    if (!pixelID) lastPage.current = ''
    return () => setPixelConsent(false)
  }, [pixelID])

  useEffect(() => {
    if (!pixelID || !pageKey || lastPage.current === pageKey) return
    lastPage.current = pageKey
    rememberAttribution()
    trackPage(pixelID, demo)
    if (item) trackProduct(pixelID, item, 'ViewContent')
  }, [pixelID, pageKey, demo, item])

  const showMeta = enabled && Boolean(id)
  const showGoogle = analyticsEnabled && Boolean(analyticsID)
  function decide(meta: boolean | undefined, google: boolean | undefined) {
    if (meta !== undefined) { rememberMarketing(meta); setChoice(meta ? 'yes' : 'no') }
    if (google !== undefined) { rememberAnalytics(google); setGoogleChoice(google ? 'yes' : 'no') }
    setChoosing(false)
  }

  function saveChoices(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    decide(showMeta ? form.has('meta') : undefined, showGoogle ? form.has('google') : undefined)
  }

  return <ShopPixel.Provider value={pixelID}>
    {children}
    {choosing && (showMeta || showGoogle) && <aside className="shop-measurement" aria-labelledby="privacy-choices-title">
      <form onSubmit={saveChoices}>
        <strong id="privacy-choices-title">Your privacy choices</strong>
        <p>These are on unless you switch them off. Your wedding details are never shared. <a href="/privacy">Privacy details</a></p>
        {showGoogle && <label className="shop-measurement-choice">
          <input type="checkbox" name="google" defaultChecked={googleChoice === 'yes'} />
          <span><strong>Site analytics</strong> (Google Analytics): which pages and steps people use on the home page, shop and payment pages.</span>
        </label>}
        {showMeta && <label className="shop-measurement-choice">
          <input type="checkbox" name="meta" defaultChecked={choice === 'yes'} />
          <span><strong>Ad measurement</strong> (Meta): which ads lead to visits, demo views and purchases. A purchase can be matched using a scrambled (hashed) copy of the receipt email.</span>
        </label>}
        <div className="shop-measurement-actions">
          <button type="button" onClick={() => setChoosing(false)}>Cancel</button>
          <button type="submit">Save choices</button>
        </div>
      </form>
    </aside>}
    {!choosing && (showMeta || showGoogle) && <div className="shop-measurement-settings">
      <button type="button" onClick={() => setChoosing(true)}>Privacy choices</button>
    </div>}
  </ShopPixel.Provider>
}
