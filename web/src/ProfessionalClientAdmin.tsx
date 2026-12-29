import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import type { ProfessionalWedding } from './ProfessionalProjects'
import type { BrandSettings } from './ProfessionalBrand'
import { ClientPortalDetail, savedLabel } from './ClientPortalDetail'
import type { ClientContact, ClientView } from './ClientPortalDetail'
import { InvitationShare, invitationExpired, invitationExpiry } from './ProfessionalInvitationShare'
import './client-portal.css'
import { Icon } from './Icons'

type Milestone = { taskId: string; label: string; showDue: boolean }
type EventSelection = { eventId: string; label: string }
type Invite = { id: string; email: string; state: 'pending' | 'accepted'; expiresAt: string }
type Settings = {
  title: string; update: string; published: boolean; revision: number; updatedAt?: string; messageAt?: string | null; messageDone?: string[] | null
  contents: { milestones: Milestone[]; events: EventSelection[]; contact?: ClientContact }
  tasks: { id: string; title: string; due: string | null; done: boolean }[]
  events: { id: string; name: string; localStart: string; familyOnly: boolean; duration?: number }[]
  invitations: Invite[]
}
type Saved = Pick<Settings, 'revision' | 'published' | 'updatedAt' | 'messageAt' | 'messageDone'>
const message = (failure: unknown) => failure instanceof Error ? failure.message : 'The request could not be completed.'

export function ProfessionalClientAdmin({ organizationId, organization, brand, initial, weddings }: { organizationId: string; organization: string; brand?: BrandSettings; initial: string; weddings: ProfessionalWedding[] }) {
  const [selected, setSelected] = useState(initial)
  const active = weddings.filter(wedding => !wedding.exportOnly)
  const project = active.find(wedding => wedding.id === selected) ?? (active.length === 1 ? active[0] : undefined)
  // The only wedding stays chosen when another one is added, so its unsaved edits stay too.
  const projectId = project?.id
  useEffect(() => { if (projectId) setSelected(projectId) }, [projectId])
  return <section className="focus-card client-admin">
    <h2>Client portals</h2>
    <p>Publish a private, read-only view for each client. Only invited Google accounts can access it.</p>
    {active.length === 0 ? <p>Create an active organization wedding first.</p> : <>
      <label className="focus-field">Wedding project<select value={project?.id ?? ''} onChange={event => setSelected(event.target.value)}>
        <option value="">Select wedding</option>{active.map(wedding => <option key={wedding.id} value={wedding.id}>{wedding.name}</option>)}
      </select></label>
      {project && <ClientPortalEditor key={project.id} organization={organization} brand={brand} wedding={project} path={'/professional/organizations/' + encodeURIComponent(organizationId) +
        '/weddings/' + encodeURIComponent(project.id) + '/client-portal'} />}
    </>}
  </section>
}

function ClientPortalEditor({ path, organization, brand, wedding }: { path: string; organization: string; brand?: BrandSettings; wedding: ProfessionalWedding }) {
  const { request: workspaceRequest, links } = useWorkspaceData()
  const [settings, setSettings] = useState<Settings>()
  // What clients have now: a milestone added but not saved yet can't make the message out of date.
  const [saved, setSaved] = useState<Settings>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [email, setEmail] = useState('')
  const messageField = useRef<HTMLTextAreaElement>(null)
  const [taskId, setTaskId] = useState('')
  const [eventId, setEventId] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<Settings>(path, undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) { setSettings(next); setSaved(next); setDirty(false); setReviewed(false); setError('') }
    }).catch(failure => { if (!controller.signal.aborted) { setSettings(undefined); setError(message(failure)) } })
    return () => controller.abort()
  }, [path, refresh])

  // Tasks finished elsewhere show up on coming back. An edit, a tick or a save abandons the check,
  // so its answer never replaces them, and a failed check leaves the page as it is.
  useEffect(() => {
    if (dirty || reviewed || busy) return
    const controller = new AbortController()
    const check = () => {
      void workspaceRequest<Settings>(path, undefined, controller.signal).then(next => {
        if (!controller.signal.aborted) { setSettings(next); setSaved(next) }
      }).catch(() => {})
    }
    window.addEventListener('focus', check)
    return () => { controller.abort(); window.removeEventListener('focus', check) }
  }, [path, dirty, reviewed, busy])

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
  const doneIds = (source: Settings) => source.contents.milestones.map(item => item.taskId).filter(id => source.tasks.some(task => task.id === id && task.done))
  function save(published: boolean) {
    if (!settings || !settings.title.trim() || busy || (published && !reviewed)) return
    void mutate(async () => {
      const result = await workspaceRequest<Saved>(path, {
        title: settings.title, update: settings.update, contents: settings.contents, revision: settings.revision, published, reviewed, done: doneIds(settings),
      })
      const next = { ...settings, ...result, title: settings.title.trim(), update: settings.update.trim() }
      setSettings(next); setSaved(next)
      setDirty(false); setReviewed(false)
    }, published ? 'Client portal published.' : 'Private draft saved.')
  }
  function keepMessage() {
    if (!saved) return
    const messageDone = doneIds(saved)
    void mutate(async () => {
      await workspaceRequest(path + '/message-checked', { done: messageDone })
      setSaved(current => current && { ...current, messageDone })
    }, 'Your message stays as it is.')
  }
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    inviteClient(email)
  }
  function inviteClient(address: string) {
    if (!settings?.published || busy) return
    void mutate(async () => {
      const result = await workspaceRequest<Invite>(path + '/invitations', { email: address })
      setSettings(current => current ? { ...current, invitations: [...current.invitations.filter(item => item.id !== result.id), result] } : current)
      setEmail(current => current === address ? '' : current)
    }, 'Invitation saved, but not sent. Share it with your client below.')
  }

  if (!settings) return <>{error ? <p role="alert" className="professional-feedback">{error} <button type="button" className="focus-secondary" onClick={() => { setError(''); setRefresh(value => value + 1) }}>Retry</button></p> : <p role="status">Loading client portal…</p>}</>
  const availableTasks = settings.tasks.filter(item => !settings.contents.milestones.some(selected => selected.taskId === item.id))
  const availableEvents = settings.events.filter(item => !settings.contents.events.some(selected => selected.eventId === item.id))
  const missing = settings.contents.milestones.some(item => !settings.tasks.some(task => task.id === item.taskId)) ||
    settings.contents.events.some(item => !settings.events.some(event => event.id === item.eventId))

  // Shared milestones that were finished or reopened since the owner last checked the message.
  const moved = saved?.published && saved.update && saved.messageDone ? saved.contents.milestones.flatMap(item => {
    const task = saved.tasks.find(task => task.id === item.taskId)
    return task && task.done !== saved.messageDone!.includes(item.taskId) ? [{ label: item.label, done: task.done }] : []
  }) : []
  const accepted = settings.invitations.filter(item => item.state === 'accepted').map(item => item.email)
  const waiting = settings.invitations.filter(item => item.state === 'pending' && !invitationExpired(item.expiresAt)).map(item => item.email)
  const contact = settings.contents.contact ?? {}
  const changeContact = (patch: ClientContact) => edit({ contents: { ...settings.contents, contact: { ...contact, ...patch } } })
  const unlabelled = 'Add a client-facing name'
  const preview: ClientView = {
    title: settings.title.trim() || 'Add a wedding title', organization, logoUrl: brand?.logoUrl, color: brand?.color, date: wedding.date, timeZone: wedding.timeZone, update: settings.update.trim(), contact,
    updatedAt: !dirty && settings.updatedAt || new Date().toISOString(),
    messageAt: saved?.update === settings.update.trim() ? saved.messageAt ?? undefined : new Date().toISOString(),
    milestones: settings.contents.milestones.flatMap(item => {
      const task = settings.tasks.find(task => task.id === item.taskId)
      return task ? [{ label: item.label.trim() || unlabelled, done: task.done, due: item.showDue ? task.due ?? undefined : undefined }] : []
    }),
    events: settings.events.flatMap(event => {
      const item = settings.contents.events.find(item => item.eventId === event.id)
      return item ? [{ label: item.label.trim() || unlabelled, localStart: event.localStart, duration: event.duration }] : []
    }),
  }
  const invitationText = (item: Invite) => `${organization} has shared your wedding plan with you on Shaadi Planner Pro. Open ${new URL('/#client-portal', window.location.origin).href} and sign in with this Google email: ${item.email}. Then accept the invitation${invitationExpiry(item.expiresAt) ? ' by ' + invitationExpiry(item.expiresAt) : ''}.`

  return <>
    <div className="client-admin-status">
      <div><strong>{settings.published ? 'Published privately' : settings.revision ? 'Unpublished draft' : 'Not configured'}</strong>
        <p>{!settings.published ? 'Clients can’t open it.' : accepted.length ? 'Open to ' + accepted.join(', ') + '.' : 'No client has accepted an invitation yet.'}
          {settings.published && waiting.length > 0 && ' Waiting for ' + waiting.join(', ') + '.'}</p>
        {settings.updatedAt && <p>Last updated {savedLabel(settings.updatedAt, wedding.timeZone)}</p>}</div>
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
    {moved.length > 0 && <div className="client-message-check" role="status">
      <h3>Does your message still read right?</h3>
      <p>Since you last checked it: {moved.map(item => '“' + item.label + '” is ' + (item.done ? 'now complete' : 'open again')).join(', ')}. Your client sees that already. Your message still says:</p>
      <blockquote>{saved?.update}</blockquote>
      <div className="client-actions"><button type="button" className="focus-secondary" disabled={busy} onClick={keepMessage}>Keep it as it is</button>
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => messageField.current?.focus()}>Edit the message</button></div>
    </div>}
    <form className="client-portal-editor" onSubmit={event => { event.preventDefault(); save(true) }}>
      <fieldset disabled={busy}>
        <label className="focus-field">Client-facing wedding title<input required maxLength={120} value={settings.title} placeholder="e.g. Meera & Aarav's wedding"
          onChange={event => edit({ title: event.target.value })}/></label>
        <label className="focus-field">Message from the planner<textarea ref={messageField} maxLength={2000} rows={4} value={settings.update}
          onChange={event => edit({ update: event.target.value })} placeholder="Share a short progress update and next steps." /></label>
        <h3>How your client reaches you</h3>
        <p className="professional-help">Optional. Your client sees these with your business name, {organization}.</p>
        <div className="client-picker"><label className="focus-field">Phone or WhatsApp, with country code<input type="tel" maxLength={20} pattern="\+[0-9][0-9 \(\)\-]{6,18}" title="Start with + and the country code, for example +91 98XXX XXXXX"
          value={contact.phone ?? ''} placeholder="+91 98XXX XXXXX" onChange={event => changeContact({ phone: event.target.value })}/></label>
          <label className="focus-field">Email<input type="email" maxLength={254} value={contact.email ?? ''} placeholder="hello@example.com" onChange={event => changeContact({ email: event.target.value })}/></label></div>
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
        <section className="client-preview" aria-label="Preview of the client’s page"><h3>What your client will see</h3>
          <p className="professional-help">This is their page with your changes so far. Nothing here is shared until you publish it.</p>
          <ClientPortalDetail view={preview} /></section>
        <label className="professional-pass-confirm"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>
          I've checked the preview: the title, message, contact details, milestones and schedule are right for this client.</label>
        <div className="client-actions">
          <button type="submit" disabled={busy || missing || !reviewed}><Icon name="check" />{settings.published ? 'Save published update' : 'Publish portal'}</button>
          {!settings.published && <button type="button" className="focus-secondary" disabled={busy || missing || !settings.title.trim() ||
            settings.contents.milestones.some(item => !item.label.trim()) || settings.contents.events.some(item => !item.label.trim())}
            onClick={() => save(false)}>Save draft</button>}
        </div>
      </fieldset>
    </form>
    <section className="client-admin-invitations">
      <h3>Client access</h3>
      <p>Invite the client's verified Google email. We don’t email the invitation: you share it yourself after saving. They open it at <a href={links.client}>{links.client}</a>.</p>
      {settings.published ? <form className="client-picker" onSubmit={invite}>
        <label className="focus-field">Client Google email<input type="email" maxLength={254} required disabled={busy} value={email}
          placeholder="client@example.com" onChange={event => setEmail(event.target.value)}/></label>
        <button type="submit" disabled={busy || !email.trim()}>Invite client</button>
      </form> : <p className="professional-help">Publish before sending invitations. Existing accepted invitations are inactive while this portal is hidden.</p>}
      {settings.invitations.length === 0 ? <p>No active client invitations.</p> : <ul className="professional-team-list">{settings.invitations.map(item => {
        const expired = item.state === 'pending' && invitationExpired(item.expiresAt)
        const status = item.state === 'accepted' ? settings.published ? 'Accepted, can open the portal' : 'Accepted, but the portal is hidden' : expired ? 'Expired ' + invitationExpiry(item.expiresAt) : 'Pending'
        return <li key={item.id}><div className="professional-invite-address"><strong>{item.email}</strong><small>{status}</small>
            {settings.published && item.state === 'pending' && !expired && <InvitationShare email={item.email} expiresAt={item.expiresAt} subject={'Your wedding plan from ' + organization} message={invitationText(item)} busy={busy} />}</div>
          <div className="professional-invite-share-actions">{expired && settings.published && <button type="button" className="focus-secondary" disabled={busy} aria-label={'Renew invitation for ' + item.email}
            onClick={() => inviteClient(item.email)}>Renew</button>}
          <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
            if (window.confirm('Revoke this client invitation and any portal access for this account?')) {
              void mutate(async () => {
                await workspaceRequest(path + '/invitations/' + encodeURIComponent(item.id) + '/revoke', {})
                setSettings(current => current ? { ...current, invitations: current.invitations.filter(invite => invite.id !== item.id) } : current)
              }, 'Client access revoked.')
            }
          }}>Revoke</button></div></li>
      })}</ul>}
    </section>
  </>
}
