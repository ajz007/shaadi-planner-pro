import { AgencyMark } from './AgencyBrand'

export type ClientContact = { phone?: string; email?: string }
export type ClientView = {
  title: string; organization: string; logoUrl?: string; color?: string; date: string; timeZone: string; update: string; updatedAt: string; messageAt?: string
  milestones: { label: string; done: boolean; due?: string }[]
  events: { label: string; localStart: string; duration?: number }[]
  contact?: ClientContact
}

const dateLabel = (date: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
export const savedLabel = (time: string, zone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(time))
// Venue times arrive as "2027-02-10 18:00"; this is the present moment in the same form.
const clockIn = (zone: string) => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: zone }).format(new Date())
const minutes = (local: string) => Date.parse(local.replace(' ', 'T') + ':00Z') / 60000

function ContactActions({ organization, contact }: { organization: string; contact?: ClientContact }) {
  const { phone, email } = contact ?? {}
  if (!phone && !email) return null
  // Saved with its country code. The 0 in +44 (0)20 is only dialled inside the country.
  const number = phone?.replace('(0)', '').replace(/\D/g, '')
  return <div className="client-contact"><p>Questions? Contact {organization}.</p><div className="client-actions">
    {phone && <><a className="focus-secondary" href={'tel:+' + number}>Call {phone}</a>
      <a className="focus-secondary" href={'https://wa.me/' + number} target="_blank" rel="noreferrer">WhatsApp</a></>}
    {email && <a className="focus-secondary" href={'mailto:' + encodeURIComponent(email)}>Email</a>}
  </div></div>
}

// What a client sees. The planner's preview draws the same thing before publishing.
export function ClientPortalDetail({ view }: { view: ClientView }) {
  const now = clockIn(view.timeZone)
  const next = [...view.events].sort((a, b) => a.localStart.localeCompare(b.localStart))
    .find(event => event.localStart > now || minutes(event.localStart) + (event.duration ?? 0) > minutes(now))
  const waiting = view.milestones.filter(item => !item.done)
  const nextMilestone = waiting.filter(item => item.due).sort((a, b) => a.due!.localeCompare(b.due!))[0] ?? waiting[0]
  const completed = view.milestones.length - waiting.length
  return <article className="client-portal-detail">
    <section className="focus-card client-portal-hero">{view.logoUrl || view.color ? <AgencyMark brand={{ name: view.organization, logoUrl: view.logoUrl, color: view.color }} /> : <p className="client-agency">{view.organization}</p>}<h2>{view.title}</h2><p>{dateLabel(view.date)} · {view.timeZone}</p>
      {(next || nextMilestone) && <dl className="client-next">
        {next && <div><dt>{next.localStart <= now ? 'Happening now' : 'Next event'}</dt><dd><strong>{next.label}</strong>
          <span>{dateLabel(next.localStart.slice(0, 10))} · {next.localStart.slice(11)}</span></dd></div>}
        {nextMilestone && <div><dt>Next milestone</dt><dd><strong>{nextMilestone.label}</strong>{nextMilestone.due && <span>Due {dateLabel(nextMilestone.due)}</span>}</dd></div>}
      </dl>}
      <ContactActions organization={view.organization} contact={view.contact} />
    </section>
    <section className="focus-card"><h2>Planning milestones</h2>
      {view.milestones.length === 0 ? <p>No milestones shared yet.</p> : <>
        <div className="client-progress-summary"><strong>{completed} of {view.milestones.length} shared milestones complete</strong>
          <progress aria-label="Shared milestones completed" max={view.milestones.length} value={completed}/></div>
        <ul className="client-portal-list">{view.milestones.map((item, index) => <li key={index}>
          <div><strong>{item.label}</strong>{item.due && <span>Due {dateLabel(item.due)}</span>}</div>
          <span className={item.done ? 'client-status-complete' : 'client-status-pending'}>{item.done ? 'Complete' : 'Pending'}</span>
        </li>)}</ul>
        <p className="client-muted">Milestones update as your planner completes them.</p>
      </>}
    </section>
    {view.update && <section className="focus-card client-update"><h2>Message from your planner</h2>
      {view.messageAt && <p className="client-muted">Written {savedLabel(view.messageAt, view.timeZone)}. Milestones may have moved on since.</p>}
      <p>{view.update}</p></section>}
    <section className="focus-card"><h2>Shared wedding schedule</h2>
      {view.events.length === 0 ? <p>No events shared yet.</p> : <ul className="client-portal-list">{view.events.map((event, index) => <li key={index}>
        <div><strong>{event.label}</strong>{event.duration && <span>{event.duration} minutes</span>}</div>
        <span>{dateLabel(event.localStart.slice(0, 10))} · {event.localStart.slice(11)}</span>
      </li>)}</ul>}
      <p className="client-muted">Times use the venue time zone: {view.timeZone}.</p></section>
    {/* The time the planner last saved this page, which may be for other details than the message. */}
    <p className="client-muted">Page last updated by your planner: {savedLabel(view.updatedAt, view.timeZone)}. Only details your planner explicitly shares appear here.
      {!view.contact?.phone && !view.contact?.email && ' Contact your planner directly for changes.'}</p>
  </article>
}
