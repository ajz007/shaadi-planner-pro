import { useEffect } from 'react'
import { SiteNav } from './SiteNav'
import { ProfessionalPublicCTA, measureProfessional, rupees, useProfessionalOffer, useProfessionalPublic } from './ProfessionalPublicActions'
import '@fontsource/marcellus/400.css'
import '@fontsource/mukta/400.css'
import '@fontsource/mukta/600.css'
import '@fontsource/mukta/700.css'
import './professional-planner.css'
import './professional-public.css'

export function ProfessionalPricing() {
  const session = useProfessionalPublic()
  const { offer, failed } = useProfessionalOffer()
  useEffect(() => {
    document.title = 'Professional Wedding Planner Pricing | Shaadi Planner Pro'
  }, [])
  return <main className="public-shell professional-landing">
    <SiteNav planner />
    <section className="professional-public-heading">
      <a href="/for-wedding-planners">← For wedding planners</a>
      <h1>Pay for your client weddings, not every month.</h1>
      <p><strong>Your first client wedding is free</strong> once your agency is approved. After that, one wedding credit unlocks one full client wedding. Unused credits do not expire.</p>
      <div className="public-actions"><ProfessionalPublicCTA session={session} placement="pricing_header" /><a className="public-sample-link" href="/for-wedding-planners/demo" onClick={() => measureProfessional('planner_demo_click', 'pricing')}>Try the demo</a></div>
    </section>
    <section className="professional-section" aria-labelledby="professional-package-title">
      <h2 id="professional-package-title">Prices</h2>
      {offer?.published && offer.packs.length > 0 ? <>
        <p>{offer.onSale ? 'Published package prices. Approved organization owners can purchase credits in their workspace.' : 'Your first client wedding is free. Online payment isn’t open yet, so contact us when you need more credits.'}</p>
        <div className="professional-price-grid">{offer.packs.map(pack => <article className="professional-price-card" key={pack.quantity}>
          <h3>{pack.quantity} {pack.quantity === 1 ? 'wedding credit' : 'wedding credits'}</h3>
          <strong className="professional-price">{rupees(pack.amount)}</strong>
          <p>{rupees(pack.amount / pack.quantity)} per wedding · one-time purchase</p>
          <ProfessionalPublicCTA session={session} placement="pricing_pack" />
        </article>)}</div>
        <p className="agency-demo-note">Prices are subject to the final checkout quote. No payment on this page.</p>
      </> : <article className="professional-price-card"><h3>Your first wedding is free</h3><p>{!offer && !failed ? 'Checking package availability…' : 'Credit package pricing is not publicly available yet. Contact us to discuss how many weddings you manage.'}</p><p>Signing up is free, and so is your first client wedding. It’s added when you’re approved and create your organization.</p><ProfessionalPublicCTA session={session} placement="pricing_pilot" /></article>}
    </section>
    <section className="professional-section"><h2>What one credit covers</h2><div className="professional-price-grid">
      <article className="professional-price-card"><h3>Full wedding planner</h3><p>Guest lists, household RSVPs, room allocation, transport, budget, vendors and run sheets.</p></article>
      <article className="professional-price-card"><h3>Your organization</h3><p>Portfolio, reusable templates, assigned staff and operational deadlines across your wedding projects.</p></article>
      <article className="professional-price-card"><h3>Client communication</h3><p>Private published progress portal and wedding invitation features. Client visibility remains under your control.</p></article>
    </div></section>
    <section className="professional-section professional-pricing-faq"><h2>Questions about wedding credits</h2>
      <details><summary>Are credits a subscription?</summary><p>No. Each credit is redeemed for one client wedding project. Unused credits do not expire.</p></details>
      <details><summary>Can I try the planner before buying?</summary><p>Yes. Your first client wedding is free. Send us your business details. Once you’re approved, one free wedding credit is added when you create your organization. Each planner gets one. You can also explore the sample agency now, without signing in.</p></details>
      <details><summary>What happens after a wedding?</summary><p>Access follows the existing wedding retention policy. Export your data before access ends. A spent credit does not become available again simply because the wedding is over.</p></details>
      <details><summary>What about my personal weddings?</summary><p>Personal weddings and Family Passes remain separate from professional organization projects.</p></details>
      <details><summary>Where are payments made?</summary><p>Approved organization owners buy from their agency page when purchases are enabled, using the verified Razorpay checkout. See <a href="/refunds">refund information</a> and confirm terms before purchase.</p></details>
    </section>
    <section className="professional-public-bottom"><div><h2>Find out whether it fits your agency</h2><p>Tell us how many weddings you manage and what your team needs.</p></div><ProfessionalPublicCTA session={session} placement="pricing_footer" /></section>
  </main>
}
