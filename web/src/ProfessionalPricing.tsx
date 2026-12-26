import { useEffect, useState } from 'react'
import { SiteNav } from './SiteNav'
import { ProfessionalPublicCTA, measureProfessional, useProfessionalPublic } from './ProfessionalPublicActions'
import './professional-planner.css'
import './professional-public.css'

type Pack = { quantity: number; amount: number }
type Offer = { published: boolean; onSale: boolean; packs: Pack[] }
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100)

export function ProfessionalPricing() {
  const session = useProfessionalPublic()
  const [offer, setOffer] = useState<Offer>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    document.title = 'Professional Wedding Planner Pricing | Shaadi Planner Pro'
    const controller = new AbortController()
    fetch('/api/professional-pricing', { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Pricing unavailable')
      return response.json() as Promise<Offer>
    }).then(result => { if (!controller.signal.aborted) setOffer(result) }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [])
  return <main className="public-shell professional-landing">
    <SiteNav />
    <section className="professional-public-heading">
      <a href="/for-wedding-planners">← For wedding planners</a>
      <h1>Pay for your client weddings, not every month.</h1>
      <p><strong>Your first client wedding is free</strong> once your agency is approved. After that, one wedding credit unlocks one full client wedding. Unused credits do not expire.</p>
      <div className="public-actions"><ProfessionalPublicCTA session={session} placement="pricing_header" /><a className="public-sample-link" href="/for-wedding-planners/demo" onClick={() => measureProfessional('planner_demo_click', 'pricing')}>Explore sample agency</a></div>
    </section>
    <section className="professional-section" aria-labelledby="professional-package-title">
      <h2 id="professional-package-title">Professional credit packs</h2>
      {offer?.published && offer.packs.length > 0 ? <>
        <p>{offer.onSale ? 'Published package prices. Approved organization owners can purchase credits in their workspace.' : 'These are our pilot prices. Your first client wedding is free. Online payment isn’t open yet, so contact us when you need more credits.'}</p>
        <div className="professional-price-grid">{offer.packs.map(pack => <article className="professional-price-card" key={pack.quantity}>
          <h3>{pack.quantity} {pack.quantity === 1 ? 'wedding credit' : 'wedding credits'}</h3>
          <strong className="professional-price">{rupees(pack.amount)}</strong>
          <p>{rupees(pack.amount / pack.quantity)} per wedding · one-time purchase</p>
          <ProfessionalPublicCTA session={session} placement="pricing_pack" />
        </article>)}</div>
        <p className="agency-demo-note">Prices are subject to the final checkout quote. No payment on this page.</p>
      </> : <article className="professional-price-card"><h3>Pilot access</h3><p>{!offer && !failed ? 'Checking package availability…' : 'Credit package pricing is not publicly available yet. Contact us to discuss your wedding volume and pilot access.'}</p><p>Requesting access is free, and so is your first client wedding. We add it after you’re approved and create your organization.</p><ProfessionalPublicCTA session={session} placement="pricing_pilot" /></article>}
    </section>
    <section className="professional-section"><h2>What one credit covers</h2><div className="professional-price-grid">
      <article className="professional-price-card"><h3>Full wedding planner</h3><p>Guest lists, household RSVPs, room allocation, transport, budget, vendors and run sheets.</p></article>
      <article className="professional-price-card"><h3>Your organization</h3><p>Portfolio, reusable templates, assigned staff and operational deadlines across your wedding projects.</p></article>
      <article className="professional-price-card"><h3>Client communication</h3><p>Private published progress portal and wedding invitation features. Client visibility remains under your control.</p></article>
    </div></section>
    <section className="professional-section professional-pricing-faq"><h2>Questions about wedding credits</h2>
      <details><summary>Are credits a subscription?</summary><p>No. Each credit is redeemed for one client wedding project. Unused credits do not expire.</p></details>
      <details><summary>Can I try the planner before buying?</summary><p>Yes. Your first client wedding is free. Request pilot access, and once you’re approved and create your organization, we add one free wedding credit to it. Each planner gets one. You can also explore the sample agency now, without signing in.</p></details>
      <details><summary>What happens after a wedding?</summary><p>Access follows the existing wedding retention policy. Export your data before access ends. A spent credit does not become available again simply because the wedding is over.</p></details>
      <details><summary>What about my personal weddings?</summary><p>Personal weddings and Family Passes remain separate from professional organization projects.</p></details>
      <details><summary>Where are payments made?</summary><p>Approved organization owners buy from their agency page when purchases are enabled, using the verified Razorpay checkout. See <a href="/refunds">refund information</a> and confirm terms before purchase.</p></details>
    </section>
    <section className="professional-public-bottom"><div><h2>Find out whether it fits your agency</h2><p>Tell us how many weddings you manage and what your team needs.</p></div><ProfessionalPublicCTA session={session} placement="pricing_footer" /></section>
  </main>
}
