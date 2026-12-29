import { useEffect, useState } from 'react'
import { clearSavedWeddingData } from './signOut'
import { useWorkspaceData } from './WorkspaceData'
import { ClientPortalDetail } from './ClientPortalDetail'
import type { ClientView } from './ClientPortalDetail'
import './focus.css'
import './client-portal.css'

type Session = { configured: boolean; name?: string; workspaceURL?: string; professionalPilot?: boolean; localTest?: boolean }
type Portal = { id: string; inviteId: string; title: string; organization: string; accepted: boolean; expiresAt: string }
const errorText = (failure: unknown) => failure instanceof Error ? failure.message : 'The client portal could not be opened.'

export function ClientPortal() {
  const { request: workspaceRequest, preview } = useWorkspaceData()
  const [session, setSession] = useState<Session>()
  const [portals, setPortals] = useState<Portal[]>()
  const [selected, setSelected] = useState('')
  const [view, setView] = useState<ClientView>()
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
    void workspaceRequest<ClientView>('/client-portals/' + encodeURIComponent(selected), undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) { setView(next); setError('') }
    }).catch(failure => { if (!controller.signal.aborted) setError(errorText(failure)) })
    return () => controller.abort()
  }, [selected, portals, session, revision])

  const selectedPortal = portals?.find(item => item.id === selected && item.accepted)
  const refresh = () => { setPortals(undefined); setView(undefined); setError(''); setRevision(value => value + 1) }
  return <main className="focus client-portal">
    <header className="wedding-entry-header">
      <div><a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a><h1>Client portal</h1>
        {session?.name && <p className="client-muted">Signed in as {session.name}</p>}</div>
      {!preview && <div className="client-actions"><a className="focus-secondary" href="/#workspace">My weddings</a>
        {session?.name && !session.localTest && <a className="focus-secondary" href="/auth/google/start?clientPortal=1">Switch account</a>}
        {session?.name && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          setBusy(true); setError(''); setPortals(undefined); setView(undefined)
          void workspaceRequest('/logout', {}).then(() => { clearSavedWeddingData(); setSession(undefined); setSelected(''); refresh() })
            .catch(failure => setError(errorText(failure))).finally(() => setBusy(false))
        }}>Sign out</button>}</div>}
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
      {/* The only wedding opens by itself, so its next event comes first. */}
      {portals && (portals.length > 1 || portals.some(item => !item.accepted)) && <section className="focus-card">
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
      {selectedPortal && view && <ClientPortalDetail view={view} />}
    </>}
  </main>
}
