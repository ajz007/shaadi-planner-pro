import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { workspaceRequest } from './WorkspaceData'
import type { ProfessionalWedding } from './ProfessionalProjects'
import './client-portal.css'

type Milestone = { taskId: string; label: string; showDue: boolean }
type EventSelection = { eventId: string; label: string }
type Invite = { id: string; email: string; state: 'pending' | 'accepted'; expiresAt: string }
type Settings = {
  title: string; update: string; published: boolean; revision: number
  contents: { milestones: Milestone[]; events: EventSelection[] }
  tasks: { id: string; title: string; due: string | null; done: boolean }[]
  events: { id: string; name: string; localStart: string; familyOnly: boolean }[]
  invitations: Invite[]
}
const message = (failure: unknown) => failure instanceof Error ? failure.message : 'The request could not be completed.'

export function ProfessionalClientAdmin({ organizationId, weddings }: { organizationId: string; weddings: ProfessionalWedding[] }) {
  const [selected, setSelected] = useState('')
  const active = weddings.filter(wedding => !wedding.exportOnly)
  const project = active.find(wedding => wedding.id === selected)
  return <section className="focus-card client-admin">
    <h2>Client portals</h2>
    <p>Publish a private, read-only view for each client. Only invited Google accounts can access it.</p>
    {active.length === 0 ? <p>Create an active organization wedding first.</p> : <>
      <label className="focus-field">Wedding project<select value={project?.id ?? ''} onChange={event => setSelected(event.target.value)}>
        <option value="">Select wedding</option>{active.map(wedding => <option key={wedding.id} value={wedding.id}>{wedding.name}</option>)}
      </select></label>
      {project && <ClientPortalEditor key={project.id} path={'/professional/organizations/' + encodeURIComponent(organizationId) +
        '/weddings/' + encodeURIComponent(project.id) + '/client-portal'} />}
    </>}
  </section>
}

function ClientPortalEditor({ path }: { path: string }) {
  const [settings, setSettings] = useState<Settings>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [email, setEmail] = useState('')
  const [taskId, setTaskId] = useState('')
  const [eventId, setEventId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<Settings>(path, undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) { setSettings(next); setDirty(false); setReviewed(false); setError('') }
    }).catch(failure => { if (!controller.signal.aborted) { setSettings(undefined); setError(message(failure)) } })
    return () => controller.abort()
  }, [path, refresh])

  function edit(patch: Partial<Settings>) {
    setSettings(current => current ? { ...current, ...patch } : current)
    setDirty(true); setReviewed(false)
  }
  function changeMilestone(index: number, patch: Partial<Milestone>) {
    if (!settings) return
    edit({ contents: { ...settings.contents, milestones: settings.contents.milestones.map((item, i) => index === i ? { ...item, ...patch } : item) } })
  }
  function changeEvent(index: number, patch: Partial<EventSelection>) {
    if (!settings) return
    edit({ contents: { ...settings.contents, events: settings.contents.events.map((item, i) => index === i ? { ...item, ...patch } : item) } })
  }
  async function mutate(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setNotice('')
    try { await action(); setNotice(success) }
    catch (failure) { setError(message(failure)) }
    finally { setBusy(false) }
  }
  function save(published: boolean) {
    if (!settings || !settings.title.trim() || busy || (published && !reviewed)) return
    void mutate(async () => {
      const result = await workspaceRequest<{ revision: number; published: boolean }>(path, {
        title: settings.title, update: settings.update, contents: settings.contents, revision: settings.revision, published, reviewed,
      })
      setSettings(current => current ? { ...current, ...result } : current)
      setDirty(false); setReviewed(false)
    }, published ? 'Client portal published.' : 'Private draft saved.')
  }
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!settings?.published || busy) return
    void mutate(async () => {
      const result = await workspaceRequest<Invite>(path + '/invitations', { email })
      setSettings(current => current ? { ...current, invitations: [...current.invitations.filter(item => item.id !== result.id), result] } : current)
      setEmail('')
    }, 'Invitation saved. Ask your client to sign in with this email and open the Client portal.')
  }

  if (!settings) return <>{error ? <p role="alert" className="professional-feedback">{error} <button type="button" className="focus-secondary" onClick={() => { setError(''); setRefresh(value => value + 1) }}>Retry</button></p> : <p role="status">Loading client portal…</p>}</>
  const availableTasks = settings.tasks.filter(item => !settings.contents.milestones.some(selected => selected.taskId === item.id))
  const availableEvents = settings.events.filter(item => !settings.contents.events.some(selected => selected.eventId === item.id))
  const missing = settings.contents.milestones.some(item => !settings.tasks.some(task => task.id === item.taskId)) ||
    settings.contents.events.some(item => !settings.events.some(event => event.id === item.eventId))

  return <>
    <div className="client-admin-status">
      <strong>{settings.published ? 'Published privately' : settings.revision ? 'Unpublished draft' : 'Not configured'}</strong>
      <div className="client-actions">
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          if (!dirty || window.confirm('Reload and discard your unsaved edits?')) { setSettings(undefined); setRefresh(value => value + 1) }
        }}>Reload</button>
        {settings.published && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          if (window.confirm('Unpublish this portal now? All clients will lose access until it is published again.')) {
            void mutate(async () => {
              const result = await workspaceRequest<{ revision: number; published: boolean }>(path + '/unpublish', {})
              setSettings(current => current ? { ...current, ...result } : current)
              // Discard any potentially stale revision/content after hiding.
              setSettings(undefined); setRefresh(value => value + 1)
            }, 'Portal unpublished. Client access has stopped.')
          }
        }}>Unpublish now</button>}
      </div>
    </div>
    {error && <p role="alert" className="professional-feedback">{error}</p>}
    {notice && <p role="status" className="professional-feedback">{notice}</p>}
    <form className="client-portal-editor" onSubmit={event => { event.preventDefault(); save(true) }}>
      <fieldset disabled={busy}>
        <label className="focus-field">Client-facing wedding title<input required maxLength={120} value={settings.title} placeholder="e.g. Meera & Aarav's wedding"
          onChange={event => edit({ title: event.target.value })}/></label>
        <label className="focus-field">Update from the planner<textarea maxLength={2000} rows={4} value={settings.update}
          onChange={event => edit({ update: event.target.value })} placeholder="Share a short progress update and next steps." /></label>
        <p className="professional-help">Write client-facing labels below. The underlying internal task and event names are never shared automatically. Changes to their completion status or timing appear live.</p>
        <h3>Shared milestones ({settings.contents.milestones.length}/50)</h3>
        {settings.contents.milestones.map((item, index) => {
          const source = settings.tasks.find(task => task.id === item.taskId)
          return <div key={item.taskId} className="client-selection">
            <p className="professional-help">Internal task: {source?.title ?? 'Removed from wedding'}{source?.done ? ' (completed)' : ''}</p>
            <label className="focus-field">Client-facing milestone<input required maxLength={160} value={item.label}
              onChange={event => changeMilestone(index, { label: event.target.value })}/></label>
            <div className="client-actions"><label className="professional-pass-confirm"><input type="checkbox" checked={item.showDue}
              onChange={event => changeMilestone(index, { showDue: event.target.checked })}/>Share due date</label>
              <button type="button" className="focus-secondary" onClick={() => edit({ contents: { ...settings.contents, milestones: settings.contents.milestones.filter((_, i) => i !== index) } })}>Remove</button>
            </div>
          </div>
        })}
        <div className="client-picker"><label className="focus-field">Add a planner task<select value={taskId} onChange={event => setTaskId(event.target.value)}>
          <option value="">Select a task</option>{availableTasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
        </select></label>
          <button type="button" className="focus-secondary" disabled={!availableTasks.some(task => task.id === taskId) || settings.contents.milestones.length >= 50} onClick={() => {
            edit({ contents: { ...settings.contents, milestones: [...settings.contents.milestones, { taskId, label: '', showDue: false }] } }); setTaskId('')
          }}>Add milestone</button></div>
        <h3>Shared schedule ({settings.contents.events.length}/40)</h3>
        {settings.contents.events.map((item, index) => {
          const source = settings.events.find(event => event.id === item.eventId)
          return <div key={item.eventId} className="client-selection">
            <p className="professional-help">Internal event: {source ? source.name + ' · ' + source.localStart + (source.familyOnly ? ' · Family-only event' : '') : 'Removed from wedding'}</p>
            <label className="focus-field">Client-facing event name<input required maxLength={120} value={item.label}
              onChange={event => changeEvent(index, { label: event.target.value })}/></label>
            <button type="button" className="focus-secondary" onClick={() => edit({ contents: { ...settings.contents, events: settings.contents.events.filter((_, i) => i !== index) } })}>Remove</button>
          </div>
        })}
        <div className="client-picker"><label className="focus-field">Add a planner event<select value={eventId} onChange={event => setEventId(event.target.value)}>
          <option value="">Select an event</option>{availableEvents.map(event => <option key={event.id} value={event.id}>{event.name}{event.familyOnly ? ' (family-only)' : ''}</option>)}
        </select></label>
          <button type="button" className="focus-secondary" disabled={!availableEvents.some(event => event.id === eventId) || settings.contents.events.length >= 40} onClick={() => {
            edit({ contents: { ...settings.contents, events: [...settings.contents.events, { eventId, label: '' }] } }); setEventId('')
          }}>Add event</button></div>
        {missing && <p role="alert">Some selected records were removed from the wedding. Remove those selections before saving. You can still unpublish immediately.</p>}
        <label className="professional-pass-confirm"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>
          I've reviewed the title, update, selected milestones and schedule for this client's eyes only.</label>
        <div className="client-actions">
          <button type="submit" disabled={busy || missing || !reviewed}>{settings.published ? 'Save published update' : 'Publish portal'}</button>
          {!settings.published && <button type="button" className="focus-secondary" disabled={busy || missing || !settings.title.trim() ||
            settings.contents.milestones.some(item => !item.label.trim()) || settings.contents.events.some(item => !item.label.trim())}
            onClick={() => save(false)}>Save draft</button>}
        </div>
      </fieldset>
    </form>
    <section className="client-admin-invitations">
      <h3>Client access</h3>
      <p>Invite the client's verified Google email. No email is sent automatically. Share this sign-in page with the client: <a href="/#client-portal">/#client-portal</a>.</p>
      {settings.published ? <form className="client-picker" onSubmit={invite}>
        <label className="focus-field">Client Google email<input type="email" maxLength={254} required disabled={busy} value={email}
          placeholder="client@example.com" onChange={event => setEmail(event.target.value)}/></label>
        <button type="submit" disabled={busy || !email.trim()}>Invite client</button>
      </form> : <p className="professional-help">Publish before sending invitations. Existing accepted invitations are inactive while this portal is hidden.</p>}
      {settings.invitations.length === 0 ? <p>No active client invitations.</p> : <ul className="professional-team-list">{settings.invitations.map(item => {
        const status = item.state === 'accepted' ? 'Accepted' : new Date(item.expiresAt).getTime() <= Date.now() ? 'Expired' : 'Pending (7-day invitation)'
        return <li key={item.id}><div><strong>{item.email}</strong><br/><small>{status}</small></div>
          <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
            if (window.confirm('Revoke this client invitation and any portal access for this account?')) {
              void mutate(async () => {
                await workspaceRequest(path + '/invitations/' + encodeURIComponent(item.id) + '/revoke', {})
                setSettings(current => current ? { ...current, invitations: current.invitations.filter(invite => invite.id !== item.id) } : current)
              }, 'Client access revoked.')
            }
          }}>Revoke</button></li>
      })}</ul>}
    </section>
  </>
}
