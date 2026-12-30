import { useEffect } from 'react'
import '@fontsource/marcellus/400.css'
import '@fontsource/mukta/400.css'
import '@fontsource/mukta/600.css'
import '@fontsource/mukta/700.css'
import { ProfessionalPublicCTA, measureProfessional, rupees, supportEmail, useProfessionalOffer, useProfessionalPublic } from './ProfessionalPublicActions'
import { SiteNav } from './SiteNav'
import { PlannerVideoLink, plannerGuide } from './PlannerVideoLink'
import { WhatsAppLink, whatsAppDisplay } from './WhatsAppLink'
import dashboard from './planner-page/dashboard.webp'
import guests from './planner-page/guests.webp'
import pickups from './planner-page/pickups.webp'
import rooms from './planner-page/rooms.webp'
import vendors from './planner-page/vendors.webp'
import team from './planner-page/team.webp'
import client from './planner-page/client.webp'
import './professional-planner.css'

const demo = '/for-wedding-planners/demo'
const wedding = demo + '#owner/aarav-meera/'
// The pictures come from the demo itself: scripts/planner-page-pictures.mjs retakes them.
const features = [
  { title: 'Guests and RSVPs', detail: 'Bring the list from Excel and send each family its own RSVP link. See who is coming to which function.', picture: guests, href: wedding + 'guest-list', action: 'See the guest list' },
  { title: 'Airport and station pickups', detail: 'Match arrivals with cars and drivers, and see which driver hasn’t confirmed.', picture: pickups, href: wedding + 'transportation', action: 'See the pickups' },
  { title: 'Hotel rooms', detail: 'Give every family a room, and see who still doesn’t have one.', picture: rooms, href: wedding + 'accommodation', action: 'See the rooms' },
  { title: 'Vendors and payments', detail: 'Each contract, what you have paid and what is still due.', picture: vendors, href: wedding + 'vendor-payments', action: 'See the payments' },
  { title: 'Your team', detail: 'Staff see their own tasks and only the weddings you give them. Budgets stay hidden unless you allow it.', picture: team, href: demo + '#staff', action: 'See what staff see' },
  { title: 'A page for your client', detail: 'The family follows progress on a private page under your business name. You choose what it shows.', picture: client, href: demo + '#client', action: 'See what clients see' },
] as const

// Google refuses sign-in inside the browsers built into these apps.
const insideSocialApp = /Instagram|FBAN|FBAV/.test(navigator.userAgent)

export function ProfessionalPlannerLanding() {
  const session = useProfessionalPublic()
  const { offer } = useProfessionalOffer()
  useEffect(() => {
    document.title = 'For Wedding Planners | Shaadi Planner Pro'
    // The page search engines list; index.html describes the family product.
    document.querySelector('meta[name=description]')?.setAttribute('content',
      'Run every client wedding from one place: guests, RSVPs, rooms, pickups, vendors and your team. Your first client wedding is free. Try the demo without signing in.')
  }, [])
  const packs = offer?.published ? offer.packs : []
  const single = packs.find(pack => pack.quantity === 1)
  const several = packs.filter(pack => pack.quantity > 1)
  const askOnWhatsApp = (placement: string) => ({
    message: 'Hi, I’m a wedding planner and I have a question about Shaadi Planner Pro.',
    onClick: () => measureProfessional('planner_whatsapp_click', placement),
  })

  return <main className="public-shell professional-landing">
    <SiteNav planner />
    <section className="public-hero professional-hero" aria-labelledby="professional-title">
      <div className="public-hero-copy">
        <p className="professional-audience">For wedding planners</p>
        <h1 id="professional-title">Run every client wedding from one place</h1>
        <p className="public-intro">Guests, rooms, pickups, vendors and your team’s tasks, for all your weddings. See what is late before your client does.</p>
        <p className="professional-offer"><strong>Your first client wedding is free.</strong>{single && <> After that, {rupees(single.amount)} per wedding. No monthly fee.</>}</p>
        <div className="public-actions">
          <ProfessionalPublicCTA session={session} placement="hero" />
          <a className="professional-second" href={demo} onClick={() => measureProfessional('planner_demo_click', 'agency_hero')}>Try the demo</a>
        </div>
        {insideSocialApp && <p className="professional-in-app">Google sign-in may not work inside this app. Open this page in Chrome or Safari from the menu at the top, or <WhatsAppLink {...askOnWhatsApp('in_app_note')}>message us on WhatsApp</WhatsAppLink>.</p>}
        <p className="professional-hero-links">
          <PlannerVideoLink />
          <WhatsAppLink {...askOnWhatsApp('hero')}>Ask us on WhatsApp</WhatsAppLink>
        </p>
      </div>
      <figure className="professional-phone">
        <div><img src={dashboard} width={748} height={1520} alt="The agency dashboard on a phone: late tasks, tasks due this week, guests awaiting a reply, and who each late task belongs to." /></div>
        <figcaption>A sample agency with made-up weddings</figcaption>
      </figure>
    </section>

    <section className="professional-section" aria-labelledby="professional-capabilities">
      <h2 id="professional-capabilities">What you can manage</h2>
      <div className="professional-features">
        {features.map(({ title, detail, picture, href, action }) => <article key={title}>
          <div className="professional-picture"><img src={picture} width={748} height={732} loading="lazy" decoding="async" alt="" /></div>
          <h3>{title}</h3>
          <p>{detail}</p>
          <a href={href} onClick={() => measureProfessional('planner_demo_click', title)}>{action} <span aria-hidden="true">→</span></a>
        </article>)}
      </div>
    </section>

    <section className="professional-section professional-start" aria-labelledby="professional-start-title">
      <div>
        <h2 id="professional-start-title">How to start</h2>
        <ol>
          <li><strong>Tell us about your business.</strong> Sign in with Google and give your business name and how many weddings you do.</li>
          <li><strong>We check your request.</strong> We open each account ourselves, then contact you.</li>
          <li><strong>Add your first client wedding, free.</strong> Bring in the guest list and invite your team.</li>
        </ol>
        <p><a href={plannerGuide}>See every step, with videos</a></p>
      </div>
      <div className="professional-status">
        <h3>What it costs</h3>
        <dl>
          <div><dt>First client wedding</dt><dd>Free</dd></div>
          {single && <div><dt>Each wedding after that</dt><dd>{rupees(single.amount)}</dd></div>}
          {several.map(pack => <div key={pack.quantity}><dt>{pack.quantity} weddings together</dt><dd>{rupees(pack.amount)}</dd></div>)}
        </dl>
        <p>You pay per wedding, not every month. You don’t pay anything to sign up.</p>
        <ProfessionalPublicCTA session={session} placement="pilot_details" />
        <p><a href="/for-wedding-planners/pricing" onClick={() => measureProfessional('planner_pricing_click', 'pilot_details')}>See what is included</a></p>
      </div>
    </section>

    <section className="professional-section professional-questions" aria-labelledby="professional-questions-title">
      <h2 id="professional-questions-title">Common questions</h2>
      <details><summary>Do guests or clients need to install anything?</summary><p>No. Guests reply from a link, without signing in. Your client opens their page in a browser and signs in with Google.</p></details>
      <details><summary>Can my staff use it?</summary><p>Yes. Invite them by their Google email. They see the weddings you give them, and budgets only if you allow it.</p></details>
      <details><summary>Can I use my existing guest list?</summary><p>Yes. You can bring it in from an Excel or CSV file.</p></details>
      <details><summary>How do I pay after the free wedding?</summary><p>{offer?.onSale ? 'You buy more weddings from your agency page.' : 'Message us on WhatsApp or email, and we’ll add more weddings to your account.'}</p></details>
      <details><summary>Can I make invitations for my clients too?</summary><p>Yes. <a href="/invitations">See the invitation designs</a>.</p></details>
    </section>

    <section className="professional-section professional-contact" aria-labelledby="professional-contact-title">
      <div>
        <h2 id="professional-contact-title">Want to ask something first?</h2>
        <p>Message us on WhatsApp at {whatsAppDisplay}, or email <a href={'mailto:' + supportEmail} onClick={() => measureProfessional('planner_pilot_contact_click', 'email')}>{supportEmail}</a>.</p>
      </div>
      <WhatsAppLink className="professional-whatsapp" {...askOnWhatsApp('contact')}>Message us on WhatsApp</WhatsAppLink>
    </section>
  </main>
}
