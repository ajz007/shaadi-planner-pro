import { useEffect, useState } from 'react'
import { workspaceRequest } from './WorkspaceData'
import './focus.css'
import './client-portal.css'

type Session = { configured: boolean; name?: string; workspaceURL?: string; professionalPilot?: boolean; localTest?: boolean }
type Portal = { id: string; inviteId: string; title: string; organization: string; accepted: boolean; expiresAt: string }
type View = {
  title: string; organization: string; date: string; timeZone: string; update: string; updatedAt: string
  milestones: { label: string; done: boolean; due?: string }[]
  events: { label: string; localStart: string; duration?: number }[]
}
const dateLabel = (date: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
const savedLabel = (time: string, zone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(time))
const errorText = (failure: unknown) => failure instanceof Error ? failure.message : 'The client portal could not be opened.'

export function ClientPortal() {
  const [session, setSession] = useState<Session>()
  const [portals, setPortals] = useState<Portal[]>()
  const [selected, setSelected] = useState('')
  const [view, setView] = useState<View>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<Session>('/session', undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) { setSession(next); setError('') }
    }).catch(failure => { if (!controller.signal.aborted) setError(errorText(failure)) })
    const refresh = () => { setPortals(undefined); setView(undefined); setRevision(value => value + 1) }
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [revision])

  useEffect(() => {
    if (!session?.name || !session.professionalPilot) { setPortals(undefined); setView(undefined); return }
    const controller = new AbortController()
    void workspaceRequest<Portal[]>('/client-portals', undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) {
        setPortals(next)
        setSelected(current => next.some(item => item.accepted && item.id === current) ? current : next.find(item => item.accepted)?.id ?? '')
        setError('')
      }
    }).catch(failure => { if (!controller.signal.aborted) { setPortals(undefined); setView(undefined); setError(errorText(failure)) } })
    return () => controller.abort()
  }, [session, revision])

  useEffect(() => {
    setView(undefined)
    if (!selected || !session?.professionalPilot || !portals?.some(item => item.id === selected && item.accepted)) return
    const controller = new AbortController()
    void workspaceRequest<View>('/client-portals/' + encodeURIComponent(selected), undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) { setView(next); setError('') }
    }).catch(failure => { if (!controller.signal.aborted) setError(errorText(failure)) })
    return () => controller.abort()
  }, [selected, portals, session, revision])

  const selectedPortal = portals?.find(item => item.id === selected && item.accepted)
  const completed = view?.milestones.filter(item => item.done).length ?? 0
  const refresh = () => { setPortals(undefined); setView(undefined); setError(''); setRevision(value => value + 1) }
  return <main className="focus client-portal">
    <header className="wedding-entry-header">
      <div><a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a><h1>Client portal</h1>
        {session?.name && <p className="client-muted">Signed in as {session.name}</p>}</div>
      <div className="client-actions"><a className="focus-secondary" href="/#workspace">My weddings</a>
        {session?.name && !session.localTest && <a className="focus-secondary" href="/auth/google/start?clientPortal=1">Switch account</a>}
        {session?.name && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          setBusy(true); setError(''); setPortals(undefined); setView(undefined)
          void workspaceRequest('/logout', {}).then(() => { setSession(undefined); setSelected(''); refresh() })
            .catch(failure => setError(errorText(failure))).finally(() => setBusy(false))
        }}>Sign out</button>}</div>
    </header>
    {error && <p role="alert" className="professional-feedback">{error} <button type="button" className="focus-secondary" onClick={refresh}>Retry</button></p>}
    {!session && !error && <p role="status">Opening your portal…</p>}
    {session && !session.name && <section className="focus-card">
      <h2>See your wedding progress</h2><p>Sign in with the exact Google email your wedding planner invited. This page is private and read-only.</p>
      {!session.configured ? <p>The hosted workspace is not configured.</p> : session.workspaceURL ? <a className="package-button" href={new URL('/#client-portal', session.workspaceURL).href}>Open hosted client portal</a> :
        session.localTest ? <p>Client access requires a verified Google account on the hosted planner.</p> :
        <a className="package-button" href="/auth/google/start?clientPortal=1">Continue with Google</a>}
    </section>}
    {session?.name && !session.professionalPilot && <section className="focus-card"><h2>Client portal unavailable</h2><p>Ask your wedding planner if client access is enabled.</p></section>}
    {session?.name && session.professionalPilot && <>
      <div className="client-actions"><button type="button" className="focus-secondary" disabled={busy} onClick={refresh}>Refresh updates</button></div>
      {!portals && !error && <p role="status">Checking invitations…</p>}
      {portals?.length === 0 && <section className="focus-card"><h2>No shared weddings yet</h2><p>Ask your planner to publish the portal and invite this verified Google email. If you used a different account, switch accounts above.</p></section>}
      {portals && portals.length > 0 && <section className="focus-card">
        <h2>Your shared weddings</h2><ul className="client-portal-list">{portals.map(item => <li key={item.id}>
          <div><strong>{item.title}</strong><span>{item.organization}</span></div>
          {item.accepted ? <button type="button" className="focus-secondary" aria-pressed={selected === item.id} disabled={busy}
            onClick={() => { if (selected !== item.id) { setView(undefined); setSelected(item.id) } }}>Open portal</button> :
            <button type="button" disabled={busy} onClick={() => {
              setBusy(true); setError('')
              void workspaceRequest<{ id: string }>('/client-portals/invitations/' + encodeURIComponent(item.inviteId) + '/accept', {})
                .then(result => { setSelected(result.id); refresh() })
                .catch(failure => setError(errorText(failure))).finally(() => setBusy(false))
            }}>Accept invitation</button>}
        </li>)}</ul>
      </section>}
      {selectedPortal && !view && !error && <p role="status">Loading shared progress…</p>}
      {selectedPortal && view && <article className="client-portal-detail">
        <section className="focus-card client-portal-hero"><p className="client-muted">{view.organization}</p><h2>{view.title}</h2><p>{dateLabel(view.date)} · {view.timeZone}</p>
          {view.update && <div className="client-update"><h3>Update from your planner</h3><p>{view.update}</p></div>}
          {/* The time the planner last saved this page, which may be for other details than the message. */}
          <p className="client-muted">Page last updated by your planner: {savedLabel(view.updatedAt, view.timeZone)}</p>
        </section>
        <section className="focus-card"><h2>Planning milestones</h2>
          {view.milestones.length === 0 ? <p>No milestones shared yet.</p> : <>
            <div className="client-progress-summary"><strong>{completed} of {view.milestones.length} shared milestones complete</strong>
              <progress aria-label="Shared milestones completed" max={view.milestones.length} value={completed}/></div>
            <ul className="client-portal-list">{view.milestones.map((item, index) => <li key={index}>
              <div><strong>{item.label}</strong>{item.due && <span>Due {dateLabel(item.due)}</span>}</div>
              <span className={item.done ? 'client-status-complete' : 'client-status-pending'}>{item.done ? 'Complete' : 'Pending'}</span>
            </li>)}</ul>
          </>}
        </section>
        <section className="focus-card"><h2>Shared wedding schedule</h2>
          {view.events.length === 0 ? <p>No events shared yet.</p> : <ul className="client-portal-list">{view.events.map((event, index) => <li key={index}>
            <div><strong>{event.label}</strong>{event.duration && <span>{event.duration} minutes</span>}</div>
            <span>{dateLabel(event.localStart.slice(0, 10))} · {event.localStart.slice(11)}</span>
          </li>)}</ul>}
          <p className="client-muted">Times use the venue time zone: {view.timeZone}.</p></section>
        <p className="client-muted">Only details your planner explicitly shares appear here. Contact your planner directly for changes.</p>
      </article>}
    </>}
  </main>
}
