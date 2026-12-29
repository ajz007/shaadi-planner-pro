import { useEffect, useReducer } from 'react'
import { SiteNav } from './SiteNav'
import { ProfessionalPublicCTA, measureProfessional, useProfessionalPublic } from './ProfessionalPublicActions'
import { ProfessionalWorkspace } from './ProfessionalWorkspace'
import { ClientPortal } from './ClientPortal'
import { WeddingWorkspace } from './Workspace'
import { AgencyPreview, WorkspacePreview } from './WorkspaceData'
import { demoFetches, demoLinks, demoNames, demoPlan } from './sampleAgency'
import type { DemoRole } from './sampleAgency'
import { workspaceSection } from './workspaceSection'
import '@fontsource/marcellus/400.css'
import '@fontsource/mukta/400.css'
import '@fontsource/mukta/600.css'
import '@fontsource/mukta/700.css'
import './planner.css'
import './planner-look.css'
import './professional-planner.css'
import './professional-public.css'

const roles: { role: DemoRole; label: string; who: string; detail: string }[] = [
  { role: 'owner', label: 'Owner', who: 'runs the agency', detail: 'Every client wedding in one place: what is late, vendor payments due, the team, templates and each client’s page.' },
  { role: 'staff', label: 'Staff', who: 'wedding coordinator', detail: 'Their own tasks first, and only the weddings given to them. No budgets or vendor prices.' },
  { role: 'client', label: 'Client', who: 'the bride', detail: 'A private page with progress, the schedule and a message from the planner. Only what the owner shares.' },
]

/** The agency demo: the app's own pages, as its owner, a staff member or a client sees them. */
export function ProfessionalAgencyDemo({ hash }: { hash: string }) {
  const [page, query] = hash.slice(1).split('?')
  const [name, wedding, section] = page.split('/')
  const role = roles.find(item => item.role === name)?.role
  // The sample changes in place, so a wedding is drawn again once a change to it is saved.
  const [, redraw] = useReducer((count: number) => count + 1, 0)
  const session = useProfessionalPublic()
  useEffect(() => { document.title = 'Sample Wedding Planning Agency | Shaadi Planner Pro' }, [])
  useEffect(() => { window.scrollTo(0, 0); if (role) measureProfessional('planner_agency_demo_section', role) }, [role])

  if (!role) return <main className="public-shell professional-landing">
    <SiteNav planner />
    <section className="professional-public-heading">
      <a href="/for-wedding-planners">← For wedding planners</a>
      <h1>Explore a wedding planning agency</h1>
      <p>Jasmine Events is a made-up agency with three client weddings. Open it as the owner, a staff member or a client, with no sign-in.</p>
    </section>
    <ul className="agency-demo-roles">{roles.map(({ role, label, who, detail }) => <li key={role}>
      <a href={'#' + role}>
        <h2>{label}</h2>
        <strong>{demoNames[role]}, {who}</strong>
        <span>{detail}</span>
        <em>Open as {label.toLowerCase()} →</em>
      </a>
    </li>)}</ul>
    <section className="agency-demo-tour">
      <h2>See how they connect</h2>
      <ol>
        <li>Open as staff and mark “Finalize room allocation” done.</li>
        <li>Open as client: that milestone is now complete on Meera’s page.</li>
        <li>Open as owner, then Clients: you’re asked if your message to her still reads right.</li>
      </ol>
      <p>Your changes stay in this tab and are gone when you reload the page.</p>
    </section>
    <section className="professional-public-bottom"><div><h2>Try this on a real client wedding</h2><p>Your first client wedding is free. Send us your business details and our team will help you get started.</p></div>
      <div className="agency-demo-actions"><ProfessionalPublicCTA session={session} placement="agency_demo_footer" />
        <a className="public-sample-link" href="/for-wedding-planners/pricing" onClick={() => measureProfessional('planner_pricing_click', 'agency_demo')}>View pricing</a></div></section>
    <p className="agency-demo-note">Planning your own family’s wedding? <a href="/#demo">See the family demo</a>.</p>
  </main>

  const plan = wedding && role !== 'client' ? demoPlan(role, wedding) : undefined
  const params = new URLSearchParams(query)
  const layout = params.get('layout')
  return <AgencyPreview.Provider value={demoLinks(role)}><WorkspacePreview.Provider value={demoFetches[role]}>
    <nav className="agency-demo-bar" aria-label="Demo view">
      <a className="agency-demo-exit" href="#">Demo</a>
      <span>Viewing as</span>
      <div>{roles.map(item => <a key={item.role} href={'#' + item.role} aria-current={item.role === role ? 'true' : undefined}>{item.label}</a>)}</div>
    </nav>
    {plan ? <WeddingWorkspace key={role + wedding} plan={plan} refresh={async () => redraw()} section={workspaceSection(section ?? '')}
      layout={layout === 'workbook' || layout === 'cards' ? layout : undefined} guestSearch={params.get('guest') ?? ''} awaitingReply={params.get('rsvp') === 'awaiting'} />
      : role === 'client' ? <ClientPortal key={role} /> : <ProfessionalWorkspace key={role} />}
  </WorkspacePreview.Provider></AgencyPreview.Provider>
}
