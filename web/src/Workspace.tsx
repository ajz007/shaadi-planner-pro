import { dayAndTime } from './planFormat'
import { plannerShowcaseURL, sourceWorkbook } from './Shop'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ImportedPlanningRecords, useImportedPlanningRecords, WorkspaceImport } from './WorkspaceImport'
import { localDay, needsReply, shownDate, WorkspaceGuests } from './WorkspaceGuests'
import type { Guest } from './WorkspaceGuests'
import { waitingInvitation } from './invitationStart'
import { focusLink, PlanningSection } from './FocusPages'
import { scheduleEntries } from './ScheduleBoard'
import { SkyDay } from './SkyDay'
import type { EntryChange } from './SkyDay'
import { WorkspaceTransport } from './WorkspaceTransport'
import { RoomPlanner } from './RoomPlanner'
import { WorkspaceLogistics } from './WorkspaceLogistics'
import { VendorContacts } from './VendorContacts'
import { PrintBrand } from './AgencyBrand'
import type { AgencyBrand } from './AgencyBrand'
import { WorkspaceFinance } from './WorkspaceFinance'
import type { Finance } from './WorkspaceFinance'
import { financeTotals } from './financeLinks'
import { WorkspaceSettleUp } from './WorkspaceSettleUp'
import { InstallApp } from './InstallApp'
import { clearSavedWeddingData } from './signOut'
import { WorkspaceBudget } from './WorkspaceBudget'
import { VoiceField, VoiceNotice } from './VoiceField'
import { functionLocalTime, useFunctionDay, WorkspaceFunctionReadiness, WorkspacePlaces } from './WorkspacePlanning'
import type { Planning } from './WorkspacePlanning'
import { useWorkspaceData, workspaceRequest, WorkspaceRefused } from './WorkspaceData'
import { filterWeddingList } from './WeddingListFilters'
import type { WeddingListType, WeddingListSort } from './WeddingListFilters'
import { HeaderMenu, WeddingHeader, closeMenu } from './WeddingHeader'
import { PageTabs, WeddingNavigation } from './WeddingNavigation'
import { Icon } from './Icons'
import { WorkspaceRSVP } from './WorkspaceRSVP'
import { WorkspaceRunSheet } from './WorkspaceRunSheet'
import { WeddingDay } from './WeddingDay'
import { WeddingSettings } from './WeddingSettings'
import { WorkspaceTasks } from './WorkspaceTasks'
import { WeddingTeamAccess } from './WeddingTeamAccess'
import { detailPages, WorkspaceDetails } from './WorkspaceDetails'
import type { FinanceAccess } from './WeddingTeamAccess'
import { EmptyNotice, ErrorNotice, HintNotice, LoadingNotice, SavedNotice } from './Notices'

const InvitationStudio = lazy(() => import('./studio/InvitationStudio').then(module => ({ default: module.InvitationStudio })))
const CouplePageEditor = lazy(() => import('./CouplePageEditor').then(module => ({ default: module.CouplePageEditor })))
const FamilyPass = lazy(() => import('./FamilyPass').then(module => ({ default: module.FamilyPass })))
const WorkspaceWeddingPreview = lazy(() => import('./WeddingInvitationPreview').then(module => ({ default: module.WorkspaceWeddingPreview })))

type Session = { admin?: boolean; professionalPilot?: boolean; agencies?: { id: string; name: string; role: string; late?: number; new?: number }[]; accountId?: string; familyPassRequired?: boolean; invitationPack?: boolean; configured: boolean; name?: string; workspaceURL?: string; localTest?: boolean }
// plan is 'invitation' for an invitation-only wedding; paid is false until it has an invitation pass.
type Wedding = { plan?: 'family' | 'invitation'; paid?: boolean; canInviteFamily?: boolean; financeAccess?: FinanceAccess; exportOnly?: boolean; accessEndsAt?: string; id: string; name: string; date: string; timeZone: string; role: string; personId: string; organization?: { id: string } & AgencyBrand }
type Person = { id: string; name: string; joined?: boolean }
type WeddingFunction = { id: string; name: string; venue: string; startsAt: string; duration?: number | null; familyOnly?: boolean }
// shared: one of the milestones on the client's published page. Only the agency's team is told.
export type Task = { id: string; title: string; assignee: string | null; function: string | null; due: string | null; claimable: boolean; done: boolean; revision: number; shared?: boolean }
export type Plan = { wedding: Wedding; people: Person[]; functions: WeddingFunction[]; tasks: Task[] }
const root = '/api/workspace'
const pendingInviteKey = 'shaadi-pending-invite'
const inviteTokenPattern = /^[A-Za-z0-9_-]{43}$/
const inviteRoute = (token: string) => '#workspace/join?invite=' + encodeURIComponent(token)

const weddingPage = (id: string, section?: string, workbook = false, root = '#workspace/' + id) => root +
  (section ? '/' + (section === 'Import history' ? 'import-history' : focusLink(section).slice(7)) : '') + (workbook ? '?layout=workbook' : '')

const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'
const weddingRoleLabels: Record<string, string> = { owner: 'Owner', 'co-organizer': 'Co-organizer', family: 'Family member' }

function WorkspaceForm({ title, label, onSave, children, voice }: {
  title: string; label: string; onSave: (data: FormData) => Promise<void>; children: ReactNode; voice?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError('')
    try {
      await onSave(new FormData(form))
      form.reset()
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  return <form className="focus-card" onSubmit={event => void submit(event)}>
    <h2>{title}</h2>
    <fieldset className="workspace-fields" disabled={busy}>{children}{voice && <VoiceNotice />}<button>{busy ? 'Saving…' : label}</button></fieldset>
    <ErrorNotice>{error}</ErrorNotice>
  </form>
}

function TextField({ name, label, type = 'text', required = true, value, maxLength = 120 }: {
  name: string; label: string; type?: string; required?: boolean; value?: string; maxLength?: number
}) {
  if (type === 'text' && name !== 'code' && name !== 'zone') {
    return <VoiceField name={name} label={label} required={required} defaultValue={value} maxLength={maxLength} />
  }
  return <label className="focus-field">{label}<input name={name} type={type} required={required} defaultValue={value} maxLength={maxLength} /></label>
}

export type WeddingLayout = 'cards' | 'workbook'
// Who is signed in, and the way back to the weddings this one was opened from.
type Account = { name: string; back: { href: string; label: string; onClick?: () => void }; weddings?: ReactNode; admin?: boolean; signingOut: boolean; signOut: () => void; error: string }

function storeWeddingLayout(key: string, layout: WeddingLayout) {
  try { localStorage.setItem(key, layout) } catch { /* The current view still works. */ }
}

export function WeddingWorkspace({ plan, refresh, section, layout, guestSearch, awaitingReply, rsvpHousehold = '', account }: {
  plan: Plan; refresh: () => Promise<void>; section?: string; layout?: WeddingLayout
  guestSearch: string; awaitingReply: boolean; rsvpHousehold?: string; account?: Account
}) {
  const { preview, agencyPreview, links, request } = useWorkspaceData()
  const { wedding, people, functions, tasks } = plan
  // Invitation-only weddings have the invitation studio, its functions and
  // places, and nothing else, so they open straight in the studio.
  const invitationOnly = wedding.plan === 'invitation'
  if (invitationOnly && section === undefined) section = 'Digital Invitation'
  const [invite, setInvite] = useState('')
  const [invitee, setInvitee] = useState('')
  const [added, setAdded] = useState<{ id: string; name: string }>()
  const [feedback, setFeedback] = useState('')
  const [saved, setSaved] = useState('')
  const [hint, setHint] = useState('')
  const clearNotices = () => { setFeedback(''); setSaved(''); setHint('') }
  const [busy, setBusy] = useState(false)
  const path = '/weddings/' + wedding.id
  const organizer = wedding.role !== 'family'
  const preferenceKey = 'shaadi-wedding-layout:' + wedding.id + ':' + wedding.personId
  const [preferredLayout, setPreferredLayout] = useState<WeddingLayout>(() => {
    try { return localStorage.getItem(preferenceKey) === 'workbook' ? 'workbook' : 'cards' }
    catch { return 'cards' }
  })
  useEffect(() => {
    if (!organizer || !layout) return
    setPreferredLayout(layout)
    storeWeddingLayout(preferenceKey, layout)
  }, [layout, organizer, preferenceKey])
  const workbookView = organizer && (layout ?? preferredLayout) === 'workbook'
  const [route, query] = window.location.hash.split('?')
  const layoutQuery = new URLSearchParams(query)
  const nextLayout = workbookView ? 'cards' : 'workbook'
  layoutQuery.set('layout', nextLayout)
  const layoutTarget = route + '?' + layoutQuery.toString()
  const owner = wedding.role === 'owner'
  const coOrganizer = wedding.role === 'co-organizer'
  const canInviteFamily = owner || (coOrganizer && wedding.canInviteFamily === true)
  const inviteCandidates = people.filter(person => !person.joined && person.id !== wedding.personId)
  const canEditFinance = owner || (coOrganizer && wedding.financeAccess === 'edit')
  const canViewFinance = canEditFinance || (coOrganizer && wedding.financeAccess === 'view')
  const inviteURL = invite ? window.location.origin + '/' + inviteRoute(invite) : ''
  const imported = useImportedPlanningRecords(wedding.id, (owner || agencyPreview) && !invitationOnly, section)
  const [guests, setGuests] = useState<Guest[]>()
  const [planning, setPlanning] = useState<Planning>()
  // Rooms in the room planner: once there are some, the older room list folds away.
  const [plannerRooms, setPlannerRooms] = useState(0)
  const [planningError, setPlanningError] = useState('')
  const [planningAttempt, setPlanningAttempt] = useState(0)
  // This component stays mounted between sections; an invite link and messages belong to the section that made them.
  useEffect(() => { setInvite(''); setInvitee(''); setAdded(undefined); setFeedback(''); setSaved(''); setHint('') }, [section])
  const showPlanning = organizer && (section === 'Functions & Events' || section === 'Places' || section === 'Schedule Board'
    || section === 'Accommodation' || section === 'Transportation' || section === 'Wedding Timeline' || section === 'Wedding Day')
  useEffect(() => {
    if (!showPlanning) return
    const controller = new AbortController()
    // Each section starts from current records, never from ones another section loaded earlier.
    setPlanning(undefined)
    setPlanningError('')
    request<Planning>(path + '/planning', undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPlanning(data) })
      .catch(error => { if (!controller.signal.aborted) setPlanningError(errorText(error)) })
    return () => controller.abort()
  }, [path, request, showPlanning, section, planningAttempt])
  useEffect(() => {
    if (!organizer || section !== undefined) return
    const controller = new AbortController()
    request<Guest[]>(path + '/guests', undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setGuests(items) })
      .catch(() => { if (!controller.signal.aborted) setGuests(undefined) })
    return () => controller.abort()
  }, [organizer, path, request, section])
  const showSpending = canViewFinance && !invitationOnly && section === undefined
  const [finance, setFinance] = useState<Finance>()
  useEffect(() => {
    setFinance(undefined)
    if (!showSpending) return
    const controller = new AbortController()
    request<Finance>(path + '/finance', undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setFinance(data) })
      .catch(() => {})
    return () => controller.abort()
  }, [path, request, showSpending])
  const spent = financeTotals(finance ?? { vendors: [], contracts: [], budgets: [] })
  const href = (page?: string) => weddingPage(wedding.id, page, workbookView, agencyPreview ? links.wedding + wedding.id : preview ? '#demo' : undefined)
  const financeLinks = { budget: href('Budget vs Actual'), payments: href('Vendor Payments') }
  const awaitingCount = guests?.filter(needsReply).length ?? 0
  // Agency staff without finance access still need to know who the vendors are, and send them their call sheets.
  const canSee = (page: string) => invitationOnly ? organizer && !preview && ['Digital Invitation', 'Functions & Events', 'Places'].includes(page)
    : page === 'Guest RSVP' || page === 'Digital Invitation' || page === 'Couple Page' ? organizer && !preview
    : page === 'Invitations' ? canInviteFamily
    : page === 'Vendor Contacts' ? organizer && (!preview || agencyPreview) && (canViewFinance || !!wedding.organization)
    : ['Budget vs Actual', 'Vendor Comparison', 'Vendor Payments', 'Settle Up'].includes(page) ? canViewFinance
    : owner || (coOrganizer && page === 'Emergency Contacts') || page === 'Functions & Events' || page === 'Family Responsibilities' || page === 'Wedding Day' ||
    (organizer && ['Guest List', 'Wedding Timeline', 'Schedule Board', 'Settings', 'Transportation', 'Accommodation', 'RSVP Follow-up', 'Places'].includes(page))
  const personName = (id: string | null) => people.find(person => person.id === id)?.name ?? 'Unassigned'
  const functionDays = useFunctionDay(functions, wedding.timeZone)
  const functionName = (id: string | null) => functions.find(event => event.id === id)?.name
  const eventTime = dayAndTime(wedding.timeZone)
  const functionRows = (planning?.functions ?? functions).map(event => {
    const [date, time] = functionLocalTime(event.startsAt, wedding.timeZone).split('T')
    const details = planning?.functions.find(record => record.id === event.id)
    const place = planning?.places.find(place => place.id === details?.placeId)
    return [event.id, event.name, date, time, [place?.name, event.venue].filter(Boolean).join(' · '), '', '', '', '', '',
      String((details ?? event).duration ?? ''), details?.people ? JSON.stringify(details.people.map(person => person.personId)) : '']
  })
  async function savePlanning(kind: string, id: string, data: object) {
    await request(path + '/planning/' + kind + '/' + id, data)
    try {
      setPlanning(await request<Planning>(path + '/planning'))
      await refresh()
    } catch { setSaved('Saved. Reload the page to see the latest records.') }
  }
  const timeline = preview ? imported.data?.sections.find(item => item.name === 'Wedding Timeline')?.rows.map(row => row.values) ?? []
    : planning?.timeline?.map(row => row.fields) ?? []
  // The schedule's “now and next” keeps up with the clock while the page is open.
  const [now, setNow] = useState(() => functionLocalTime(new Date().toISOString(), wedding.timeZone))
  useEffect(() => {
    if (section !== 'Schedule Board' && section !== 'Wedding Day') return
    const tick = () => setNow(functionLocalTime(new Date().toISOString(), wedding.timeZone))
    tick()
    const timer = setInterval(tick, 30_000)
    return () => clearInterval(timer)
  }, [section, wedding.timeZone])
  const activityEdit = new URLSearchParams(query).get('activity') ?? ''
  function scheduleEditLink(id: string) {
    if (!id.startsWith('run-')) return href('Functions & Events')
    return href('Wedding Timeline') + (workbookView ? '&' : '?') + 'activity=' + id.slice(4)
  }
  // The board's activities by their own id: a new time changes their order.
  const boardEntries = () => scheduleEntries(functionRows, timeline).map(entry => {
    const activity = !preview && entry.source === 'Run sheet' && planning?.timeline?.[Number(entry.id.slice(4))]
    return activity ? { ...entry, id: 'run-' + activity.id } : entry
  })
  // Changes only what it is given, and returns what puts that back exactly as it was written.
  async function saveEntry(id: string, { time, duration, status }: EntryChange): Promise<EntryChange> {
    const event = planning?.functions.find(event => event.id === id)
    const activity = planning?.timeline?.find(row => 'run-' + row.id === id)
    try {
      if (event) {
        const start = functionLocalTime(event.startsAt, wedding.timeZone)
        await savePlanning('functions', id, {
          name: event.name, venue: event.venue, placeId: event.placeId, people: event.people, items: event.items, familyOnly: event.familyOnly, revision: event.revision,
          start: time === undefined ? start : start.slice(0, 11) + time, duration: duration === undefined ? event.duration : Number(duration) || null,
        })
        return { ...(time !== undefined && { time: start.slice(11) }), ...(duration !== undefined && { duration: event.duration }) }
      }
      if (activity) {
        const fields = [...activity.fields]
        if (time !== undefined) fields[1] = time
        if (duration !== undefined) fields[8] = String(duration ?? '')
        if (status !== undefined) fields[6] = status
        await savePlanning('timeline', activity.id, { fields, ownerId: activity.ownerId, functionId: activity.functionId, revision: activity.revision })
        return { ...(time !== undefined && { time: activity.fields[1] }), ...(duration !== undefined && { duration: activity.fields[8] }),
          ...(status !== undefined && { status: activity.fields[6] }) }
      }
      throw new Error('That event is no longer in the plan.')
    } catch (error) {
      // Someone else may have changed it first: show what is saved now, with the reason this wasn't.
      await request<Planning>(path + '/planning').then(setPlanning).catch(() => undefined)
      throw error
    }
  }
  // Agency staff see working terms; the couple's family keep the family ones. Addresses stay the same.
  const agency = !!wedding.organization
  const labelFor = (page: string) => agency && page === 'Family Responsibilities' ? 'Tasks & assignments' : page === 'Vendor Contacts' ? 'Vendor contacts & call sheets' : page === 'Emergency Contacts' ? 'Contacts' : page === 'Invitations' ? 'People & access' : page
  const inviteLabel = agency ? 'Invite people' : 'Invite family'
  const overview = section === undefined
  const today = localDay(wedding.timeZone)
  const showTasks = section === 'Family Responsibilities' || (overview && !organizer)
  const showFunctions = section === 'Functions & Events' || (overview && !organizer)
  const activeSection = imported.data?.sections.find(item => item.name === section)
  const displayMoney = (amount: number) => new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0,
  }).format(amount / 100)
  const sectionRows = (item: NonNullable<typeof activeSection>) => item.rows.map(row => {
    const values = [...row.values]
    if (item.name === 'Budget vs Actual') values[3] = String(Number(values[1]) - Number(values[2]))
    if (item.name === 'Vendor Payments') values[5] = String(Number(values[3]) - Number(values[4]))
    return values
  })

  async function mutate(action: string, body: object) {
    await request(path + '/' + action, body)
    await refresh().catch(() => setSaved('Saved. Select Refresh plan to see the latest records.'))
  }

  async function update(action: string, body: object) {
    setBusy(true)
    clearNotices()
    try {
      await mutate(action, body)
      return true
    } catch (error) {
      setFeedback(errorText(error))
      await refresh().catch(() => undefined)
      return false
    } finally {
      setBusy(false)
    }
  }

  const overviewLabel = organizer ? 'Overview' : 'My wedding tasks'
  const switchable = organizer && !invitationOnly && section !== 'Wedding Day' && section !== 'Vendor Contacts'
  return <PrintBrand value={wedding.organization}><div className="wedding-workspace">
    <WeddingNavigation section={section} href={href} canSee={canSee} overviewLabel={overviewLabel} labelFor={labelFor} />
    <main className="focus wedding-content" key={section ?? ''}>
    <WeddingHeader subtitle={<>{wedding.name} · <span>{shownDate(wedding.date)}</span></>} title={<>
        {preview && <span className="demo-badge">Demo</span>}
        <h1>{section ? labelFor(section) : overviewLabel}</h1></>}
      back={agencyPreview ? { href: links.agency, label: 'the agency' } : preview ? { href: plannerShowcaseURL(sourceWorkbook()?.slug), label: 'Online Planner' } : account?.back}
      actions={preview && !agencyPreview && <a className="package-button" href="/#workspace/setup">Get the Family Pass</a>}
      menu={(switchable || account) && <>
        {switchable && <a className="focus-secondary" href={layoutTarget} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          setPreferredLayout(nextLayout)
          storeWeddingLayout(preferenceKey, nextLayout)
          window.location.hash = layoutTarget
        }}><Icon name={workbookView ? 'list' : 'table'} />{workbookView ? 'Card view' : 'Workbook view'}</a>}
        {owner && !preview && !invitationOnly && <>
          <a className="focus-secondary" href={href('Invitations')}><Icon name="invite" />{inviteLabel}</a>
          <a className="focus-secondary" href={root + path + '/snapshot.xlsx'} download><Icon name="download" />Download Excel snapshot</a>
        </>}
        {account && <div className="header-menu-account">
          {account.weddings}
          {account.admin && <a className="focus-secondary" href="/admin"><Icon name="table" />Admin</a>}
          <p>Signed in as {account.name}</p>
          <button type="button" className="focus-secondary" disabled={account.signingOut} onClick={account.signOut}>
            <Icon name="signOut" />{account.signingOut ? 'Signing out…' : 'Sign out'}</button>
        </div>}
      </>}>
    <PageTabs section={section} href={href} canSee={canSee} />
    <ErrorNotice>{account?.error}</ErrorNotice>
    {agencyPreview && <p className="wedding-preview-note"><strong>Fictional client wedding.</strong> Tasks can be marked done or given to someone else. Other records are read-only here.</p>}
    {preview && !agencyPreview && <p className="wedding-preview-note"><strong>Fictional wedding data.</strong> To save changes, invite family or export a plan, start planning your own wedding.
      {' '}<a href="#dashboard">Explore the Excel workbook example</a>.
      {' '}Planning weddings for clients? <a href="/for-wedding-planners/demo">See the agency demo</a>.</p>}
    {invitationOnly && <p className="wedding-preview-note"><strong>{wedding.paid ? 'Invitation Pack.' : 'Free to design.'}</strong>{' '}
      {wedding.paid ? 'Your invitation, its link and WhatsApp videos are ready to share.'
        : 'Try every design and make preview videos. Publishing and clean videos come with the Invitation Pack.'}
      {!wedding.paid && <>{' '}Guest lists, household RSVPs and your family’s plan come with the <a href="/shop/wedding-pass">Family Pass</a>.</>}</p>}
    <ErrorNotice>{feedback}</ErrorNotice>
    <SavedNotice>{saved}</SavedNotice>
    <HintNotice>{hint}</HintNotice>
    {section && !canSee(section) ? <p role="status">This page is unavailable for your role. <a href={href()}>Return to overview</a>.</p>
      : section === 'Guest List' ? <WorkspaceGuests key={JSON.stringify([wedding.id, wedding.personId, guestSearch, awaitingReply])} wedding={wedding}
        initialSearch={guestSearch} awaitingReply={awaitingReply} workbookView={workbookView} />
      : section === 'Digital Invitation' ? <Suspense fallback={<LoadingNotice>Opening the invitation studio…</LoadingNotice>}>
        {/* A paid Invitation Pack wedding's organizers are offered the Family Pass upgrade in the publish step. */}
        <InvitationStudio key={wedding.id} wedding={wedding} rsvpHref={invitationOnly ? undefined : href('Guest RSVP')}
          upgradable={invitationOnly && wedding.paid && organizer && !preview} onDateChanged={refresh} /></Suspense>
      : section === 'Couple Page' ? <Suspense fallback={<LoadingNotice>Opening the couple’s page…</LoadingNotice>}>
        <CouplePageEditor key={wedding.id} wedding={wedding} functions={functions} rsvpHref={href('Guest RSVP')} /></Suspense>
      : section === 'Guest RSVP' ? <WorkspaceRSVP key={rsvpHousehold} wedding={wedding} functions={functions} people={people}
        invitationHref={href('Digital Invitation')} guestsHref={href('Guest List')} functionsHref={href('Functions & Events')} followUpHref={href('RSVP Follow-up')} initialHousehold={rsvpHousehold} />
      : section === 'Transportation' ? <WorkspaceTransport wedding={wedding} people={people} workbookView={workbookView}
        places={planning?.places ?? []} placesHref={href('Places')} />
      : section === 'Accommodation' || section === 'RSVP Follow-up' ? <>
        {/* Plan who shares first; the hotel room list below keeps bookings and imported rooms. */}
        {section === 'Accommodation' && <RoomPlanner weddingId={wedding.id} weddingDate={wedding.date} places={planning?.places ?? []} onRooms={setPlannerRooms} canEditBudget={canEditFinance && !wedding.exportOnly} />}
        {section === 'Accommodation' && plannerRooms > 0
          // Once the planner holds rooms, the older list folds away, still there for rooms not brought in.
          ? <details className="older-room-list"><summary>Older room list</summary>
            <WorkspaceLogistics key={section} section={section}
            wedding={wedding} people={people} workbookView={workbookView} request={request} guestHref={href('Guest List')} rsvpHref={href('Guest RSVP')}
            places={planning?.places ?? []} placesHref={href('Places')} /></details>
          : <WorkspaceLogistics key={section} section={section}
            wedding={wedding} people={people} workbookView={workbookView} request={request} guestHref={href('Guest List')} rsvpHref={href('Guest RSVP')}
            places={planning?.places ?? []} placesHref={href('Places')} />}</>
      : section && section in detailPages ? <WorkspaceDetails key={section} section={section} title={labelFor(section)} plan={plan} workbookView={workbookView} hrefFor={href} />
      : section === 'Budget vs Actual' ? <WorkspaceBudget key={String(canEditFinance)} canEdit={canEditFinance} wedding={wedding} workbookView={workbookView} links={financeLinks} />
      : section === 'Vendor Contacts' ? <VendorContacts wedding={wedding} functions={functions} vendorsHref={canEditFinance ? href('Vendor Comparison') : ''} />
      : section === 'Settle Up' ? <WorkspaceSettleUp key={String(canEditFinance)} canEdit={canEditFinance} wedding={wedding} paymentsHref={href('Vendor Payments')} />
      : section === 'Vendor Comparison' || section === 'Vendor Payments' ? <WorkspaceFinance key={section + canEditFinance} canEdit={canEditFinance} section={section}
        wedding={wedding} workbookView={workbookView} request={request} vendorsHref={href('Vendor Comparison')}
        settleHref={href('Settle Up')} links={financeLinks} people={people} />
      : organizer && (section === 'Functions & Events' || section === 'Places') ? (
        planningError ? <ErrorNotice onRetry={() => setPlanningAttempt(count => count + 1)}>{planningError}</ErrorNotice> : !planning ? <LoadingNotice>Loading the wedding plan…</LoadingNotice>
          : section === 'Places' ? <WorkspacePlaces data={planning} save={savePlanning} />
            : <WorkspaceFunctionReadiness data={planning} people={people} wedding={wedding} save={savePlanning}
              workbookView={workbookView} placesHref={href('Places')} />
      )
      : section === 'Wedding Timeline' && !preview ? (
        planningError ? <ErrorNotice onRetry={() => setPlanningAttempt(count => count + 1)}>{planningError}</ErrorNotice> : !planning ? <LoadingNotice>Loading the run sheet…</LoadingNotice>
          : <WorkspaceRunSheet key={wedding.id + ':' + activityEdit} data={planning} wedding={wedding} people={people}
            editId={activityEdit} save={savePlanning} workbookView={workbookView} functionsHref={href('Functions & Events')} />
      )
      : section === 'Schedule Board' ? <>
        {planningError ? <ErrorNotice onRetry={() => setPlanningAttempt(count => count + 1)}>{planningError}</ErrorNotice> : !planning ? <LoadingNotice>Loading the wedding plan…</LoadingNotice>
          : <SkyDay key={wedding.id} planned={boardEntries()} wedding={wedding} now={now} save={preview ? undefined : saveEntry}
            editHref={preview ? undefined : scheduleEditLink} pickupsHref={href('Transportation')}
            personLabel={id => people.find(person => person.id === id)?.name ?? id} />}
        <p><a href={href('Functions & Events')}>{preview ? 'View functions and required people' : 'Edit functions and required people'}</a>
          {' · '}<a href={href('Places')}>{preview ? 'View places' : 'Manage places'}</a>
          {' · '}<a href={href('Wedding Timeline')}>{preview ? 'View wedding timeline' : 'Open wedding-day run sheet'}</a></p>
      </>
      : section === 'Wedding Day' ? (
        organizer && planningError ? <ErrorNotice onRetry={() => setPlanningAttempt(count => count + 1)}>{planningError}</ErrorNotice>
          : organizer && !planning ? <LoadingNotice>Loading the wedding day…</LoadingNotice>
          : <WeddingDay plan={plan} entries={scheduleEntries(functionRows, timeline)} now={now} preview={preview} vendorsHref={canViewFinance ? href('Vendor Comparison') : canSee('Vendor Contacts') ? href('Vendor Contacts') : ''}
            href={href} reload={async signal => {
              // Access first: someone removed from the wedding stops seeing it here too.
              await refresh()
              if (signal.aborted) return
              if (organizer) {
                const data = await request<Planning>(path + '/planning', undefined, signal)
                if (!signal.aborted) setPlanning(data)
              }
            }} />
      )
      : section === 'Import history' ? <ImportedPlanningRecords {...imported} />
      : section && !showTasks && !showFunctions && section !== 'Settings' && section !== 'Invitations' ? <>
        {imported.error ? <ErrorNotice onRetry={imported.retry}>{imported.error}</ErrorNotice>
          : !imported.data ? <LoadingNotice>Loading planning records…</LoadingNotice>
          : activeSection ? <>
            <p className="focus-note">Read-only. These records came from your workbook.</p>
            <PlanningSection key={section} section={section} table={{ columns: activeSection.columns, rows: sectionRows(activeSection) }}
              weddingName={wedding.name} hrefFor={href} workbookView={workbookView} />
          </> : <EmptyNotice>No {section.toLowerCase()} records have been imported for this wedding.</EmptyNotice>}
      </> : <>
    {overview && !invitationOnly && (wedding.date === today || functions.some(event => functionLocalTime(event.startsAt, wedding.timeZone).startsWith(today))) &&
      <a className="focus-card wedding-day-link" href={href('Wedding Day')}><strong>It’s a wedding day</strong>
        <span>{organizer ? 'See what’s on now, pickups, rooms and who to call' : 'See what’s on now and what’s next'} →</span></a>}
    {organizer && overview && <>
      <div className="focus-summary wedding-overview-metrics">
        <a className="focus-card" href={href('Guest List')}><strong>Guests</strong><span>{guests ? guests.length + ' guests · ' + guests.filter(guest => guest.rsvp === 'Confirmed').length + ' confirmed' : 'Open Guest List'}</span></a>
        <a className="focus-card" href={href('Functions & Events')}><strong>Functions</strong><span>{functions.length} scheduled</span></a>
        <a className="focus-card" href={href('Family Responsibilities')}><strong>{agency ? 'Team tasks' : 'Family tasks'}</strong><span>{tasks.filter(task => !task.done).length} open</span></a>
        {canViewFinance && <a className="focus-card" href={href('Budget vs Actual')}><strong>Budget</strong><span>{finance?.budgets.length
          ? displayMoney(spent.paid) + ' paid · ' + displayMoney(spent.outstanding) + ' outstanding' : 'Open budget'}</span></a>}
      </div>
      <div className="focus-record-grid">
        <section className="focus-card"><div className="focus-heading"><h2>Needs attention</h2><a href={href('Family Responsibilities')}>See tasks →</a></div>
          {awaitingCount > 0 &&
            <p><a href={href('Guest List') + (workbookView ? '&' : '?') + 'rsvp=awaiting'}>
              {awaitingCount} {awaitingCount === 1 ? 'guest' : 'guests'} awaiting a reply →</a></p>}
          {tasks.filter(task => !task.done).slice(0, 4).map(task => <div className="focus-item" key={task.id}><span><strong>{task.title}</strong>
            <small>{personName(task.assignee)}{task.due && ' · Due ' + shownDate(task.due)}</small></span></div>)}
          {!tasks.some(task => !task.done) && <EmptyNotice>No open tasks.</EmptyNotice>}
        </section>
        <section className="focus-card"><div className="focus-heading"><h2>Wedding schedule</h2><a href={href('Schedule Board')}>Open Schedule Board →</a></div>
          {functions.length === 0 && <EmptyNotice>No functions scheduled yet.</EmptyNotice>}
          {functions.slice(0, 4).map(event => <div className="focus-item" key={event.id}><span><strong>{event.name}</strong>
            <small>{eventTime.format(new Date(event.startsAt))}{event.venue && ' · ' + event.venue}</small></span></div>)}
        </section>
      </div>
    </>}
    {(!overview || !organizer) && <div className="focus-record-grid">
      {organizer && !preview && section === 'Family Responsibilities' && <details className="task-add">
        <summary className="focus-secondary"><Icon name="add" />Add a task</summary>
        <WorkspaceForm title="Add a task" label="Add task" voice onSave={data => mutate('tasks', {
          title: field(data, 'title'), assignee: field(data, 'assignee') || null, function: field(data, 'function') || null,
          due: field(data, 'due') || null, claimable: data.has('claimable'),
        })}>
          <TextField name="title" label="Task name" maxLength={240} />
          <label className="focus-field">Assign to<select name="assignee"><option value="">Unassigned</option>
            {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <label className="focus-field">Related function<select name="function"><option value="">None</option>
            {functions.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>
          <TextField name="due" label="Due date" type="date" required={false} />
          <label><input name="claimable" type="checkbox" /> Let {agency ? 'anyone in this wedding' : 'a family member'} claim this unassigned task</label>
        </WorkspaceForm>
      </details>}
      {showTasks && <WorkspaceTasks plan={plan} busy={busy} preview={preview && !agencyPreview} workbookView={workbookView} update={update}
        inviteHref={canInviteFamily ? href('Invitations') : undefined} />}
      {showFunctions && <section className="focus-card">
        <div className="focus-heading"><h2>Functions &amp; Events</h2>{organizer && <a href={href('Schedule Board')}>Open Schedule Board →</a>}</div>
        {functions.length === 0 && <EmptyNotice>No functions added yet.</EmptyNotice>}
        {functionDays.filter && <div className="focus-filters function-days">{functionDays.filter}{functionDays.count}</div>}
        {workbookView ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Functions table">
          <table className="imported-records"><thead><tr><th>Function</th><th>Starts</th><th>Venue</th></tr></thead>
            <tbody>{functionDays.shown.map(event => <tr key={event.id}><td>{event.name}</td><td>{eventTime.format(new Date(event.startsAt))}</td><td>{event.venue}</td></tr>)}</tbody>
          </table></div> : functionDays.shown.map(event => <div className="focus-item" key={event.id}><span><strong>{event.name}</strong>
          <small>{eventTime.format(new Date(event.startsAt))}{event.venue && ' · ' + event.venue}</small></span></div>)}
      </section>}
      {section === 'Settings' && <WeddingSettings wedding={wedding} imported={activeSection?.rows.map(row => row.values)} onChanged={refresh} />}
      {preview && section === 'Invitations' && <section className="focus-card">
        <h2>Invite your planning team</h2><p>Wedding owners can invite family members and co-organizers to plan together.</p>
        <a href="/#workspace">Open your wedding to invite family</a>
      </section>}
      {canInviteFamily && !preview && section === 'Invitations' && <>
        <WorkspaceForm title="Invite someone" label="Create invite link" onSave={async data => {
          let person = invitee
          if (person === 'new') {
            const name = field(data, 'name')
            person = (await request<{ id: string }>(path + '/people', { name })).id
            // They are on the plan now, so trying again after a failure must not add them twice.
            setAdded({ id: person, name })
            setInvitee(person)
            await refresh().catch(() => undefined)
          }
          const result = await request<{ token: string }>(path + '/invite', { person, role: owner ? field(data, 'role') : 'family' })
          setInvite(result.token)
          setInvitee('')
          setAdded(undefined)
          clearNotices()
        }}>
          <label className="focus-field">Who are you inviting?<select required value={invitee} onChange={event => setInvitee(event.target.value)}>
            <option value="">Choose a person</option><option value="new">Someone new</option>
            {/* Added, but the plan could not be read again: still theirs to invite, and not to add twice. */}
            {added && !inviteCandidates.some(person => person.id === added.id) && <option value={added.id}>{added.name}</option>}
            {inviteCandidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select><small>Someone already on the plan keeps their assigned tasks.</small></label>
          {invitee === 'new' && <TextField name="name" label="Their name" />}
          {owner && <label className="focus-field">Role<select name="role"><option value="family">Family member</option><option value="co-organizer">Co-organizer</option></select></label>}
        </WorkspaceForm>
        {invite && <section className="focus-card">
          <h2>Share the invite link</h2><p>Send it privately to the intended person. The link can be used once and expires in 24 hours.</p>
          <label className="focus-field">Invite link<input readOnly value={inviteURL} onFocus={event => event.target.select()} /></label>
          <label className="focus-field">Invite code<input readOnly value={invite} onFocus={event => event.target.select()} /></label>
          <button className="focus-secondary" onClick={async () => {
            try {
              await navigator.clipboard.writeText(inviteURL)
              clearNotices()
              setSaved('Invite link copied.')
            } catch {
              clearNotices()
              setHint('Select the invite link field to copy it manually.')
            }
          }}>Copy invite link</button>
          <button className="focus-secondary" disabled={busy} onClick={() => void request(path + '/revoke', { token: invite })
            .then(() => { setInvite(''); clearNotices() }).catch(error => { clearNotices(); setFeedback(errorText(error)) })}>Revoke invite</button>
        </section>}
        {owner && <WeddingTeamAccess weddingId={wedding.id} />}
      </>}
      {/* Anyone who can't invite people adds names from Settings. */}
      {organizer && !preview && section === (canInviteFamily ? 'Invitations' : 'Settings') && <details className="task-add">
        <summary className="focus-secondary"><Icon name="add" />Add a name without inviting</summary>
        <WorkspaceForm title="Add a planning person" label="Add person" voice onSave={data => mutate('people', { name: field(data, 'name') })}>
          <p>You can give them tasks now and invite them when you’re ready.</p>
          <TextField name="name" label="Planning name" />
        </WorkspaceForm>
      </details>}
    </div>}
    </>}
    </WeddingHeader>
    </main>
  </div></PrintBrand>
}

function inviteToken(input: string): string {
  if (inviteTokenPattern.test(input)) return input
  try {
    const url = new URL(input, window.location.origin + '/')
    const [route, query] = url.hash.split('?')
    if (url.origin === window.location.origin && url.pathname === '/' &&
        (route === '#workspace/join' || route === '#workspace/setup')) {
      const token = new URLSearchParams(query).get('invite') ?? ''
      if (inviteTokenPattern.test(token)) return token
    }
  } catch { /* The form reports invalid links below. */ }
  throw new Error('Enter the full wedding invite link or invite code sent by the organizer.')
}

function JoinWeddingForm() {
  return <WorkspaceForm title="Use your invitation" label="Continue" onSave={async data => {
    window.location.hash = inviteRoute(inviteToken(field(data, 'code')))
  }}>
    <p>Paste the link or code from the wedding organizer. Joining is free.</p>
    <label className="focus-field">Invite link or code
      <input name="code" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
    </label>
  </WorkspaceForm>
}

export function Workspace({ loginFailed, weddingID, section, layout, guestSearch, awaitingReply, rsvpHousehold, setup, join, inviteCode }: {
  loginFailed: boolean; weddingID?: string; section?: string; layout?: WeddingLayout; guestSearch: string; awaitingReply: boolean; rsvpHousehold: string; setup: boolean; join: boolean; inviteCode: string
}) {
  const [session, setSession] = useState<Session>()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [weddings, setWeddings] = useState<Wedding[]>()
  const [weddingSearch, setWeddingSearch] = useState('')
  const [weddingType, setWeddingType] = useState<WeddingListType>('all')
  const [weddingSort, setWeddingSort] = useState<WeddingListSort>('default')
  const [plan, setPlan] = useState<Plan>()
  const [error, setError] = useState('')
  const [planError, setPlanError] = useState('')
  const [busy, setBusy] = useState(false)
  const [savedInvite, setSavedInvite] = useState(() => {
    try { return sessionStorage.getItem(pendingInviteKey) ?? '' } catch { return '' }
  })
  const pendingInvite = weddingID || setup ? '' : inviteCode || savedInvite
  const joining = join || Boolean(pendingInvite)
  const [joinError, setJoinError] = useState('')
  const [joinRetry, setJoinRetry] = useState(0)

  const clearInvite = useCallback(() => {
    setSavedInvite('')
    try { sessionStorage.removeItem(pendingInviteKey) } catch { /* Storage may be disabled. */ }
  }, [])

  function rememberInvite() {
    if (pendingInvite) try { sessionStorage.setItem(pendingInviteKey, pendingInvite) } catch { /* Reopen the invite if storage is disabled. */ }
  }

  const loadSession = useCallback(async () => {
    setError('')
    try {
      const session = await workspaceRequest<Session>('/session')
      setSession(session)
      if (session.name) setWeddings(await workspaceRequest<Wedding[]>('/weddings'))
    } catch (error) { setError(errorText(error)) }
  }, [])
  useEffect(() => { void loadSession() }, [loadSession])

  // Another tab signed out or into another account: show nothing until we know who this is.
  const restartSession = useCallback(() => {
    setSession(undefined)
    setWeddings(undefined)
    void loadSession()
  }, [loadSession])

  // Only the latest plan request counts, so a slow older answer can't undo a newer one.
  const planTurn = useRef(0)
  // Each account has its own person in a wedding, so a different one means the account changed.
  const planPerson = useRef('')
  const showPlan = useCallback((data: Plan) => {
    if (planPerson.current && planPerson.current !== data.wedding.personId) { restartSession(); return }
    planPerson.current = data.wedding.personId
    setPlan(data)
  }, [restartSession])
  // Signed out, removed or ended: stop showing the wedding.
  const closeIfRefused = useCallback((failure: unknown) => {
    if (!(failure instanceof WorkspaceRefused)) return
    setPlan(undefined)
    if (failure.status === 401) restartSession()
    else void loadSession()
  }, [loadSession, restartSession])
  const loadPlan = useCallback(async (id: string) => {
    const turn = ++planTurn.current
    try {
      const data = await workspaceRequest<Plan>('/weddings/' + id)
      if (turn !== planTurn.current) return
      showPlan(data)
      setPlanError('')
    } catch (failure) {
      if (turn !== planTurn.current) return
      setPlanError(errorText(failure))
      closeIfRefused(failure)
    }
  }, [closeIfRefused, showPlan])

  const signedIn = Boolean(session?.name)
  useEffect(() => {
    setPlan(undefined)
    setPlanError('')
    planPerson.current = ''
    if (!signedIn || !weddingID) return
    void loadPlan(weddingID)
    // A wedding owner may have changed this member's access in another session.
    const onFocus = () => { void loadPlan(weddingID) }
    window.addEventListener('focus', onFocus)
    return () => { planTurn.current++; window.removeEventListener('focus', onFocus) }
  }, [signedIn, weddingID, loadPlan])

  // Moving to another section shows it at once and checks access and the plan behind it.
  const shownSection = useRef(section)
  useEffect(() => {
    if (shownSection.current === section) return
    shownSection.current = section
    if (error) void loadSession()
    if (signedIn && weddingID) void loadPlan(weddingID)
  }, [section, signedIn, weddingID, error, loadPlan, loadSession])

  async function refreshPlan(id: string) {
    const turn = ++planTurn.current
    try {
      const refreshed = await workspaceRequest<Plan>('/weddings/' + id)
      if (turn === planTurn.current) showPlan(refreshed)
    } catch (failure) {
      if (turn === planTurn.current && failure instanceof WorkspaceRefused) {
        setPlanError(errorText(failure))
        closeIfRefused(failure)
      }
      throw failure
    }
  }

  const refreshList = useCallback(async (id: string, section?: string) => {
    window.location.replace(weddingPage(id, section))
    try {
      setWeddings(await workspaceRequest<Wedding[]>('/weddings'))
    } catch {
      setError('The wedding was saved. Refresh to update My weddings.')
    }
  }, [])

  useEffect(() => {
    setJoinError('')
    if (!signedIn || !pendingInvite) return
    if (!inviteTokenPattern.test(pendingInvite)) {
      setJoinError('This invite link is incomplete. Paste the full link or ask the organizer for a new one.')
      return
    }
    const currentRoute = window.location.hash
    let active = true
    workspaceRequest<{ id: string }>('/join', { token: pendingInvite }).then(result => {
      if (!active || window.location.hash !== currentRoute) return
      clearInvite()
      void refreshList(result.id)
    }).catch(failure => {
      if (active && window.location.hash === currentRoute) setJoinError(errorText(failure))
    })
    return () => { active = false }
  }, [signedIn, pendingInvite, joinRetry, clearInvite, refreshList])

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await workspaceRequest('/logout', {})
      clearInvite()
      clearSavedWeddingData()
      // Moving between hashes keeps the account navigation cache alive.
      window.history.replaceState(null, '', '/')
      window.location.reload()
    } catch (failure) {
      setError(errorText(failure))
      setBusy(false)
    }
  }

  const accountBar = session?.name && <div className="focus-heading workspace-topline">
    {(weddingID || setup || joining) && <a href="#workspace" onClick={clearInvite}>← My weddings</a>}
    <span><span className="wedding-account-name">Signed in as {session.name} · </span>
      {session.admin && <a className="focus-secondary" href="/admin">Admin</a>}
      <button type="button" className="focus-secondary" disabled={busy}
      onClick={() => void signOut()}>{busy ? 'Signing out…' : 'Sign out'}</button></span>
  </div>
  if (session?.name && weddingID && plan?.wedding.id === weddingID) {
    const organization = plan.wedding.organization
    return <WeddingWorkspace key={weddingID} plan={plan} section={section} layout={layout}
      guestSearch={guestSearch} awaitingReply={awaitingReply} rsvpHousehold={rsvpHousehold} refresh={() => refreshPlan(weddingID)}
      account={{
        name: session.name, admin: session.admin, signingOut: busy, signOut: () => void signOut(), error,
        back: organization ? { href: '#professional?organization=' + encodeURIComponent(organization.id), label: organization.name }
          : { href: '#workspace', label: 'My weddings', onClick: clearInvite },
        weddings: organization && <a className="focus-secondary" href="#workspace" onClick={clearInvite}><Icon name="list" />My weddings</a>,
      }} />
  }

  if (joining && !pendingInvite) return <main className="focus wedding-entry">
    <header className="wedding-entry-header">
      <div><a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a><h1>Join a wedding</h1></div>
      {accountBar || <a href="#workspace">Back to My weddings</a>}
    </header>
    <div className="focus-record-grid"><JoinWeddingForm /></div>
  </main>

  // Until the session is known, show neither the sign-in page nor someone's weddings.
  if (!session || (session.name && weddingID && !planError)) return <main className="focus wedding-entry route-loading">
    {!session && error ? <ErrorNotice onRetry={() => void loadSession()}>{error}</ErrorNotice> : <LoadingNotice>Opening your wedding planner…</LoadingNotice>}
  </main>

  // Someone who chose a design on the invitations page signs in to keep that invitation, not to open a planner.
  // A sign-in that didn't finish comes back without the setup address, so the choice is offered again.
  const invitation = !session.name && !pendingInvite && (setup || loginFailed) ? waitingInvitation() : undefined
  if (!session.name) return <main className="focus wedding-entry wedding-sign-in">
    <section className="focus-card" aria-labelledby="wedding-sign-in-title">
      <a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a>
      <h1 id="wedding-sign-in-title">{pendingInvite ? 'Join a wedding' : invitation ? 'Save your invitation and keep going' : 'Sign in to your wedding planner'}</h1>
      {invitation && (invitation.design || invitation.couple) && <p className="wedding-sign-in-choice">
        {invitation.design && <strong>{invitation.design}</strong>}{invitation.design && invitation.couple && ' for '}{invitation.couple && <strong>{invitation.couple}</strong>}</p>}
      <ErrorNotice>{error}</ErrorNotice>
      {loginFailed && !error && <ErrorNotice>Sign-in could not finish. Try again.</ErrorNotice>}
      {!session.configured && <p>Wedding sign-in is currently unavailable.</p>}
      {session.workspaceURL && <a className="package-button" href={session.workspaceURL}>Open your wedding planner</a>}
      {session.configured && !session.workspaceURL && (session.localTest ? <>
        <p>Local test accounts share this computer’s test database. Use sample data.</p>
        <div className="focus-actions">{[['owner', 'Test owner'], ['family', 'Test family member'], ['cousin', 'Test cousin']].map(([account, label]) =>
          <button className={account === 'owner' ? undefined : 'focus-secondary'} key={account} disabled={busy} onClick={() => {
            setBusy(true)
            fetch('/auth/local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account }) })
              .then(result => { if (!result.ok) throw new Error('Could not open the test account.'); window.location.reload() })
              .catch(error => { setError(errorText(error)); setBusy(false) })
          }}>{label}</button>)}</div>
      </> : <><p>{pendingInvite ? 'Choose the Google account you want to join with. We’ll open the wedding after you sign in.'
        : invitation ? 'Sign in with Google so your invitation is saved and you can open it on any phone. '
            + (invitation.edited ? 'Everything you’ve written comes with you.' : 'Then add your details and watch them in a free preview video.')
            + (session.invitationPack ? ' Designing is free: you pay only when you’re ready to send it.' : '')
        : 'After signing in, you can create a wedding, import your workbook, or open a wedding you’ve joined.'}</p>
        <a className="package-button" href={'/auth/google/start' + (pendingInvite ? '' : setup || invitation ? '?setup=1' : '?home=1')} onClick={rememberInvite}>{pendingInvite ? 'Sign in and join wedding' : 'Continue with Google'}</a></>)}
      <p className="wedding-sample-link">{invitation ? <a href={invitation.edited ? '/invitations/design' : '/invitations#invitations-designs'}>{invitation.edited ? 'Keep editing first' : 'Back to the designs'}</a>
        : <><a href="#demo">Explore the wedding demo</a> <span>· No sign-in needed</span></>}</p>
    </section>
  </main>

  const weddingList = !weddingID && !pendingInvite && !setup
  // Filter only the existing, server-authorized wedding list. No new access
  // or billing rules, and the original order remains the default.
  const showWeddingFilters = (weddings?.length ?? 0) > 5
  const filtering = !!weddingSearch.trim() || weddingType !== 'all'
  const visibleWeddings = filterWeddingList(weddings ?? [], showWeddingFilters
    ? { search: weddingSearch, type: weddingType, sort: weddingSort }
    : { search: '', type: 'all', sort: 'default' })
  return <main className="focus wedding-entry">
    <header className={'wedding-entry-header' + (weddingList ? ' wedding-list-header' : '')}>
      <div><a className="wedding-entry-brand" href="/">Shaadi Planner Pro</a>
        <h1>{pendingInvite ? 'Join a wedding' : setup ? 'Set up a wedding' : 'My weddings'}</h1></div>
      {weddingList ? <HeaderMenu word={session.name.split(' ')[0]} label={session.name + ', account'}>
        <div className="header-menu-account"><p>Signed in as {session.name}</p></div>
        {session.admin && <a className="focus-secondary" href="/admin"><Icon name="table" />Admin</a>}
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => void signOut()}><Icon name="signOut" />{busy ? 'Signing out…' : 'Sign out'}</button>
      </HeaderMenu> : accountBar}
    </header>
    {/* Above the list and kept in view, so a long list never hides them. */}
    {weddingList && <div className="wedding-list-actions">
      <a className="package-button" href="#workspace/setup"><Icon name="add" />Create a wedding</a>
      <a className="focus-secondary" href="#workspace/join" aria-label="Join a wedding"><Icon name="invite" /><span>Join<span className="wide-word"> a wedding</span></span></a>
      <HeaderMenu word="More">
        {session.professionalPilot && <a className="focus-secondary" href="#client-portal">Client portal</a>}
        {session.accountId && <button type="button" className="focus-secondary" aria-expanded={previewOpen} aria-controls="wedding-list-preview"
          onClick={event => { closeMenu(event.currentTarget)?.focus(); setPreviewOpen(open => !open); window.scrollTo(0, 0) }}>
          {previewOpen ? 'Hide invitation preview' : 'Preview an invitation'}</button>}
        <a className="focus-secondary" href="#demo">See the sample wedding</a>
        {session.professionalPilot && !session.agencies?.length && <a className="focus-secondary" href="#professional">For wedding planners</a>}
      </HeaderMenu>
    </div>}
    <ErrorNotice onRetry={weddings ? undefined : () => void loadSession()}>{error}</ErrorNotice>
      {!weddingID && pendingInvite ? <section className="focus-card">
        {joinError ? <>
          <h2>Could not join this wedding</h2>
          <ErrorNotice>{joinError}</ErrorNotice>
          <div className="focus-actions">
            <button type="button" onClick={() => setJoinRetry(attempt => attempt + 1)}>Try again</button>
            {!session.localTest && <a href="/auth/google/start" onClick={rememberInvite}>Use a different Google account</a>}
            <a href="#workspace/join" onClick={clearInvite}>Use another invite</a>
          </div>
        </> : <LoadingNotice>Joining the wedding…</LoadingNotice>}
      </section> : weddingID ? (
        <ErrorNotice onRetry={() => void loadPlan(weddingID)}>{planError}</ErrorNotice>
      ) : weddingList ? <>
        {session.accountId && <section id="wedding-list-preview" hidden={!previewOpen}
          className="focus-card wedding-list-preview" aria-labelledby="wedding-list-preview-title">
          <h2 id="wedding-list-preview-title">Preview your wedding invitation</h2>
          {previewOpen && <Suspense fallback={<LoadingNotice>Opening invitation preview.</LoadingNotice>}>
            <WorkspaceWeddingPreview key={session.accountId} accountId={session.accountId} />
          </Suspense>}
        </section>}
        {!!session.agencies?.length && <h2 className="wedding-list-title">{session.agencies.length > 1 ? 'Agencies' : 'Agency'}</h2>}
        {!!session.agencies?.length && <ul className="wedding-list" aria-label="Your agencies">
          {session.agencies.map(agency => <li className="wedding-list-item" key={agency.id}>
            <div><h3>{agency.name}</h3><p>{agency.role === 'owner' ? 'Owner' : 'Staff member'}</p>
              {!!(agency.new || agency.late) && <p><strong>{[agency.new && agency.new + (agency.new === 1 ? ' new task' : ' new tasks'), agency.late && agency.late + ' late'].filter(Boolean).join(' · ')}</strong></p>}</div>
            <a className="package-button" href={'#professional?organization=' + encodeURIComponent(agency.id)} aria-label={'Open dashboard for ' + agency.name}><span className="wide-word">Open dashboard</span> <span aria-hidden="true">→</span></a>
          </li>)}
        </ul>}
        {!weddings && !error && <LoadingNotice>Loading your weddings…</LoadingNotice>}
        {weddings?.length === 0 && <section className="focus-card">
          <h2>Plan your first wedding</h2>
          <p>Start from scratch, import your Excel workbook, or join with an invitation.</p>
        </section>}
        {!!weddings?.length && !!session.agencies?.length && <h2 className="wedding-list-title">Weddings <small>{weddings.length}</small></h2>}
        {showWeddingFilters && <section className=" wedding-list-filters" aria-label="Filter wedding plans">
          <label className="focus-field">Search weddings
            <input type="search" value={weddingSearch} onChange={event => setWeddingSearch(event.target.value)} placeholder="Wedding name" />
          </label>
          <label className="focus-field">Type
            <select value={weddingType} onChange={event => setWeddingType(event.target.value as WeddingListType)}>
              <option value="all">All weddings</option>
              <option value="family">Full wedding planners</option>
              <option value="invitation">Invitation-only</option>
            </select>
          </label>
          <label className="focus-field">Sort
            <select value={weddingSort} onChange={event => setWeddingSort(event.target.value as WeddingListSort)}>
              <option value="default">Default order</option>
              <option value="earliest">Wedding date: earliest</option>
              <option value="latest">Wedding date: latest</option>
            </select>
          </label>
          <p className="focus-note" role="status">{filtering && <>Showing {visibleWeddings.length} of {weddings?.length} weddings.
            {' '}<button type="button" className="focus-secondary" onClick={() => { setWeddingSearch(''); setWeddingType('all') }}>Clear filters</button></>}
          </p>
        </section>}
        {showWeddingFilters && visibleWeddings.length === 0 && <p>No weddings match these filters.</p>}
        {!!visibleWeddings.length && <ul className="wedding-list" aria-label="Your wedding plans">
          {visibleWeddings.map(wedding => <li className="wedding-list-item" key={wedding.id}>
            <div><h3>{wedding.name}</h3><p>{shownDate(wedding.date)} · {weddingRoleLabels[wedding.role] ?? wedding.role}
              {wedding.plan === 'invitation' && (wedding.paid ? ' · Invitation Pack' : ' · Free invitation draft')}</p>
              {wedding.exportOnly && (wedding.plan === 'invitation' ? <p>Refunded. This invitation is no longer available.</p>
                : wedding.accessEndsAt && <p>Refunded. Export available until{' '}{dayAndTime(wedding.timeZone).format(new Date(wedding.accessEndsAt))}</p>)}</div>
            {wedding.plan === 'invitation' ? !wedding.exportOnly
              && <a className="package-button" href={weddingPage(wedding.id)} aria-label={'Open invitation for ' + wedding.name}><span className="wide-word">Open invitation</span> <span aria-hidden="true">→</span></a>
            : wedding.exportOnly
              ? <a className="package-button" href={'/api/workspace/weddings/' + wedding.id + '/snapshot.xlsx'} aria-label={'Export workbook for ' + wedding.name}><Icon name="download" />Export</a>
              : <a className="package-button" href={weddingPage(wedding.id)} aria-label={'Open plan for ' + wedding.name}><span className="wide-word">Open plan</span> <span aria-hidden="true">→</span></a>}
          </li>)}
        </ul>}
        {!!weddings?.length && <InstallApp />}
      </> : <div className="focus-record-grid">
        {session.familyPassRequired && session.accountId ? <Suspense fallback={<LoadingNotice>Opening wedding setup.</LoadingNotice>}>
          <FamilyPass key={session.accountId} accountId={session.accountId} onCreated={refreshList} invitationPack={session.invitationPack}
            weddings={weddings} />
        </Suspense> : <>
        <WorkspaceForm title="Create a wedding" label="Create wedding" voice onSave={async data => {
          const result = await workspaceRequest<{ id: string }>('/weddings', {
            name: field(data, 'name'), date: field(data, 'date'), timeZone: field(data, 'zone'),
          })
          await refreshList(result.id)
        }}>
          <TextField name="name" label="Wedding name" />
          <TextField name="date" label="Wedding date" type="date" />
          <TextField name="zone" label="Time zone" value={Intl.DateTimeFormat().resolvedOptions().timeZone} />
        </WorkspaceForm>
        <WorkspaceImport onCreated={refreshList} />
        </>}
      </div>}
  </main>
}
