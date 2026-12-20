import { useEffect } from 'react'
import { SiteNav } from './SiteNav'
import { PlannerExploreLink } from './PlannerExploreLink'
import { analyticsChoice, trackStorefrontEvent } from './shopAnalytics'
import './professional-planner.css'

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'support@shaadiplannerpro.com'
const pilotEmail = 'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Wedding planner pilot enquiry') +
  '&body=' + encodeURIComponent('Hi Shaadi Planner Pro,\n\nI would like to explore the professional planner pilot.\n\nBusiness name:\nCity:\nApproximate weddings per year:\nWhat I would like help managing:\n\nThanks!')

const capabilities = [
  { title: 'Guest lists & RSVPs', detail: 'Import guest lists, track household responses and get function-wise attendance counts.', href: '/#demo/guest-list', action: 'Explore guest management' },
  { title: 'Rooms & arrivals', detail: 'Coordinate room allocations, stays, pickups and travel details for destination weddings.', href: '/#demo/transportation', action: 'Explore transport planning' },
  { title: 'Teams & responsibilities', detail: 'Share a wedding with co-organizers and family members, and assign responsibilities.', href: '/#demo/family-responsibilities', action: 'Explore responsibilities' },
  { title: 'Budgets & vendor coordination', detail: 'Track vendor comparisons, expenses, payments and the wedding budget; grant finance access selectively.', href: '/#demo', action: 'Explore the wedding planner' },
] as const

function measure(event: 'planner_pilot_contact_click' | 'planner_demo_click', placement: string) {
  if (analyticsChoice() === 'yes') trackStorefrontEvent(event, { placement })
}

export function ProfessionalPlannerLanding() {
  useEffect(() => {
    document.title = 'For Wedding Planners | Shaadi Planner Pro'
  }, [])

  return <main className="public-shell professional-landing">
    <SiteNav />
    <section className="public-hero professional-hero" aria-labelledby="professional-title">
      <div className="public-hero-copy">
        <p className="public-kicker">FOR WEDDING PLANNERS &amp; EVENT TEAMS</p>
        <h1 id="professional-title">Bring every wedding’s moving parts together.</h1>
        <p className="public-intro">Coordinate guests, stays, arrivals, RSVPs, vendors and family responsibilities in a shared Indian wedding planner.</p>
        <div className="public-actions">
          <a className="public-primary" href={pilotEmail} onClick={() => measure('planner_pilot_contact_click', 'hero')}>Enquire about the pilot</a>
          <PlannerExploreLink className="public-sample-link" href="/#demo" onClick={() => measure('planner_demo_click', 'hero')}>Explore sample wedding</PlannerExploreLink>
        </div>
        <p className="public-sample-note">The sample uses fictional data and needs no sign-in.</p>
      </div>
      <div className="professional-brief">
        <h2>One wedding, one shared plan</h2>
        <ul>
          <li><strong>Guest logistics</strong><span>RSVPs, hotels and transport</span></li>
          <li><strong>Team coordination</strong><span>Assignments and event schedules</span></li>
          <li><strong>Financial tracking</strong><span>Budgets and vendor payments</span></li>
          <li><strong>Client communication</strong><span>Digital invitations and guest links</span></li>
        </ul>
      </div>
    </section>

    <section className="professional-section" aria-labelledby="professional-capabilities">
      <h2 id="professional-capabilities">What you can use today</h2>
      <div className="public-grid professional-modules">
        {capabilities.map(({ title, detail, href, action }) => <article key={title}>
          <h3>{title}</h3>
          <p>{detail}</p>
          <PlannerExploreLink href={href} onClick={() => measure('planner_demo_click', title)}>{action} <span aria-hidden="true">→</span></PlannerExploreLink>
        </article>)}
      </div>
      <p className="professional-invitations">Also create digital invitations for your clients. <a href="/invitations">See invitation designs →</a></p>
    </section>

    <section className="professional-section professional-pilot" aria-labelledby="professional-pilot-title">
      <div>
        <h2 id="professional-pilot-title">Help shape the professional workspace</h2>
        <p>We’re inviting wedding planning firms to try the existing planner on a real wedding and tell us where it saves time or gets in the way.</p>
        <ol>
          <li>Tell us about your team and typical weddings.</li>
          <li>Try the shared wedding planner on a suitable project.</li>
          <li>Tell us what you need for repeat weddings and team access.</li>
        </ol>
      </div>
      <div className="professional-status">
        <h3>Pilot scope</h3>
        <p>Today, each wedding has its own workspace and permissions. Agency accounts, a firm-wide dashboard, white-labeling and professional credit packs are not yet available.</p>
        <p>Professional pricing will be discussed during the pilot. No payment is required to enquire.</p>
        <a className="professional-contact" href={pilotEmail} onClick={() => measure('planner_pilot_contact_click', 'pilot_details')}>Email us about the pilot</a>
        <p className="professional-email">Or contact <a href={'mailto:' + supportEmail} onClick={() => measure('planner_pilot_contact_click', 'email')}>{supportEmail}</a>.</p>
      </div>
    </section>
  </main>
}
