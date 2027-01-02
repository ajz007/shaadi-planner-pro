import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { readProfessionalCampaign, forgetProfessionalCampaign } from './ProfessionalCampaign'
import { invitationExpiry } from './ProfessionalInvitationShare'
import type { TeamInvitation } from './ProfessionalInvitationShare'
import { ProfessionalProjects } from './ProfessionalProjects'
import { ProfessionalTemplates } from './ProfessionalTemplates'
import type { ProfessionalTemplateSummary } from './ProfessionalTemplates'
import { ProfessionalMyWork } from './ProfessionalMyWork'
import { ProfessionalOperations } from './ProfessionalOperations'
import { ProfessionalClientAdmin } from './ProfessionalClientAdmin'
import { ProfessionalVendors } from './ProfessionalVendors'
import { ProfessionalPhone } from './ProfessionalPhone'
import { VendorPhone } from './VendorContacts'
import { ProfessionalTeam } from './ProfessionalTeam'
import { ProfessionalBrand } from './ProfessionalBrand'
import type { BrandSettings } from './ProfessionalBrand'
import './professional-phase2.css'
import type { ProfessionalWedding, ProfessionalCredits, ProfessionalActivation } from './ProfessionalProjects'
import { ProfessionalPilotRequestForm } from './ProfessionalPilotRequest'
import type { ProfessionalPilotRequest } from './ProfessionalPilotRequest'
import { ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { PlannerGuideLink, PlannerVideoLink } from './PlannerVideoLink'
import './focus.css'
import './professional-workspace.css'
import { Icon } from './Icons'

type View = 'my-work' | 'dashboard' | 'projects' | 'vendors' | 'templates' | 'clients' | 'team' | 'brand'
type Session = { admin?: boolean; accountId?: string; configured: boolean; name?: string; professionalPilot?: boolean; workspaceURL?: string; professionalURL?: string; professionalOnboarding?: boolean; localTest?: boolean; agencies?: { id: string; name: string }[] }
type Organization = { id: string; name: string; role: 'owner' | 'staff'; phone?: string; late?: number; new?: number }
type Invitation = TeamInvitation
type Staff = { accountId: string; name: string; phone?: string }
type Home = { canCreate: boolean; organizations: Organization[]; invitations: Invitation[]; pilotRequest?: ProfessionalPilotRequest; kitLink?: string }
type Detail = { organization: Organization; staff: Staff[]; invitations: Invitation[]; weddings: ProfessionalWedding[]; passRequired: boolean; passAvailable: boolean; credits?: ProfessionalCredits; templates?: ProfessionalTemplateSummary[]; activation?: ProfessionalActivation; brand?: BrandSettings }

const root = '/professional'
const orgPath = (id: string) => root + '/organizations/' + encodeURIComponent(id)
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Could not complete the request.'

export function ProfessionalWorkspace() {
  const { request: workspaceRequest } = useWorkspaceData()
  const [session, setSession] = useState<Session>()
  const [checking, setChecking] = useState(true)
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let controller: AbortController | undefined
    const refresh = () => {
      setChecking(true)
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      void workspaceRequest<Session>('/session', undefined, signal).then(next => {
        if (signal.aborted) return
        setChecking(false)
        setFailure('')
        setSession(next)
      }).catch(error => {
        if (!signal.aborted) { setChecking(false); setFailure(errorText(error)) }
      })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { controller?.abort(); window.removeEventListener('focus', refresh) }
  }, [attempt])

  // Preserve drafts on ordinary focus. A different account must get a fresh component tree.
  return <>
    {checking && <LoadingNotice>Checking account…</LoadingNotice>}
    {!checking && failure && <main className="focus"><ErrorNotice onRetry={() => setAttempt(n => n + 1)}>{failure}</ErrorNotice></main>}
    <div hidden={checking || !!failure} inert={checking || !!failure}>
      <AgencyWorkspace key={session?.accountId || session?.name || 'anonymous'} session={session} />
    </div>
  </>
}

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase()

function AgencyWorkspace({ session }: { session?: Session }) {
  const { request: workspaceRequest, preview } = useWorkspaceData()
  const [home, setHome] = useState<Home>()
  const [detail, setDetail] = useState<Detail>()
  // A wedding's agency link names the organization to come back to.
  // It can also lead to one wedding's client portal.
  const [link] = useState(() => new URLSearchParams(window.location.hash.split('?')[1]))
  const [selected, setSelected] = useState(link.get('organization') ?? '')
  const [view, setView] = useState<View>()
  // Which organization "New wedding" was chosen in, so its form never opens in another one.
  const [createRequest, setCreateRequest] = useState({ organization: '', count: 0 })
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!session?.name || !session.professionalPilot) return
    const controller = new AbortController()
    setLoadError('')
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
          setHome(undefined); setDetail(undefined); setLoadError(errorText(failure))
        }
      })
    }
    refresh()
    return () => controller.abort()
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
        if (!controller.signal.aborted) { setDetail(undefined); setLoadError(errorText(failure)) }
      })
    }
    refresh()
    return () => controller.abort()
  }, [selected, session?.professionalPilot, home])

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
      const organization = await workspaceRequest<Organization>(root + '/organizations', { name, phone })
      setName(''); setPhone('')
      setSelected(organization.id)
    }, 'Agency ready.')
  }

  useEffect(() => {
    if (session?.professionalOnboarding && home?.canCreate && home.pilotRequest && home.organizations.length === 0) {
      setName(current => current || home.pilotRequest!.businessName)
      setPhone(current => current || home.pilotRequest!.phone || '')
    }
  }, [session?.professionalOnboarding, home])

  const phoneField = <label className="focus-field">Business phone (optional)<input type="tel" maxLength={40} value={phone} placeholder="+91 98XXX XXXXX" onChange={event => setPhone(event.target.value)} /></label>
  const createForm = <form onSubmit={create}>
    <label className="focus-field">Business name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label>
    {phoneField}
    <button type="submit" disabled={busy || !name.trim()}>Create agency</button>
  </form>

  const current = home?.organizations.find(org => org.id === selected)
  const opened = detail?.organization.id === selected ? detail : undefined
  const isOwner = opened?.organization.role === 'owner'
  // Work that needs attention comes first; an agency without a live wedding starts at its projects.
  // Staff start with their own tasks, the owner with everyone's.
  const start: View = !opened?.weddings?.some(wedding => !wedding.exportOnly) ? 'projects' : isOwner ? 'dashboard' : 'my-work'
  const alerts = [current?.new && current.new + ' new', current?.late && current.late + ' late'].filter(Boolean).join(', ')
  // An unchanged count leaves the page alone, rather than have it read the organization again.
  const setAlerts = (id: string, counts: { late?: number; new: number }) => setHome(home => home?.organizations.some(org =>
    org.id === id && ((counts.late !== undefined && (org.late ?? 0) !== counts.late) || (org.new ?? 0) !== counts.new))
    ? { ...home, organizations: home.organizations.map(org => org.id === id ? { ...org, ...counts } : org) } : home)
  // The session already knows the agencies, so the name is there before the agency itself has loaded.
  const shownName = current?.name ?? (home ? '' : (session?.agencies?.find(agency => agency.id === selected) ?? session?.agencies?.[0])?.name ?? '')
  const openedId = opened?.organization.id
  // Settled once per organization, so creating the first wedding doesn't move someone off its next steps.
  useEffect(() => {
    setView(!openedId ? undefined : isOwner && link.get('client') && link.get('organization') === openedId ? 'clients' : start)
    setCreateRequest({ organization: '', count: 0 })
  }, [openedId]) // eslint-disable-line react-hooks/exhaustive-deps
  const activeView = !view || (!isOwner && !['my-work', 'dashboard', 'projects', 'vendors'].includes(view)) ? start : view
  const myWorkTab = <button type="button" className="focus-secondary" aria-pressed={activeView === 'my-work'} onClick={() => setView('my-work')}>My work{alerts && ' (' + alerts + ')'}</button>
  // The list is a menu that closes on choosing, so it is keyed to the choice.
  const switcher = home && <details className="wedding-tools professional-switcher" key={selected}>
    <summary className="focus-secondary" aria-label={home.organizations.length > 1 ? 'Switch agency' : 'Agencies'}>
      {home.organizations.length > 1 ? <span>Switch<span className="wide-word"> agency</span></span> : 'Agencies'}</summary>
    <div>
      <ul className="professional-organization-list">{home.organizations.map(org => <li key={org.id}>
        <button type="button" className="focus-secondary professional-org-button" disabled={busy}
          aria-pressed={selected === org.id} onClick={() => { setSelected(org.id); setError(''); setNotice('') }}>
          <strong>{org.name}</strong><small>{org.role === 'owner' ? 'Owner' : 'Staff'}</small>
        </button>
      </li>)}</ul>
      {home.canCreate && <details className="professional-new-organization"><summary>Create an agency</summary>{createForm}</details>}
    </div>
  </details>
  const kitDownload = home?.kitLink && <p className="professional-kit"><a href={home.kitLink}><Icon name="download" />Download your free Excel planner</a> (ZIP file)</p>
  return <main className="focus professional-workspace">
    <header className="agency-header">
      {shownName && (opened?.brand?.logoUrl ? <img className="agency-logo" src={opened.brand.logoUrl} alt="" />
        : <span className="agency-initials" aria-hidden="true">{initials(shownName)}</span>)}
      <div className="agency-title">
        {!shownName && <a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a>}
        <h1>{shownName || 'For wedding planners'}</h1>
        {session?.name && <p>{current && (current.role === 'owner' ? 'Owner · ' : 'Staff member · ')}{session.name}
          {session.admin && !preview && <> · <a href="/admin">Admin</a></>}</p>}
        {opened && (isOwner || opened.organization.phone) && <p>
          {opened.organization.phone ? <VendorPhone name={opened.organization.name} phone={opened.organization.phone} />
            : <button type="button" className="agency-add-phone" onClick={() => setView('brand')}>Add your phone number</button>}
          {isOwner && opened.credits && <> · <span className="agency-credits">{opened.credits.available} wedding {opened.credits.available === 1 ? 'credit' : 'credits'}</span></>}
        </p>}
      </div>
      <div className="focus-actions agency-actions">
        {home && !!home.organizations.length && (home.organizations.length > 1 || home.canCreate) && switcher}
        {!preview && <a className="focus-secondary" href="#workspace"><Icon name="list" />My weddings</a>}
        {opened && isOwner && <button type="button" disabled={busy} onClick={() => { setView('projects'); setCreateRequest(request => ({ organization: opened.organization.id, count: request.count + 1 })) }}><Icon name="add" />New wedding</button>}
      </div>
    </header>
    <ErrorNotice onRetry={() => setRevision(n => n + 1)}>{loadError}</ErrorNotice>
    <ErrorNotice>{error}</ErrorNotice>
    <SavedNotice>{notice}</SavedNotice>
    {!session && !error && <LoadingNotice>Opening workspace…</LoadingNotice>}
    {session && !session.name && <section className="focus-card">
      <h2>Sign in to continue</h2>
      {session.professionalOnboarding && !session.localTest ? <>
        <p>Use your Google account to start your agency, join a team or open the agency you already have.</p>
        <a className="package-button" href={session.professionalURL || '/auth/google/start?professional=1'}>Continue with Google</a>
        <p><a href="/for-wedding-planners">See what it does for wedding planners</a></p>
        <p><PlannerVideoLink /></p>
      </> : <>
        <p>Sign in with your Google account, then come back here from My weddings.</p>
        <a className="package-button" href={session.workspaceURL || '#workspace'}>Open My weddings</a>
      </>}
    </section>}
    {session?.name && !session.professionalPilot && <section className="focus-card">
      <h2>Professional pilot is not enabled</h2>
      <p>Your existing weddings and invitation projects are still available from My weddings.</p>
    </section>}
    {session?.name && session.professionalPilot && <>
      {home?.organizations.length === 0 && <p className="professional-pilot-note">Manage agency weddings, reuse planning templates, and track deadlines across projects. Existing weddings remain in My weddings with their current access and payments. Joining a team does not automatically share weddings.</p>}
      {!home && !error && !loadError && <LoadingNotice>Loading agencies…</LoadingNotice>}
      {home && <div className="professional-layout">
        {/* An invitation comes first: someone invited to a team has nothing to set up. */}
        {!!home.invitations.length && <section className="focus-card">
          <h2>{home.organizations.length ? 'Team invitations' : 'Join a team'}</h2>
          <p>Accept an invitation to join the agency you were invited to. You do not need to request an account of your own.</p>
          <ul className="professional-team-list">{home.invitations.map(item => <li key={item.id}>
            <div><strong>{item.name}</strong>{item.expiresAt && <small>Expires {invitationExpiry(item.expiresAt)}</small>}</div>
            <button type="button" disabled={busy} onClick={() => void mutate(async () => {
              const result = await workspaceRequest<{ id: string }>(root + '/invitations/' + encodeURIComponent(item.id) + '/accept', {})
              setSelected(result.id)
            }, 'You joined the agency.')}>Accept</button>
          </li>)}</ul>
        </section>}
        {!session.professionalOnboarding && home.organizations.length === 0 && (home.canCreate ? <section className="focus-card">
          <h2>Start an agency</h2>
          {createForm}
        </section> : !home.invitations.length && <section className="focus-card"><h2>Join a team</h2>
          <p>Ask your agency owner to invite the Google email you signed in with. Creating an agency requires pilot approval.</p>
        </section>)}
        <div className="professional-detail">
          {session.professionalOnboarding && !current && home.organizations.length === 0 && (home.canCreate ?
            <section className="focus-card professional-onboarding-card">
              <h2>Set up your wedding planning business</h2>
              {home.pilotRequest && <p role="status">Your request is approved. Create your agency to get started.</p>}
              <p>Create an agency for your team and clients. Your existing personal weddings stay separate.</p>
              <form onSubmit={create}>
                <label className="focus-field">Business or agency name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} placeholder="Your wedding planning business" /></label>
                {phoneField}
                <button type="submit" disabled={busy || !name.trim()}>{busy ? 'Creating agency…' : 'Create agency'}</button>
              </form>
              <p className="professional-help">Next you can invite your team and create a client wedding. Your first one is free: the credit is added when you create your agency.</p>
              <p><PlannerVideoLink /> · <PlannerGuideLink /></p>
              {kitDownload}
            </section> :
            <ProfessionalPilotRequestForm key={home.pilotRequest?.updatedAt || 'new'} request={home.pilotRequest} busy={busy} mutate={mutate} />)}
          {current && !opened && !loadError && <LoadingNotice>Opening agency…</LoadingNotice>}
          {opened && home.organizations.some(org => org.id === opened.organization.id) && <>
            <nav className="professional-tabs" aria-label="Agency sections">
              {!isOwner && myWorkTab}
              <button type="button" className="focus-secondary" aria-pressed={activeView === 'dashboard'} onClick={() => setView('dashboard')}>Dashboard</button>
              {isOwner && myWorkTab}
              <button type="button" className="focus-secondary" aria-pressed={activeView === 'projects'} onClick={() => setView('projects')}>Projects</button>
              <button type="button" className="focus-secondary" aria-pressed={activeView === 'vendors'} onClick={() => setView('vendors')}>Vendors</button>
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'templates'} onClick={() => setView('templates')}>Templates</button>}
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'clients'} onClick={() => setView('clients')}>Clients</button>}
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'team'} onClick={() => setView('team')}>Team</button>}
              {isOwner && <button type="button" className="focus-secondary" aria-pressed={activeView === 'brand'} onClick={() => setView('brand')}>Brand</button>}
            </nav>
            <div hidden={activeView !== 'projects'}><ProfessionalProjects key={opened.organization.id} organizationId={opened.organization.id}
              owner={opened.organization.role === 'owner'} staff={opened.staff} weddings={opened.weddings ?? []}
              passRequired={opened.passRequired} passAvailable={opened.passAvailable} credits={opened.credits} templates={opened.templates ?? []}
              onboarding={session.professionalOnboarding} activation={opened.activation} onNavigate={setView} createRequest={createRequest.organization === opened.organization.id ? createRequest.count : 0} busy={busy} mutate={mutate} /></div>
            {activeView === 'my-work' && <ProfessionalMyWork key={opened.organization.id} organizationId={opened.organization.id} onAlertsChange={counts => setAlerts(opened.organization.id, counts)} />}
            {activeView === 'dashboard' && <ProfessionalOperations key={opened.organization.id} organizationId={opened.organization.id} revision={revision} />}
            {activeView === 'vendors' && <ProfessionalVendors key={opened.organization.id} organizationId={opened.organization.id} owner={isOwner} />}
            {isOwner && <div hidden={activeView !== 'templates'}><ProfessionalTemplates key={opened.organization.id} organizationId={opened.organization.id}
              weddings={opened.weddings ?? []} templates={opened.templates ?? []} busy={busy} mutate={mutate} /></div>}
            {isOwner && <div hidden={activeView !== 'clients'}><ProfessionalClientAdmin key={opened.organization.id} organizationId={opened.organization.id}
              organization={opened.organization.name} brand={opened.brand} initial={link.get('client') ?? ''} weddings={opened.weddings ?? []} /></div>}
            {isOwner && <div className="agency-details" hidden={activeView !== 'brand'}>
              <section className="focus-card"><h2>Phone number</h2>
                <p>Your team and clients see it with call and WhatsApp links.</p>
                <ProfessionalPhone key={opened.organization.id} name={opened.organization.name} phone={opened.organization.phone} path={orgPath(opened.organization.id) + '/phone'} busy={busy} mutate={mutate} /></section>
              {opened.brand && <ProfessionalBrand key={opened.organization.id} organizationId={opened.organization.id} name={opened.organization.name}
              brand={opened.brand} onSaved={brand => setDetail(current => current?.organization.id === opened.organization.id ? { ...current, brand } : current)} />}</div>}
            {isOwner && <div hidden={activeView !== 'team'}><ProfessionalTeam key={opened.organization.id} path={orgPath(opened.organization.id)} organization={opened.organization.name}
              staff={opened.staff} invitations={opened.invitations} weddings={opened.weddings ?? []} busy={busy} mutate={mutate} onAssign={() => setView('projects')} /></div>}
            {isOwner && kitDownload}
          </>}
        </div>
      </div>}
    </>}
  </main>
}
