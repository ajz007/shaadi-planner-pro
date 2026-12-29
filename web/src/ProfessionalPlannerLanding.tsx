import { useEffect } from 'react'
import { pilotRequestsOpen, useProfessionalPublic } from './ProfessionalPublicActions'
import { SiteNav } from './SiteNav'
import { PlannerExploreLink } from './PlannerExploreLink'
import { PlannerVideoLink } from './PlannerVideoLink'
import { analyticsChoice, trackStorefrontEvent } from './shopAnalytics'
import './professional-planner.css'

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'support@shaadiplannerpro.com'
const pilotEmail = 'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Wedding planner pilot enquiry') +
  '&body=' + encodeURIComponent('Hi Shaadi Planner Pro,\n\nI would like to explore the professional planner pilot.\n\nBusiness name:\nCity:\nApproximate weddings per year:\nWhat I would like help managing:\n\nThanks!')

const capabilities = [
  { title: 'Guest lists & RSVPs', detail: 'Import guest lists, track household responses and get function-wise attendance counts.', href: '/for-wedding-planners/demo#owner/aarav-meera/guest-list', action: 'Explore guest management' },
  { title: 'Rooms & arrivals', detail: 'Coordinate room allocations, stays, pickups and travel details for destination weddings.', href: '/for-wedding-planners/demo#owner/aarav-meera/transportation', action: 'Explore transport planning' },
  { title: 'Teams & responsibilities', detail: 'Share a wedding with co-organizers and family members, and assign responsibilities.', href: '/for-wedding-planners/demo#staff', action: 'See what staff see' },
  { title: 'Budgets & vendor coordination', detail: 'Track vendor comparisons, expenses, payments and the wedding budget; grant finance access selectively.', href: '/for-wedding-planners/demo#owner', action: 'Explore the agency dashboard' },
] as const

function measure(event: 'planner_pilot_contact_click' | 'planner_demo_click' | 'planner_pilot_open_click' | 'planner_pricing_click', placement: string) {
  if (analyticsChoice() === 'yes') trackStorefrontEvent(event, { placement })
}

export function ProfessionalPlannerLanding() {
  const pilot = useProfessionalPublic()
  useEffect(() => {
    document.title = 'For Wedding Planners | Shaadi Planner Pro'
    // The page search engines list; index.html describes the family product.
    document.querySelector('meta[name=description]')?.setAttribute('content',
      'Run every client wedding from one workspace: guests, RSVPs, rooms, transport, vendors and your team. Explore a sample wedding planning agency.')
  }, [])
  const requestsOpen = pilotRequestsOpen(pilot)
  const workspaceURL = pilot?.professionalURL || '/#professional'

  return <main className="public-shell professional-landing">
    <SiteNav />
    <section className="public-hero professional-hero" aria-labelledby="professional-title">
      <div className="public-hero-copy">
        <p className="public-kicker">FOR WEDDING PLANNERS &amp; EVENT TEAMS</p>
        <h1 id="professional-title">Manage every client wedding from one workspace.</h1>
        <p className="public-intro">Plan guests, rooms, arrivals, RSVPs, vendors and team responsibilities for multiple weddings. Reuse your planning templates instead of rebuilding spreadsheets for every client.</p>
        <div className="public-actions">
          {requestsOpen ?
            <a className="public-primary" href={workspaceURL} onClick={() => measure('planner_pilot_open_click', 'hero')}>Get started with the pilot</a> :
            <a className="public-primary" href={pilotEmail} onClick={() => measure('planner_pilot_contact_click', 'hero')}>Enquire about the pilot</a>}
          <a className="public-sample-link" href="/for-wedding-planners/demo" onClick={() => measure('planner_demo_click', 'agency_hero')}>Try the demo: owner, staff or client</a>
          <PlannerVideoLink className="public-sample-link" />
          <a className="public-sample-link" href="/for-wedding-planners/pricing" onClick={() => measure('planner_pricing_click', 'hero')}>See pricing</a>
        </div>
        <p className="public-sample-note"><strong>Your first client wedding is free.</strong> The sample agency uses fictional data and needs no sign-in. Professional organization setup requires pilot approval.</p>
      </div>
      <div className="professional-brief">
        <h2>Your agency at a glance</h2>
        <ul>
          <li><strong>Wedding portfolio</strong><span>Separate client projects under one organization</span></li>
          <li><strong>Team coordination</strong><span>Assign staff, track deadlines and upcoming events</span></li>
          <li><strong>Repeatable delivery</strong><span>Start new weddings from reusable templates</span></li>
          <li><strong>Client communication</strong><span>Private progress portal and digital invitations</span></li>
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
        <h2 id="professional-pilot-title">Start with your first client wedding</h2>
        <p>We’re inviting wedding planning firms to try the agency tools on a real project.</p>
        <ol>
          <li>Request pilot access with your business details.</li>
          <li>Once approved, create your organization. It comes with a free wedding credit for your first client wedding.</li>
          <li>Add guests, invite staff and share a private client progress portal.</li>
        </ol>
      </div>
      <div className="professional-status">
        <h3>Pilot scope</h3>
        <p>Approved organizations can manage separate wedding projects, staff assignments, templates, operational deadlines and client portals. Each wedding keeps its own permissions.</p>
        <h3>Pay per wedding</h3>
        <p>Your first client wedding is free. After that, one organization wedding credit unlocks one full wedding project. Credits are separate from personal Family Passes; unused credits do not expire. View available or proposed packages on our professional pricing page. Checkout is only available to approved owners when enabled.</p>
        <p>No payment is required to request pilot access.</p>
        <p><a href="/for-wedding-planners/pricing" onClick={() => measure('planner_pricing_click', 'pilot_details')}>View professional pricing →</a></p>
        {requestsOpen ?
          <a className="professional-contact" href={workspaceURL} onClick={() => measure('planner_pilot_open_click', 'pilot_details')}>Open your agency</a> :
          <a className="professional-contact" href={pilotEmail} onClick={() => measure('planner_pilot_contact_click', 'pilot_details')}>Email us about the pilot</a>}
        <p className="professional-email">Or contact <a href={'mailto:' + supportEmail} onClick={() => measure('planner_pilot_contact_click', 'email')}>{supportEmail}</a>.</p>
      </div>
    </section>
  </main>
}
