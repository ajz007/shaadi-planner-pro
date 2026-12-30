import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { PlannerGuideLink, PlannerVideoLink } from './PlannerVideoLink'
import './professional-projects.css'
import { ProfessionalCreditCheckout } from './ProfessionalCreditCheckout'
import { ProfessionalPhone } from './ProfessionalPhone'
import type { ProfessionalTemplateSummary } from './ProfessionalTemplates'

export type ProfessionalWedding = {
  id: string; name: string; date: string; timeZone: string; role: 'owner' | 'co-organizer'
  exportOnly?: boolean; accessEndsAt?: string; assignedStaff?: string[]; clientPhone?: string
}
export type ProfessionalCredits = {
  available: number; used: number; revoked: number
  freeWedding?: boolean; freeWeddingIn?: string
  grants: { id: string; kind: 'complimentary' | 'purchase'; quantity: number; available: number; used: number; revoked: number; grantedAt: string }[]
}
export type ProfessionalActivation = { hasGuests: boolean; hasPublishedPortal: boolean }
type Staff = { accountId: string; name: string }
type DateFilter = 'all' | 'upcoming' | 'past'
type Props = {
  organizationId: string; owner: boolean; staff: Staff[]; weddings: ProfessionalWedding[]
  passRequired: boolean; passAvailable: boolean; credits?: ProfessionalCredits; busy: boolean; templates: ProfessionalTemplateSummary[]
  createRequest?: number; onboarding?: boolean; activation?: ProfessionalActivation; onNavigate?: (view: 'team' | 'templates' | 'clients') => void
  mutate: (action: () => Promise<void>, message: string) => Promise<void>
}

const projectRoot = (organization: string) => '/professional/organizations/' + encodeURIComponent(organization) + '/weddings'
const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'support@shaadiplannerpro.com'

export function calendarToday(zone: string) {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' } as const
  let date: Intl.DateTimeFormatPart[]
  try { date = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: zone }).formatToParts(new Date()) }
  catch { date = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).formatToParts(new Date()) }
  return ['year', 'month', 'day'].map(type => date.find(part => part.type === type)?.value ?? '').join('-')
}

function weddingDate(date: string) {
  // Date-only values represent the venue calendar date, not a UTC instant
  // to be shifted into the browser's timezone.
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'))
}

export function ProfessionalProjects({ organizationId, owner, staff, weddings, passRequired, passAvailable, credits, busy, templates, createRequest = 0, onboarding, activation, onNavigate, mutate }: Props) {
  const { request: workspaceRequest, links } = useWorkspaceData()
  const [search, setSearch] = useState('')
  const [dateFilter, setDateFilter] = useState<DateFilter>('all')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [date, setDate] = useState('')
  const [zone, setZone] = useState(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    return !detected || detected === 'Asia/Calcutta' ? 'Asia/Kolkata' : detected
  })
  const [confirmPass, setConfirmPass] = useState(false)
  const [funding, setFunding] = useState<'credit' | 'family'>(() => credits && (credits.available > 0 || !passAvailable) ? 'credit' : 'family')
  const useCredit = Boolean(credits && funding === 'credit')
  const fundsAvailable = useCredit ? (credits?.available ?? 0) > 0 : passAvailable
  const needsConfirm = passRequired || useCredit
  const [templateId, setTemplateId] = useState('')
  const selectedTemplate = templates.find(item => item.id === templateId)
  const creationKey = useRef('')

  const activeWedding = weddings.find(item => !item.exportOnly)
  const fundingReady = !passRequired || passAvailable || (credits?.available ?? 0) > 0
  const trialLink = 'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Request pilot wedding credit — ' + organizationId)
  // An agency made before the free wedding was automatic can still add it here.
  const freeWedding = credits?.freeWedding && <button type="button" disabled={busy} onClick={() => void mutate(async () => {
    await workspaceRequest('/professional/organizations/' + encodeURIComponent(organizationId) + '/free-wedding', {})
    setFunding('credit'); setConfirmPass(false)
  }, 'Your free wedding is added. You can create your first client wedding now.')}>Add my free wedding</button>
  const freeWeddingIn = credits?.freeWeddingIn && 'Your free wedding is waiting in ' + credits.freeWeddingIn + '. Switch to that organization to use it.'
  function openCreate() {
    setCreating(true)
    requestAnimationFrame(() => document.getElementById('professional-project-create-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }

  // "New wedding" above the tabs opens this form.
  useEffect(() => { if (createRequest) openCreate() }, [createRequest])

  const setup = [
    { done: true, label: 'Organization created' },
    { done: Boolean(activeWedding), label: 'First wedding created' },
    { done: Boolean(activation?.hasGuests), label: 'Guest list added' },
    { done: staff.length > 0, label: 'Team invited' },
    { done: Boolean(activation?.hasPublishedPortal), label: 'Client progress shared' },
  ]
  const finished = setup.filter(step => step.done)

  const upcoming = weddings.filter(item => item.date >= calendarToday(item.timeZone)).length
  const filtered = weddings.filter(item => {
    const isUpcoming = item.date >= calendarToday(item.timeZone)
    return item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
      (dateFilter === 'all' || (dateFilter === 'upcoming' ? isUpcoming : !isUpcoming))
  })

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Keep the same key across failures/retries so an unclear response cannot
    // consume two passes for the same submit.
    creationKey.current ||= crypto.randomUUID()
    if (templateId && !selectedTemplate) return
    const payload = { name, clientPhone, date, timeZone: zone.trim(), creationKey: creationKey.current, useFamilyPass: confirmPass && !useCredit,
      ...(useCredit ? { useProfessionalCredit: confirmPass } : {}),
      ...(selectedTemplate ? { templateId: selectedTemplate.id, templateRevision: selectedTemplate.revision } : {}) }
    void mutate(async () => {
      await workspaceRequest<{ id: string }>(projectRoot(organizationId), payload)
      creationKey.current = ''
      setName(''); setClientPhone(''); setDate(''); setConfirmPass(false); setCreating(false); setTemplateId('')
    }, 'Wedding project created.')
  }

  function assign(event: FormEvent<HTMLFormElement>, wedding: ProfessionalWedding) {
    event.preventDefault()
    const member = String(new FormData(event.currentTarget).get('member') || '')
    if (!member) return
    void mutate(async () => {
      await workspaceRequest(projectRoot(organizationId) + '/' + encodeURIComponent(wedding.id) + '/staff/' + encodeURIComponent(member) + '/assign', {})
    }, 'Staff member assigned to wedding.')
  }

  return <section className="focus-card professional-projects" aria-labelledby="professional-projects-title">
    <div className="professional-projects-header">
      <div><h2 id="professional-projects-title">Wedding projects</h2>
        <p>{owner ? 'Your organization’s weddings' : 'Weddings assigned to you'}</p></div>
      {owner && <button type="button" className="focus-secondary" disabled={busy} aria-expanded={creating}
        onClick={() => setCreating(value => !value)}>{creating ? 'Close setup' : 'Create wedding'}</button>}
    </div>
    {owner && onboarding && (!activeWedding || !activation?.hasGuests || staff.length === 0 || !activation?.hasPublishedPortal) &&
      <details className="professional-getting-started" open={!activeWedding || !activation?.hasGuests}>
        <summary>Get your first client wedding running · {finished.length} of {setup.length} done</summary>
        <p className="professional-help">Done: {finished.map(step => step.label.toLocaleLowerCase()).join(', ')}. <PlannerVideoLink /> · <PlannerGuideLink /></p>
        <ul className="professional-setup-list">
          {!activeWedding && <li><div><strong>Wedding access</strong><span>{fundingReady ? 'You have a wedding credit or Family Pass to use.' : freeWedding ? 'Your first client wedding is free. Add it to start.' : freeWeddingIn || 'Email us for a wedding credit, or use a personal Family Pass.'}</span></div>
            {fundingReady ? <span className="professional-setup-state">Ready</span> : freeWedding || (!freeWeddingIn && <a href={trialLink}>Email us for a credit</a>)}</li>}
          {!activeWedding && <li><div><strong>Create your first wedding</strong><span>Start from a blank plan or a reusable template.</span></div>
            <button type="button" className="focus-secondary" disabled={busy} onClick={openCreate}>Set up wedding</button></li>}
          {!activation?.hasGuests && <li><div><strong>Add or import your guest list</strong><span>Use the existing planner’s guest management.</span></div>
            {activeWedding ? <a href={links.wedding + encodeURIComponent(activeWedding.id) + '/guests'}>Open guest list</a> : <span>After setup</span>}</li>}
          {staff.length === 0 && <li><div><strong>Invite your team (optional)</strong><span>Assign staff only to the weddings they manage.</span></div>
            <button type="button" className="focus-secondary" disabled={busy} onClick={() => onNavigate?.('team')}>Invite staff</button></li>}
          {!activation?.hasPublishedPortal && <li><div><strong>Share client progress (optional)</strong><span>Publish a private portal with the milestones you choose.</span></div>
            {activeWedding ? <button type="button" className="focus-secondary" disabled={busy} onClick={() => onNavigate?.('clients')}>Set up portal</button> : <span>After setup</span>}</li>}
        </ul>
      </details>}
    {owner && creating && <div className="professional-project-create" id="professional-project-create-form">
      <h3>Create a new organization wedding</h3>
      <p>This opens the existing full wedding planner for a new client project. Personal weddings are not moved or duplicated.</p>
      {credits ? <p>Choose what to use for this wedding. A wedding credit is spent only when the project is successfully created.</p> :
        passRequired && <p>{passAvailable ? 'One unused Family Pass on your account is available. Creating this project consumes it and uses its usual access period.' :
        <>No unused Family Pass is available. <a href={'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Professional pilot wedding pass')}>Contact pilot support</a> about a pass before creating a wedding.</>}</p>}
      <form onSubmit={create}>
        <label className="focus-field">Wedding / client name<input required disabled={busy} maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
        <label className="focus-field">Client phone (optional)<input type="tel" maxLength={40} disabled={busy} value={clientPhone} placeholder="+91 98XXX XXXXX" onChange={event => setClientPhone(event.target.value)} /></label>
        <p className="professional-help">Only you see the client’s number. Your staff don’t.</p>
        <div className="professional-project-fields">
          <label className="focus-field">Wedding date<input type="date" required disabled={busy} value={date} onChange={event => setDate(event.target.value)} /></label>
          <label className="focus-field">Venue time zone<input required disabled={busy} value={zone} onChange={event => setZone(event.target.value)} placeholder="Asia/Kolkata" /></label>
        </div>
        {templates.length > 0 || templateId ? <label className="focus-field">Planning template (optional)
          <select value={templateId} onChange={event => setTemplateId(event.target.value)} disabled={busy}>
            <option value="">Start from a blank wedding</option>
            {templateId && !selectedTemplate && <option value={templateId} disabled>Template no longer available</option>}
            {templates.map(template => <option key={template.id} value={template.id}>{template.name} ({template.functionCount} events, {template.taskCount} tasks)</option>)}
          </select>
        </label> : null}
        {selectedTemplate && <p className="professional-help">This creates new event and task records with dates relative to the new wedding. No guests, staff assignments or payments will be copied.</p>}
        {credits && <label className="focus-field">Project funding
          <select value={funding} disabled={busy} onChange={event => { setFunding(event.target.value as 'credit' | 'family'); setConfirmPass(false) }}>
            <option value="credit">Organization credit ({credits.available} available)</option>
            <option value="family">Personal Family Pass ({passAvailable ? 'available' : 'unavailable'})</option>
          </select>
        </label>}
        {needsConfirm && <label className="professional-pass-confirm">
          <input type="checkbox" disabled={busy} checked={confirmPass} onChange={event => setConfirmPass(event.target.checked)} required />
          {useCredit ? 'Spend one organization wedding credit for this project.' + (credits?.available ? ' ' + (credits.available - 1) + ' will remain.' : '') : 'Use one available Family Pass for this organization wedding.'}
        </label>}
        {credits && !fundsAvailable && !creationKey.current && <p>No unused {useCredit ? 'organization credit' : 'Family Pass'} is available. {useCredit && (freeWedding || freeWeddingIn)}</p>}
        <button type="submit" disabled={busy || !name.trim() || !date || !zone.trim() || (templateId !== '' && !selectedTemplate) || (needsConfirm && ((!fundsAvailable && !creationKey.current) || !confirmPass))}>Create wedding</button>
      </form>
    </div>}
    <div className="professional-project-stats" aria-label="Project counts">
      <div><strong>{weddings.length}</strong><span>Weddings</span></div>
      <div><strong>{upcoming}</strong><span>Today &amp; upcoming</span></div>
      <div><strong>{weddings.length - upcoming}</strong><span>Past wedding dates</span></div>
    </div>
    {owner && credits && <details className="professional-project-create" open={credits.available === 0}>
      <summary>Wedding credits · {credits.available} available</summary>
      <div className="professional-project-stats" aria-label="Wedding credit balance">
        <div><strong>{credits.available}</strong><span>Available</span></div>
        <div><strong>{credits.used}</strong><span>Redeemed (all time)</span></div>
        <div><strong>{credits.revoked}</strong><span>Revoked (all time)</span></div>
      </div>
      <p>One credit creates one full wedding project. Unused credits do not expire. Existing personal passes remain separate.</p>
      {(freeWedding || freeWeddingIn) && <p>{freeWedding ? <>Your first client wedding is free. {freeWedding}</> : freeWeddingIn}</p>}
      <ProfessionalCreditCheckout organizationId={organizationId} busy={busy} />
      <p><a href={'mailto:' + supportEmail + '?subject=' + encodeURIComponent('Professional wedding credits — ' + organizationId)}>Contact support about wedding credits</a></p>
      {(credits.grants ?? []).length > 0 && <details>
        <summary>Credit grant and redemption history</summary>
        <ul className="professional-team-list">{credits.grants.map(grant => <li key={grant.id}>
          <div><strong>{grant.quantity} {grant.kind === 'purchase' ? 'purchased' : 'complimentary'} {grant.quantity === 1 ? 'credit' : 'credits'}</strong>
            <p>{new Date(grant.grantedAt).toLocaleDateString('en-IN')} · {grant.available} available · {grant.used} redeemed{grant.revoked > 0 ? ' · ' + grant.revoked + ' revoked' : ''}</p></div>
        </li>)}</ul>
      </details>}
    </details>}
    <div className="professional-project-fields professional-project-filter">
      <label className="focus-field">Search projects<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Wedding name" /></label>
      <label className="focus-field">Wedding date<select value={dateFilter} onChange={event => setDateFilter(event.target.value as DateFilter)}>
        <option value="all">All dates</option><option value="upcoming">Today &amp; upcoming</option><option value="past">Past dates</option>
      </select></label>
    </div>
    {weddings.length === 0 ? <p>{owner ? 'No organization weddings yet. Create a project for your next client.' :
      'No weddings have been assigned to you. Ask your organization owner to assign a project.'}</p> :
      filtered.length === 0 ? <p>No projects match these filters.</p> : <ul className="professional-project-list">
        {filtered.map(item => {
          const assigned = item.assignedStaff ?? []
          const eligible = staff.filter(member => !assigned.includes(member.accountId))
          const today = calendarToday(item.timeZone)
          return <li key={item.id} className="professional-project-item">
            <div className="professional-project-summary">
              <div><h3>{item.name}</h3><p>{weddingDate(item.date)} · {item.date === today ? 'Today' : item.date > today ? 'Upcoming' : 'Past date'}
                {item.exportOnly && ' · Refunded, export only'}</p></div>
              {item.exportOnly ? <a className="focus-secondary" href={'/api/workspace/weddings/' + encodeURIComponent(item.id) + '/snapshot.xlsx'}>Export wedding</a> :
                <a className="package-button" href={links.wedding + encodeURIComponent(item.id)}>Open wedding →</a>}
            </div>
            {owner && <div className="professional-project-team">
              <h4>Client phone</h4>
              <ProfessionalPhone name={item.name} phone={item.clientPhone} path={projectRoot(organizationId) + '/' + encodeURIComponent(item.id) + '/client-phone'} busy={busy} mutate={mutate} />
              <h4>Assigned staff ({assigned.length})</h4>
              {assigned.length === 0 ? <p className={!item.exportOnly && staff.length > 0 && item.date >= today ? 'professional-unassigned' : undefined}>No staff assigned.</p> : <ul className="professional-team-list">{assigned.map(id => {
                const member = staff.find(person => person.accountId === id)
                return <li key={id}><strong>{member?.name ?? 'Staff member'}</strong>
                  <button type="button" className="focus-secondary" disabled={busy} aria-label={'Unassign ' + (member?.name ?? 'staff member') + ' from ' + item.name}
                    onClick={() => {
                      if (window.confirm('Remove this project assignment? The team member’s access granted by this assignment will end. Their existing tasks and independent access remain.')) {
                        void mutate(async () => {
                          await workspaceRequest(projectRoot(organizationId) + '/' + encodeURIComponent(item.id) + '/staff/' + encodeURIComponent(id) + '/remove', {})
                        }, 'Project assignment removed.')
                      }
                    }}>Unassign</button></li>
              })}</ul>}
              {!item.exportOnly && eligible.length > 0 && <form className="professional-project-assignment" onSubmit={event => assign(event, item)}>
                <label className="focus-field">Assign staff to {item.name}<select name="member" required defaultValue="">
                  <option value="" disabled>Select staff member</option>
                  {eligible.map(member => <option key={member.accountId} value={member.accountId}>{member.name}</option>)}
                </select></label>
                <button type="submit" disabled={busy}>Assign</button>
              </form>}
              {!item.exportOnly && eligible.length === 0 && staff.length === 0 && <p>Invite your team from the Team section before assigning a wedding.</p>}
            </div>}
          </li>
        })}
      </ul>}
    <p className="professional-help">Organization projects also open from My weddings. Staff assignment starts with co-organizer access, without finance access or permission to invite family members.</p>
  </section>
}
