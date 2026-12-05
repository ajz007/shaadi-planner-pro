import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { WeddingPrice, rupees, weddingPass, type WeddingQuote } from '../Shop'
import { templates } from '../invitation/model'

// Pieces the home page and /invitations share, so both keep one look.

// One display face for the page, loaded without blocking it (Georgia shows
// until it arrives). The Devanagari face is cut to the two words it sets.
const fonts = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,500;1,600&family=Noto+Serif+Devanagari:wght@600&text=' +
  encodeURIComponent('शुभ विवाह') + '&display=swap'
const latinFonts = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,500;1,600&display=swap'

export function useWeddingFonts() {
  useEffect(() => {
    for (const href of [latinFonts, fonts]) {
      if (document.querySelector(`link[href="${href}"]`)) continue
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = href
      document.head.append(link)
    }
  }, [])
}

// Sections rise into place once, as they scroll into view. Without
// IntersectionObserver, or with reduced motion, they simply show.
export function useReveal() {
  useEffect(() => {
    const items = document.querySelectorAll<HTMLElement>('.home-reveal')
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach(item => item.classList.add('is-shown'))
      return
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add('is-shown')
        observer.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -8% 0px' })
    items.forEach(item => observer.observe(item))
    return () => observer.disconnect()
  }, [])
}

export type Prices = { pack?: number; offer?: WeddingQuote }

export function usePrices() {
  const [prices, setPrices] = useState<Prices>({})
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/excel/shop', { signal: controller.signal })
      .then(response => response.ok ? response.json() : undefined)
      .then(shop => setPrices({
        pack: shop?.invitationPackOnSale && shop.invitationPackAmount > 0 ? shop.invitationPackAmount : undefined,
        offer: shop?.firstWeddingOffer,
      }))
      .catch(() => {})
    return () => controller.abort()
  }, [])
  return prices
}

export function Pricing({ prices }: { prices: Prices }) {
  return <section className="home-pricing home-reveal" aria-labelledby="home-pricing-title">
    <div className="home-section-head">
      <p className="home-eyebrow">One payment · no subscription</p>
      <h2 id="home-pricing-title">Choose what your wedding needs</h2>
    </div>
    <div className="home-prices">
      <article className="home-price is-featured">
        <p className="home-price-name">Invitation Pack</p>
        <p className="home-price-amount">{prices.pack ? rupees(prices.pack) : 'Design free'}</p>
        <p className="home-price-note">{prices.pack ? 'once, to send. Designing is free.' : 'Publishing comes with the Family Pass.'}</p>
        <ul>
          <li>All {templates.length} designs, with your names and functions</li>
          <li>One link for everyone, with a WhatsApp preview card</li>
          <li>Save-the-date and invite videos without the preview mark</li>
        </ul>
        <a className="home-button" href="/invitations">Design your invitation</a>
      </article>
      <article className="home-price">
        <p className="home-price-name">Family Pass</p>
        <p className="home-price-amount">{prices.offer ? <WeddingPrice quote={prices.offer} /> : rupees(weddingPass.amount)}</p>
        <p className="home-price-note">for one wedding{prices.offer && prices.offer.amount < prices.offer.listAmount ? ', first wedding offer' : ''}</p>
        <ul>
          <li>Everything in the Invitation Pack</li>
          <li>A private RSVP link for every household</li>
          <li>Guests, rooms, pickups, tasks and budget, shared with family</li>
        </ul>
        <a className="home-button is-quiet" href="/shop/wedding-pass">See the Family Pass</a>
      </article>
      <article className="home-price">
        <p className="home-price-name">Excel planners</p>
        <p className="home-price-amount">From ₹699</p>
        <p className="home-price-note">download once, plan offline</p>
        <ul>
          <li>The Shaadi Planner workbook in English or Gujarati</li>
          <li>Checklists, vendor toolkit and WhatsApp message packs</li>
          <li>Import it into the web planner whenever you like</li>
        </ul>
        <a className="home-button is-quiet" href="/shop">Browse the shop</a>
      </article>
    </div>
  </section>
}

export const questions: [string, ReactNode][] = [
  ['Do guests need to install anything?', 'No. Guests open the invitation link on any phone. It works in WhatsApp’s own browser.'],
  ['Can I change the invitation after sending it?', 'Yes. Edit and publish again as often as you like; the same link shows the latest version.'],
  ['Can I try before paying?', 'Yes. Try every design with your own names, add your functions and watch preview videos. You pay only when you’re ready to send.'],
  ['Which payment methods work?', 'UPI, cards and net banking through Razorpay. It is a one-time payment, not a subscription.'],
  ['We already plan in Excel. Can we keep it?', <>Yes. Import your Shaadi Planner workbook into the web planner and export an updated copy whenever plans change. <a href="/#dashboard">See the workbook example</a>.</>],
  ['Who can see our guest list?', <>Only the people you invite to plan with you. See our <a href="/privacy">privacy policy</a>.</>],
]


export function Faq({ items, title = 'Questions families ask' }: { items: [string, ReactNode][]; title?: string }) {
  return <section className="home-faq home-reveal" aria-labelledby="home-faq-title">
    <div className="home-section-head"><h2 id="home-faq-title">{title}</h2></div>
    {items.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
  </section>
}
