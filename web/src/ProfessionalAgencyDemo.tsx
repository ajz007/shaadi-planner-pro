import { useEffect, useState } from 'react'
import { SiteNav } from './SiteNav'
import { ProfessionalPublicCTA, measureProfessional, useProfessionalPublic } from './ProfessionalPublicActions'
import './professional-planner.css'
import './professional-public.css'

const projects = [
  { name: 'Aarav & Meera', venue: 'Goa · Beach wedding', date: '14–15 February', guests: 180, confirmed: 132, rooms: 42, pending: 48, lead: 'Ananya', task: 'Freeze hotel room allocations', status: 'Guest logistics', functions: ['Mehendi', 'Sangeet', 'Wedding'] },
  { name: 'Rohan & Nisha', venue: 'Jaipur · Palace wedding', date: '8–10 March', guests: 240, confirmed: 166, rooms: 63, pending: 74, lead: 'Kabir', task: 'Review vendor schedule', status: 'Vendor planning', functions: ['Welcome dinner', 'Haldi', 'Wedding', 'Reception'] },
  { name: 'Ishaan & Kavya', venue: 'Mumbai · City wedding', date: '22 April', guests: 120, confirmed: 55, rooms: 12, pending: 65, lead: 'Ananya', task: 'Send RSVP reminders', status: 'RSVP collection', functions: ['Wedding', 'Reception'] },
] as const
const sections = ['Projects', 'Operations', 'Templates', 'Clients', 'Team'] as const
type Section = typeof sections[number]

export function ProfessionalAgencyDemo() {
  const session = useProfessionalPublic()
  const [view, setView] = useState<Section>('Projects')
  const [selected, select] = useState(0)
  const wedding = projects[selected]
  useEffect(() => { document.title = 'Sample Wedding Planning Agency | Shaadi Planner Pro' }, [])
  function navigate(next: Section) {
    setView(next)
    measureProfessional('planner_agency_demo_section', next.toLowerCase())
  }
  return <main className="public-shell professional-landing">
    <SiteNav />
    <section className="professional-public-heading">
      <a href="/for-wedding-planners">← For wedding planners</a>
      <h1>Explore a wedding planning agency</h1>
      <p>See how three client weddings, operational deadlines, reusable templates and private client progress fit into a single workspace.</p>
      <div className="public-actions"><ProfessionalPublicCTA session={session} placement="agency_demo_header" /><a className="public-sample-link" href="/for-wedding-planners/pricing" onClick={() => measureProfessional('planner_pricing_click', 'agency_demo')}>View pricing</a></div>
    </section>
    <section className="agency-demo" aria-label="Interactive sample agency">
      <header className="agency-demo-header">
        <div><span className="agency-demo-label">Read-only sample · fictional data</span><h2>Jasmine Events</h2><p>Professional workspace</p></div>
        <span className="agency-demo-label">Owner view</span>
      </header>
      <nav className="agency-demo-tabs" aria-label="Sample agency sections">{sections.map(section =>
        <button type="button" key={section} aria-pressed={view === section} onClick={() => navigate(section)}>{section}</button>)}</nav>
      {view === 'Projects' && <>
        <div className="agency-demo-stats">
          <div><strong>{projects.length}</strong><span>Client weddings</span></div>
          <div><strong>{projects.reduce((sum, p) => sum + p.guests, 0)}</strong><span>Guests across projects</span></div>
          <div><strong>{projects.reduce((sum, p) => sum + p.confirmed, 0)}</strong><span>Confirmed guests</span></div>
        </div>
        <h3>Wedding portfolio</h3>
        <div className="agency-demo-projects">{projects.map((project, index) => <button type="button" key={project.name} aria-pressed={selected === index}
          onClick={() => { select(index); measureProfessional('planner_agency_demo_project', 'portfolio') }}>
          <strong>{project.name}</strong><span>{project.venue}</span><span>{project.date}</span><small>{project.status}</small>
        </button>)}</div>
        <article className="agency-demo-detail">
          <div><h3>{wedding.name}</h3><p>{wedding.venue} · {wedding.date}</p></div>
          <div className="agency-demo-metrics"><div><strong>{wedding.guests}</strong>Guests</div><div><strong>{wedding.confirmed}</strong>Confirmed</div><div><strong>{wedding.pending}</strong>Pending</div><div><strong>{wedding.rooms}</strong>Rooms</div></div>
          <div className="agency-demo-progress"><span style={{ width: `${wedding.confirmed / wedding.guests * 100}%` }} /></div>
          <p>{wedding.functions.join(' · ')}<br />Project lead: {wedding.lead}</p>
          <a href="/#demo/guest-list" onClick={() => measureProfessional('planner_demo_click', 'agency_guest_list')}>Explore the full sample wedding guest list →</a>
          <p className="agency-demo-note">The full wedding sample is a separate fictional wedding.</p>
        </article>
      </>}
      {view === 'Operations' && <><h3>Across upcoming weddings</h3><p>See deadlines and project leads without opening every wedding separately.</p>
        <ul className="agency-demo-list">{projects.map(project => <li key={project.name}><div><strong>{project.task}</strong><span>{project.name} · {project.venue}</span></div><div>{project.lead}<small>{project.date}</small></div></li>)}</ul>
        <h3>Upcoming functions</h3><ul className="agency-demo-list">{projects.map(project => <li key={project.name}><div><strong>{project.name}</strong><span>{project.functions.join(' · ')}</span></div><span>{project.date}</span></li>)}</ul></>}
      {view === 'Templates' && <><h3>Reusable planning templates</h3><p>Start new client weddings with reusable planning structure instead of copying guest lists or personal data.</p>
        <div className="agency-demo-projects agency-demo-static">
          <article><strong>Destination wedding</strong><span>3 days · 4 functions</span><p>Arrival checklist, accommodation planning, event run sheet.</p></article>
          <article><strong>City wedding</strong><span>1 day · 2 functions</span><p>Vendor milestones, venue checklist, reception timeline.</p></article>
        </div><p className="agency-demo-note">Templates do not copy another wedding’s guests, payments, client identity or invitations.</p></>}
      {view === 'Clients' && <><h3>Private client progress</h3><p>Choose the wedding whose progress you want to preview.</p>
        <label className="agency-demo-select">Client wedding <select value={selected} onChange={event => select(Number(event.target.value))}>{projects.map((project,index) => <option key={project.name} value={index}>{project.name}</option>)}</select></label>
        <article className="agency-demo-detail"><span className="agency-demo-label">Illustrative client portal</span><h3>{wedding.name} · wedding progress</h3><p>{wedding.venue}</p><ul className="agency-demo-list">
          <li><strong>Planning schedule shared</strong><span>Complete</span></li><li><strong>Guest logistics</strong><span>In progress</span></li><li><strong>{wedding.task}</strong><span>Upcoming</span></li>
        </ul><p className="agency-demo-note">A real portal is private and only shows what the planner publishes for invited clients.</p></article></>}
      {view === 'Team' && <><h3>Team assignments</h3><p>Give each teammate access only to the weddings they manage.</p><ul className="agency-demo-list">
        <li><div><strong>Ananya</strong><span>Wedding coordinator</span></div><div>Aarav &amp; Meera<small>Ishaan &amp; Kavya</small></div></li>
        <li><div><strong>Kabir</strong><span>Vendor coordinator</span></div><div>Rohan &amp; Nisha</div></li>
      </ul><p className="agency-demo-note">Staff have no automatic access to other client projects or personal weddings.</p></>}
    </section>
    <section className="professional-public-bottom"><div><h2>Try this on a real client wedding</h2><p>Request pilot access. Our team will review your business and help you get started.</p></div><ProfessionalPublicCTA session={session} placement="agency_demo_footer" /></section>
  </main>
}
