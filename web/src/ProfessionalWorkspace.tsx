import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { workspaceRequest } from './WorkspaceData'
import { readProfessionalCampaign, forgetProfessionalCampaign } from './ProfessionalCampaign'
import { ProfessionalInvitationShare, invitationExpiry } from './ProfessionalInvitationShare'
import type { TeamInvitation } from './ProfessionalInvitationShare'
import { calendarToday, ProfessionalProjects } from './ProfessionalProjects'
import { ProfessionalTemplates } from './ProfessionalTemplates'
import type { ProfessionalTemplateSummary } from './ProfessionalTemplates'
import { ProfessionalOperations } from './ProfessionalOperations'
import { ProfessionalClientAdmin } from './ProfessionalClientAdmin'
import './professional-phase2.css'
import type { ProfessionalWedding, ProfessionalCredits, ProfessionalActivation } from './ProfessionalProjects'
import { ProfessionalPilotRequestForm } from './ProfessionalPilotRequest'
import type { ProfessionalPilotRequest } from './ProfessionalPilotRequest'
import { ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import './focus.css'
import './professional-workspace.css'

type View = 'dashboard' | 'projects' | 'templates' | 'clients' | 'team'
type Session = { configured: boolean; name?: string; professionalPilot?: boolean; workspaceURL?: string; professionalURL?: string; professionalOnboarding?: boolean; localTest?: boolean }
type Organization = { id: string; name: string; role: 'owner' | 'staff' }
type Invitation = TeamInvitation
type Staff = { accountId: string; name: string }
type Home = { canCreate: boolean; organizations: Organization[]; invitations: Invitation[]; pilotRequest?: ProfessionalPilotRequest }
type Detail = { organization: Organization; staff: Staff[]; invitations: Invitation[]; weddings: ProfessionalWedding[]; passRequired: boolean; passAvailable: boolean; credits?: ProfessionalCredits; templates?: ProfessionalTemplateSummary[]; activation?: ProfessionalActivation }

const root = '/professional'
const orgPath = (id: string) => root + '/organizations/' + encodeURIComponent(id)
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Could not complete the request.'

export function ProfessionalWorkspace() {
  const [session, setSession] = useState<Session>()
  const [home, setHome] = useState<Home>()
  const [detail, setDetail] = useState<Detail>()
  // A wedding's agency link names the organization to come back to.
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.hash.split('?')[1]).get('organization') ?? '')
  const [view, setView] = useState<View>()
  // Which organization "New wedding" was chosen in, so its form never opens in another one.
  const [createRequest, setCreateRequest] = useState({ organization: '', count: 0 })
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)

  // Always load the current authenticated session. Do not store client data
  // or organization memberships in local/session storage.
  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<Session>('/session', undefined, controller.signal).then(next => {
      if (!controller.signal.aborted) setSession(next)
    }).catch(failure => { if (!controller.signal.aborted) setError(errorText(failure)) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!session?.name || !session.professionalPilot) return
    const controller = new AbortController()
    const refresh = () => {
      void workspaceRequest<Home>(root, undefined, controller.signal).then(next => {
        if (controller.signal.aborted) return
        setHome(next)
        if (session.professionalOnboarding && !session.localTest) {
          const campaign = readProfessionalCampaign()
          if (campaign) void workspaceRequest('/professional/campaign', campaign)
            .then(() => forgetProfessionalCampaign()).catch(() => {})
        }
        setSelected(current => next.organizations.some(org => org.id === current)
          ? current : next.organizations[0]?.id ?? '')
      }).catch(failure => {
        if (!controller.signal.aborted) {
          setHome(undefined); setDetail(undefined); setError(errorText(failure))
        }
      })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [session, revision])

  useEffect(() => {
    if (!selected || !session?.professionalPilot || !home?.organizations.some(org => org.id === selected)) {
      setDetail(undefined)
      return
    }
    setDetail(current => current?.organization.id === selected ? current : undefined)
    const controller = new AbortController()
    const refresh = () => {
      void workspaceRequest<Detail>(orgPath(selected), undefined, controller.signal).then(next => {
        if (!controller.signal.aborted) setDetail(next)
      }).catch(failure => {
        if (!controller.signal.aborted) { setDetail(undefined); setError(errorText(failure)) }
      })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [selected, session, home, revision])

  async function mutate(action: () => Promise<void>, message: string) {
    setBusy(true); setError(''); setNotice('')
    try {
      await action()
      setNotice(message)
      setRevision(current => current + 1)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void mutate(async () => {
      const organization = await workspaceRequest<Organization>(root + '/organizations', { name })
      setName('')
      setSelected(organization.id)
    }, 'Organization ready.')
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void mutate(async () => {
      await workspaceRequest(orgPath(selected) + '/invitations', { email })
      setEmail('')
    }, 'Invitation saved. Copy the invitation message or open an addressed email draft below. No email was sent automatically.')
  }

  useEffect(() => {
    if (session?.professionalOnboarding && home?.canCreate && home.pilotRequest && home.organizations.length === 0)
      setName(current => current || home.pilotRequest!.businessName)
  }, [session?.professionalOnboarding, home])

  const createForm = <form onSubmit={create}>
    <label className="focus-field">Business name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label>
    <button type="submit" disabled={busy || !name.trim()}>Create organization</button>
  </form>

  const current = home?.organizations.find(org => org.id === selected)
  const opened = detail?.organization.id === selected ? detail : undefined
  const isOwner = opened?.organization.role === 'owner'
  // Work that needs attention comes first; an agency without a live wedding starts at its projects.
  const start: View = opened?.weddings?.some(wedding => !wedding.exportOnly) ? 'dashboard' : 'projects'
  const openedId = opened?.organization.id
  // Settled once per organization, so creating the first wedding doesn't move someone off its next steps.
  useEffect(() => {
    setView(openedId ? start : undefined)
    setCreateRequest({ organization: '', count: 0 })
  }, [openedId]) // eslint-disable-line react-hooks/exhaustive-deps
  const activeView = !view || (!isOwner && view !== 'dashboard' && view !== 'projects') ? start : view
  // The list is a menu that closes on choosing, so it is keyed to the choice.
  const switcher = home && <details className="wedding-tools professional-switcher" key={selected}>
    <summary className="focus-secondary">{home.organizations.length > 1 ? 'Switch organization' : 'Organizations'}</summary>
    <div>
      <ul className="professional-organization-list">{home.organizations.map(org => <li key={org.id}>
        <button type="button" className="focus-secondary professional-org-button" disabled={busy}
          aria-pressed={selected === org.id} onClick={() => { setSelected(org.id); setEmail(''); setError(''); setNotice('') }}>
          <strong>{org.name}</strong><small>{org.role === 'owner' ? 'Owner' : 'Staff'}</small>
        </button>
      </li>)}</ul>
      {home.canCreate && <details className="professional-new-organization"><summary>Create an organization</summary>{createForm}</details>}
    </div>
  </details>
  // Which weddings a staff member works on, so someone without one stands out. Finished and refunded weddings don't count.
  function staffWeddings(member: { accountId: string; name: string }) {
    const names = (opened?.weddings ?? []).filter(wedding => !wedding.exportOnly && wedding.date >= calendarToday(wedding.timeZone)
      && wedding.assignedStaff?.includes(member.accountId)).map(wedding => wedding.name)
    return <div><strong>{member.name}</strong>
      {names.length ? <small>{names.join(', ')}</small> : <small className="professional-unassigned">No upcoming wedding assigned</small>}</div>
  }

  return <main className="focus professional-workspace">
    <header className="wedding-entry-header">
      <div>
        <a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a>
        <h1>Professional workspace</h1>
        {session?.name && <p className="professional-account">Signed in as {session.name}</p>}
      </div>
      <a className="focus-secondary" href="#workspace">← My weddings</a>
    </header>
    <ErrorNotice>{error}</ErrorNotice>
    <SavedNotice>{notice}</SavedNotice>
    {!session && !error && <LoadingNotice>Opening workspace…</LoadingNotice>}
    {session && !session.name && <section className="focus-card">
      <h2>Sign in to continue</h2>
      {session.professionalOnboarding && !session.localTest ? <>
        <p>Use your Google account to request pilot access, accept a team invitation or open your organization.</p>
        <a className="package-button" href={session.professionalURL || '/auth/google/start?professional=1'}>Continue with Google</a>
        <p><a href="/for-wedding-planners">See how the professional planner works</a></p>
      </> : <>
        <p>Sign in with your Google account, then return to Professional workspace from My weddings.</p>
        <a className="package-button" href={session.workspaceURL || '#workspace'}>Open My weddings</a>
      </>}
    </section>}
    {session?.name && !session.professionalPilot && <section className="focus-card">
      <h2>Professional pilot is not enabled</h2>
      <p>Your existing weddings and invitation projects are still available from My weddings.</p>
    </section>}
    {session?.name && session.professionalPilot && <>
      {home?.organizations.length === 0 && <p className="professional-pilot-note">Manage organization weddings, reuse planning templates, and track deadlines across projects. Existing weddings remain in My weddings with their current access and payments. Joining a team does not automatically share weddings.</p>}
      {!home && !error && <LoadingNotice>Loading organizations…</LoadingNotice>}
      {home && <div className="professional-layout">
        {/* An invitation comes first: someone invited to a team has nothing to set up. */}
        {!!home.invitations.length && <section className="focus-card">
          <h2>{home.organizations.length ? 'Team invitations' : 'Join a team'}</h2>
          <p>Accept an invitation to join the organization you were invited to. You do not need to request pilot creator access.</p>
          <ul className="professional-team-list">{home.invitations.map(item => <li key={item.id}>
            <div><strong>{item.name}</strong>{item.expiresAt && <small>Expires {invitationExpiry(item.expiresAt)}</small>}</div>
            <button type="button" disabled={busy} onClick={() => void mutate(async () => {
              const result = await workspaceRequest<{ id: string }>(root + '/invitations/' + encodeURIComponent(item.id) + '/accept', {})
              setSelected(result.id)
            }, 'You joined the organization.')}>Accept</button>
          </li>)}</ul>
        </section>}
        {!session.professionalOnboarding && home.organizations.length === 0 && (home.canCreate ? <section className="focus-card">
          <h2>Start an agency</h2>
          {createForm}
        </section> : !home.invitations.length && <section className="focus-card"><h2>Join a team</h2>
          <p>Ask your organization owner to invite the Google email you signed in with. Creating an organization requires pilot approval.</p>
        </section>)}
        <div className="professional-detail">
          {session.professionalOnboarding && !current && home.organizations.length === 0 && (home.canCreate ?
            <section className="focus-card professional-onboarding-card">
              <h2>Set up your wedding planning business</h2>
              {home.pilotRequest && <p role="status">Your pilot access is approved. Create your organization to get started.</p>}
              <p>Create an organization for your team and clients. Your existing personal weddings stay separate.</p>
              <form onSubmit={create}>
                <label className="focus-field">Business or agency name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} placeholder="Your wedding planning business" /></label>
                <button type="submit" disabled={busy || !name.trim()}>{busy ? 'Creating organization…' : 'Create organization'}</button>
              </form>
              <p className="professional-help">Next you can create a client wedding, use an available wedding credit or Family Pass, and invite your team.</p>
            </section> :
            <ProfessionalPilotRequestForm key={home.pilotRequest?.updatedAt || 'new'} request={home.pilotRequest} busy={busy} mutate={mutate} />)}
          {current && !opened && <section className="focus-card professional-org-heading"><div><h2>{current.name}</h2><LoadingNotice>Opening organization…</LoadingNotice></div>
            {home.organizations.length > 1 && switcher}</section>}
          {opened && home.organizations.some(org => org.id === opened.organization.id) && <>
            <section className="focus-card professional-org-heading">
              <div><h2>{opened.organization.name}</h2><p>{isOwner ? 'Organization owner' : 'Staff member'} · Pilot workspace</p></div>
              <div className="focus-actions">
                {(home.organizations.length > 1 || home.canCreate) && switcher}
                {isOwner && <button type="button" disabled={busy} onClick={() => { setView('projects'); setCreateRequest(request => ({ organization: opened.organization.id, count: request.count + 1 })) }}>New wedding</button>}
              </div>
              {isOwner && opened.credits && <p className="professional-credit-balance">{opened.credits.available} wedding {opened.credits.available === 1 ? 'credit' : 'credits'} available</p>}
            </section>
            <nav className="professional-tabs" aria-label="Organization sections">
              <button type="button" className="focus-secondary" aria-pressed={activeView === 'dashboard'} onClick={() => setView('dashboard')}>Dashboard</button>
              <button type="button" className="focus-secondary" aria-pressed={activeView === 'projects'} onClick={() => setView('projects')}>Projects</button>
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'templates'} onClick={() => setView('templates')}>Templates</button>}
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'clients'} onClick={() => setView('clients')}>Clients</button>}
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'team'} onClick={() => setView('team')}>Team</button>}
            </nav>
            <div hidden={activeView !== 'projects'}><ProfessionalProjects key={opened.organization.id} organizationId={opened.organization.id}
              owner={opened.organization.role === 'owner'} staff={opened.staff} weddings={opened.weddings ?? []}
              passRequired={opened.passRequired} passAvailable={opened.passAvailable} credits={opened.credits} templates={opened.templates ?? []}
              onboarding={session.professionalOnboarding} activation={opened.activation} onNavigate={setView} createRequest={createRequest.organization === opened.organization.id ? createRequest.count : 0} busy={busy} mutate={mutate} /></div>
            {activeView === 'dashboard' && <ProfessionalOperations key={opened.organization.id} organizationId={opened.organization.id} revision={revision} />}
            {isOwner && <div hidden={activeView !== 'templates'}><ProfessionalTemplates key={opened.organization.id} organizationId={opened.organization.id}
              weddings={opened.weddings ?? []} templates={opened.templates ?? []} busy={busy} mutate={mutate} /></div>}
            {isOwner && <div hidden={activeView !== 'clients'}><ProfessionalClientAdmin key={opened.organization.id} organizationId={opened.organization.id} weddings={opened.weddings ?? []} /></div>}
            {isOwner && <div hidden={activeView !== 'team'}><section className="focus-card">
              <h2>Team</h2>
              <p>Staff invitations are tied to their verified Google email. They expire after seven days and can be withdrawn before acceptance.</p>
              <form onSubmit={invite} className="professional-invite-form">
                <label className="focus-field">Staff Google email<input placeholder="name@example.com" type="email" value={email}
                  onChange={event => setEmail(event.target.value)} required maxLength={254} /></label>
                <button type="submit" disabled={busy || !email.trim()}>Invite staff</button>
              </form>
              <p className="professional-help">No email is sent automatically. After saving an invitation, copy its message or open an email draft below. Only the invited verified Google email can accept it. Reinviting the same email renews the seven-day window.</p>
              <h3>Active staff ({opened.staff.length})</h3>
              {opened.staff.length === 0 && <p>No staff members yet.</p>}
              <ul className="professional-team-list">{opened.staff.map(member => <li key={member.accountId}>
                {staffWeddings(member)}
                <button className="focus-secondary" type="button" disabled={busy} aria-label={'Remove ' + member.name}
                  onClick={() => {
                    if (window.confirm('Remove this staff member? Access granted by organization project assignments will be revoked. Independently granted wedding access will not change.')) {
                      void mutate(async () => {
                        await workspaceRequest(orgPath(selected) + '/staff/' + encodeURIComponent(member.accountId) + '/remove', {})
                      }, 'Staff member removed.')
                    }
                  }}>Remove</button>
              </li>)}</ul>
              <h3>Pending invitations ({opened.invitations.length})</h3>
              {opened.invitations.length === 0 && <p>No pending invitations.</p>}
              <ul className="professional-team-list">{opened.invitations.map(item => <li key={item.id}>
                <div className="professional-invite-address"><strong>{item.email}</strong><ProfessionalInvitationShare invite={item} organization={opened.organization.name} busy={busy} /></div>
                <button className="focus-secondary" type="button" disabled={busy} aria-label={'Withdraw invitation for ' + item.email}
                  onClick={() => void mutate(async () => {
                    await workspaceRequest(orgPath(selected) + '/invitations/' + encodeURIComponent(item.id) + '/revoke', {})
                  }, 'Invitation withdrawn.')}>Withdraw</button>
              </li>)}</ul>
            </section></div>}
          </>}
        </div>
      </div>}
    </>}
  </main>
}
