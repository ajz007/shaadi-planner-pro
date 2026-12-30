import { PlannedBy } from './AgencyBrand'
import type { AgencyBrand } from './AgencyBrand'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { functionLocalTime } from './WorkspacePlanning'
import { greetingFor } from './invitation/model'
import type { PublicInvitation } from './invitation/model'
import { whatsappNumber } from './invitation/effects'
import { coverPhotoSrc, coverPhotoStyle } from './invitation/photos'
import type { PhotoFocus } from './invitation/photos'
import { WishStep } from './couple/WishStep'
import type { CoupleWishAsk } from './couple/WishStep'
import './guest-wedding.css'
import './couple/couple.css'

const LazyInvitation = lazy(() => import('./invitation/Invitation').then(module => ({ default: module.Invitation })))
type InvitationProps = React.ComponentProps<typeof LazyInvitation>
const Invitation = (props: InvitationProps) =>
  <Suspense fallback={<p className="guest-wedding-page" role="status">Opening your invitation…</p>}><LazyInvitation {...props} /></Suspense>

export type GuestPageDesign = { heading: string; welcome: string; theme: 'marigold' | 'rose'; coverPhoto?: string; coverPhotoUrl?: string; coverPhotoFocus?: PhotoFocus }
export type GuestPage = { name: string; date: string; timeZone: string; design: GuestPageDesign; agency?: AgencyBrand }
export type GuestTravel = {
  guestId: string; guest: string; arrivalDate: string; arrivalTime: string; departureDate?: string; arrivalPlace?: string; pickup: string; stay: string; revision: number; updatedAt?: string
  applied?: boolean
}
type ReplyStatus = 'attending' | 'declined'
type ReplyDraft = Partial<Record<string, ReplyStatus>>
type Invitation = {
  id: string; guest: string; guestId: string; function: string; functionId: string; startsAt: string; venue?: string
  status: 'pending' | ReplyStatus; revision: number
}
// A confirmed room for someone in this household, from the organizers' room planner.
type GuestStay = { hotel: string; address: string; mapUrl: string; checkIn: string; checkOut: string; number: string; guests: string[] }
type GuestData = GuestPage & { invitations: Invitation[]; travel: GuestTravel[]; stays?: GuestStay[]; invitation?: PublicInvitation; couplePage?: boolean; coupleWish?: CoupleWishAsk }
type Event = { name: string; startsAt: string; venue: string; mapUrl: string }
type Schedule = GuestPage & { events: Event[]; invitation?: PublicInvitation }

export const weddingDay = (startsAt: string, zone: string) => functionLocalTime(startsAt, zone).split('T')[0]
export const formatDay = (date: string) => new Intl.DateTimeFormat('en-IN', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
}).format(new Date(date + 'T00:00:00Z'))
const formatCoverDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' })
const formatTime = (time: string, zone: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(new Date(time))
const replyLabels = { pending: 'Awaiting reply', attending: 'Attending', declined: 'Can’t attend' }
function focusedInvitations(data: GuestData, day: string, functionId: string) {
  const rows = functionId ? data.invitations.filter(row => row.functionId === functionId)
    : day ? data.invitations.filter(row => weddingDay(row.startsAt, data.timeZone) === day) : []
  return rows.length ? rows : data.invitations
}

function invitationsByDay(rows: Invitation[], timeZone: string) {
  const days = new Map<string, Invitation[]>()
  for (const row of rows) {
    const day = weddingDay(row.startsAt, timeZone)
    const entries = days.get(day) ?? []
    entries.push(row)
    days.set(day, entries)
  }
  return [...days].sort(([left], [right]) => left.localeCompare(right))
}

export function WeddingInvitationHeader({ page, label, preview }: { page: GuestPage; label: string; preview?: boolean }) {
  const Title = preview ? 'h3' : 'h1'
  const photo = coverPhotoSrc(page.design)
  return <header className={'invite-cover' + (photo ? ' invite-cover-photo' : '')} data-theme={page.design.theme}>
    {photo && <img src={photo} alt="" style={coverPhotoStyle(page.design)} />}
    <div className="invite-cover-copy">
      <p className="invite-label">{label}</p>
      <Title>{page.design.heading || page.name}</Title>
      <p className="invite-date">{formatCoverDate.format(new Date(page.date + 'T00:00:00Z'))}</p>
      {page.design.welcome && <p className="invite-welcome">{page.design.welcome}</p>}
    </div>
  </header>
}

async function pageRequest<T>(route: 'guest-rsvp' | 'guest-schedule', token: string, input?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
    body: JSON.stringify({ token, ...input }), signal,
  })
  if (response.status === 204) return undefined as T
  if (response.status === 404) throw new Error('This link has expired or is unavailable. Ask the organizer for a new link.')
  if (response.status === 409) throw new Error('These plans changed. Reload the page to see the latest replies.')
  if (!response.ok) throw new Error('Could not complete the request. Check the details and try again.')
  return response.json()
}

async function loadMusic(token: string) {
  const response = await fetch('/api/guest-invitation-music', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ token }),
  })
  if (!response.ok) throw new Error('Music is unavailable.')
  return response.blob()
}

const MeetTheCouple = ({ href }: { href: string }) => <a className="couple-invite" href={href}><span aria-hidden="true">🚚</span>
  <span><strong>Meet the couple</strong>Their own page, with a horn you can blow</span></a>

export function LiveGuestRSVP({ token, initialDay, initialFunction }: { token: string; initialDay: string; initialFunction: string }) {
  const [data, setData] = useState<GuestData>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<ReplyDraft>({})
  const [showFullInvitation, setShowFullInvitation] = useState(false)
  // Whether to ask for a wish: once they have replied, unless they said not now.
  const [wishing, setWishing] = useState<'asked' | 'skipped'>()
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    pageRequest<GuestData>('guest-rsvp', token, undefined, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return
        const rows = focusedInvitations(result, initialDay, initialFunction)
        const defaults: ReplyDraft = {}
        if (rows.every(row => row.status === 'pending')) {
          for (const row of rows) defaults[row.id] = 'attending'
        }
        setDraft(defaults)
        setData(result)
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [token, initialDay, initialFunction, reload])

  function setReplies(rows: Invitation[], status: ReplyStatus) {
    setNotice('')
    setDraft(current => {
      const next = { ...current }
      for (const row of rows) {
        if (row.status === status) delete next[row.id]
        else next[row.id] = status
      }
      return next
    })
  }
  async function saveReplies() {
    if (!data) return
    const replies = data.invitations.flatMap(row => {
      const status = draft[row.id]
      return status ? [{ id: row.id, revision: row.revision, status }] : []
    })
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await pageRequest('guest-rsvp', token, { replies })
      setData({ ...data, invitations: data.invitations.map(row => {
        const status = draft[row.id]
        return status ? { ...row, status, revision: row.revision + 1 } : row
      }) })
      setDraft({})
      // Asking for a wish also says that the reply is saved, and the notice would cover its form.
      if (data.coupleWish && !wishing) setWishing('asked')
      else setNotice('RSVP saved. You can update your answers here.')
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }
  async function saveTravel(travel: GuestTravel) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await pageRequest('guest-rsvp', token, { travel })
      setData(current => current && { ...current, travel: current.travel.map(row => row.guestId === travel.guestId ? {
        ...travel, revision: travel.revision + 1,
      } : row) })
      setNotice('Travel plans saved for ' + travel.guest + '.')
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }
  function undoReplies(rows: Invitation[]) {
    setNotice('')
    setDraft(current => {
      const next = { ...current }
      for (const row of rows) delete next[row.id]
      return next
    })
  }
  const visible = data ? showFullInvitation ? data.invitations : focusedInvitations(data, initialDay, initialFunction) : []
  const days = data ? invitationsByDay(visible, data.timeZone) : []
  const activeFilter = data && visible.length !== data.invitations.length
  const changes = Object.keys(draft).length
  const music = useCallback(() => loadMusic(token), [token])
  const panels = data && <>
    {data.couplePage && <MeetTheCouple href={'/couple#' + token} />}
    {!data.invitation && <nav className="invite-page-nav" aria-label="Wedding invitation">
      <button type="button" onClick={() => document.getElementById('attendance')?.scrollIntoView()}>RSVP</button>
      <button type="button" onClick={() => document.getElementById('arrival')?.scrollIntoView()}>Arrival plans</button>
      {!!data.stays?.length && <button type="button" onClick={() => document.getElementById('stay')?.scrollIntoView()}>Your stay</button>}
    </nav>}
    <section className="invite-panel" id="attendance">
      <h2>{data.invitation ? 'Your reply' : 'Will you join us?'}</h2>
      <p>Confirm the days that work for your household. Open a day to change plans for a guest or function.</p>
      {activeFilter && <button type="button" className="invite-secondary" onClick={() => setShowFullInvitation(true)}>Show full invitation</button>}
      {days.map(([day, rows]) => <AttendanceDay key={day} day={day} rows={rows} zone={data.timeZone}
        draft={draft} busy={busy} setReplies={setReplies} undoReplies={undoReplies} />)}
      <div className="invite-actions invite-save">
        <button type="button" disabled={busy || !changes} onClick={() => void saveReplies()}>{busy ? 'Saving…' : 'Confirm RSVP'}</button>
        {changes > 0 && <button type="button" className="invite-secondary" disabled={busy} onClick={() => undoReplies(visible)}>Clear unsaved choices</button>}
      </div>
    </section>
    {data.coupleWish && wishing === 'asked' && <WishStep token={token} ask={data.coupleWish} onSkip={() => setWishing('skipped')}
      name={new Set(data.invitations.map(row => row.guestId)).size === 1 ? data.invitations[0].guest.slice(0, 40) : ''} />}
    <section className="invite-panel" id="arrival">
      <h2>Arrival plans</h2>
      <p>Share when you arrive and leave, as far as you know. You can update the details when your travel is confirmed.</p>
      {data.travel.map(person => <details key={person.guestId} className="invite-travel">
        <summary>{person.guest} <small>{person.arrivalDate ? formatDay(person.arrivalDate) : 'Arrival date pending'}
          {person.departureDate && ' – ' + formatDay(person.departureDate)}</small></summary>
        <TravelForm person={person} busy={busy} save={saveTravel} />
      </details>)}
    </section>
    {!!data.stays?.length && <section className="invite-panel" id="stay">
      <h2>Your stay</h2>
      <p>Rooms the family has booked for you. Questions about your room? Ask the family member who sent this link.</p>
      {data.stays.map((stay, index) => <article key={index} className="invite-stay">
        <h3>{stay.hotel}{stay.number && <small> · Room {stay.number}</small>}</h3>
        {(stay.checkIn || stay.checkOut) && <p>{stay.checkIn ? 'Check-in ' + formatDay(stay.checkIn) : ''}{stay.checkIn && stay.checkOut ? ' · ' : ''}
          {stay.checkOut ? 'Check-out ' + formatDay(stay.checkOut) : ''}</p>}
        <p>{stay.guests.join(', ')}</p>
        {stay.address && <p className="invite-stay-address">{stay.address}</p>}
        {/^https:\/\//.test(stay.mapUrl) && <p><a href={stay.mapUrl} target="_blank" rel="noopener noreferrer">Open in Maps</a></p>}
      </article>)}
    </section>}
  </>
  const feedback = <>
    {notice && <p role="status" className="invite-feedback">{notice}</p>}
    {error && <p role="alert" className="invite-feedback">{error} <button type="button" className="invite-secondary" onClick={() => {
      setError(''); setNotice(''); setDraft({}); setShowFullInvitation(false); setData(undefined); setReload(value => value + 1)
    }}>Reload page</button></p>}
  </>
  if (data?.invitation) {
    return <><Invitation page={data} invitation={data.invitation} loadMusic={music}
      greeting={greetingFor([...new Map(data.invitations.map(row => [row.guestId, row.guest])).values()])}
      rsvp={<div className="guest-wedding-page" data-theme={data.design.theme}>{panels}{feedback}</div>} /><PlannedBy brand={data.agency} /></>
  }
  return <main className="guest-wedding-page" data-theme={data?.design.theme}>
    {data ? <WeddingInvitationHeader page={data} label="You’re invited" /> : <h1>Wedding invitation</h1>}
    {!data && !error && <p role="status">Opening your invitation…</p>}
    {panels}
    {feedback}
    <PlannedBy brand={data?.agency} />
  </main>
}

function AttendanceDay({ day, rows, zone, draft, busy, setReplies, undoReplies }: {
  day: string; rows: Invitation[]; zone: string; draft: ReplyDraft; busy: boolean
  setReplies: (rows: Invitation[], status: ReplyStatus) => void; undoReplies: (rows: Invitation[]) => void
}) {
  const guests = new Map<string, Invitation[]>()
  for (const row of rows) {
    const group = guests.get(row.guestId) ?? []
    group.push(row)
    guests.set(row.guestId, group)
  }
  const functions = [...new Map([...rows].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(row => [row.functionId, row.function])).values()]
  const statusOf = (row: Invitation) => draft[row.id] ?? row.status
  const allAttending = rows.every(row => statusOf(row) === 'attending')
  const allDeclined = rows.every(row => statusOf(row) === 'declined')
  const hasDraft = rows.some(row => draft[row.id])
  const waiting = rows.every(row => statusOf(row) === 'pending')
  return <section className="invite-day" aria-labelledby={'rsvp-day-' + day}>
    <h3 id={'rsvp-day-' + day}>{formatDay(day)}</h3>
    <p className="invite-day-functions">{functions.join(' · ')}</p>
    <p>{[...guests.values()].map(events => events[0].guest).join(', ')}</p>
    <p className="invite-reply-status">{hasDraft ? 'Confirm to save these choices'
      : allAttending || allDeclined ? 'Reply saved' : waiting ? 'Awaiting reply' : 'Individual replies'}</p>
    <div className="invite-actions">
      <button type="button" className="invite-secondary" aria-pressed={allAttending} disabled={busy}
        onClick={() => setReplies(rows, 'attending')}>Everyone attending</button>
      <button type="button" className="invite-secondary" aria-pressed={allDeclined} disabled={busy}
        onClick={() => setReplies(rows, 'declined')}>No one attending</button>
      {hasDraft && rows.every(row => row.status === 'pending') &&
        <button type="button" className="invite-secondary" disabled={busy} onClick={() => undoReplies(rows)}>Decide later</button>}
    </div>
    <details className="invite-day-details">
      <summary>Adjust by guest or function</summary>
      {[...guests.entries()].map(([guestId, events]) => <div className="invite-person" key={guestId}>
        <h4>{events[0].guest}</h4>
        <div className="invite-actions">
          <button type="button" className="invite-secondary" aria-pressed={events.every(row => statusOf(row) === 'attending')}
            disabled={busy} onClick={() => setReplies(events, 'attending')}>Attend this day</button>
          <button type="button" className="invite-secondary" aria-pressed={events.every(row => statusOf(row) === 'declined')}
            disabled={busy} onClick={() => setReplies(events, 'declined')}>Skip this day</button>
        </div>
        <details className="invite-day-details">
          <summary>{events.length === 1 ? 'Function details' : 'Choose individual functions'}</summary>
          {events.map(row => <div className="invite-event" key={row.id}>
            <div><strong>{row.function}</strong><small>{formatTime(row.startsAt, zone)}{row.venue && ' · ' + row.venue}</small></div>
            <div>
              <span className="invite-reply-status">{replyLabels[statusOf(row)]}</span>
              <div className="invite-actions">{(['attending', 'declined'] as const).map(status =>
                <button key={status} type="button" className="invite-secondary" disabled={busy}
                  aria-label={replyLabels[status] + ' · ' + row.guest + ' · ' + row.function}
                  aria-pressed={statusOf(row) === status} onClick={() => setReplies([row], status)}>{replyLabels[status]}</button>)}</div>
            </div>
          </div>)}
        </details>
      </div>)}
    </details>
  </section>
}

function TravelForm({ person, busy, save }: { person: GuestTravel; busy: boolean; save: (value: GuestTravel) => Promise<void> }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const get = (key: string) => String(fields.get(key) ?? '')
    const arrivalDate = get('arrivalDate'), departureDate = get('departureDate')
    if (arrivalDate && departureDate && departureDate < arrivalDate) { setProblem('Choose a departure date on or after the arrival date.'); return }
    setProblem('')
    void save({ ...person, arrivalDate, arrivalTime: arrivalDate ? get('arrivalTime') : '', departureDate,
      arrivalPlace: get('arrivalPlace').trim(), pickup: get('pickup'), stay: get('stay') })
  }
  const [arrival, setArrival] = useState(person.arrivalDate)
  const [problem, setProblem] = useState('')
  return <form onSubmit={submit}>
    <fieldset className="invite-toolbar" disabled={busy}>
      <label>Arrival date<input type="date" name="arrivalDate" defaultValue={person.arrivalDate} onChange={event => setArrival(event.target.value)} /></label>
      <label>Approximate arrival time<input type="time" name="arrivalTime" defaultValue={person.arrivalTime} /></label>
      <label>Station, airport or bus stop<input name="arrivalPlace" maxLength={120} autoComplete="off"
        placeholder="Where you get off" defaultValue={person.arrivalPlace ?? ''} /></label>
      <label>Departure date<input type="date" name="departureDate" defaultValue={person.departureDate ?? ''} min={arrival || undefined} /></label>
      <label>Need a pickup?<select name="pickup" defaultValue={person.pickup}>
        <option value="">Not sure yet</option><option value="yes">Yes</option><option value="no">No</option>
      </select></label>
      <label>Need accommodation?<select name="stay" defaultValue={person.stay}>
        <option value="">Not sure yet</option><option value="yes">Yes</option><option value="no">No</option>
      </select></label>
      <button className="invite-secondary">Save travel plans</button>
    </fieldset>
    {problem && <p role="alert">{problem}</p>}
  </form>
}

export function LiveWeddingSchedule({ token }: { token: string }) {
  const [data, setData] = useState<Schedule>()
  const [showInvitation, setShowInvitation] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    pageRequest<Schedule>('guest-schedule', token, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [token])
  const days = data ? [...new Set(data.events.map(row => weddingDay(row.startsAt, data.timeZone)))] : []
  const music = useCallback(() => loadMusic(token), [token])
  // Opening the invitation adds a history entry, so a phone's Back button returns to the schedule.
  useEffect(() => {
    if (!showInvitation) return
    window.history.pushState(null, '')
    window.scrollTo(0, 0)
    const back = () => { setShowInvitation(false); window.scrollTo(0, 0) }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [showInvitation])
  // The link is for the schedule, so a published invitation is one tap away rather than in its place.
  if (data?.invitation && showInvitation) return <><Invitation page={data} invitation={data.invitation} loadMusic={music}
    below={<div className="invite-back"><button type="button" onClick={() => window.history.back()}>Back to the schedule</button></div>} />
    <PlannedBy brand={data.agency} /></>
  return <main className="guest-wedding-page" data-theme={data?.design.theme}>
    {data ? <WeddingInvitationHeader page={data} label="Wedding schedule" /> : <h1>Wedding schedule</h1>}
    {!data && !error && <p role="status">Opening the schedule…</p>}
    {error && <p role="alert">{error}</p>}
    {data && <section className="invite-panel">
      <h2>What’s planned</h2>
      {!days.length && <p>No functions are currently scheduled for this link.</p>}
      {days.map(day => <section key={day} className="invite-person"><h3>{formatDay(day)}</h3>
        {data.events.filter(row => weddingDay(row.startsAt, data.timeZone) === day).map((row, index) =>
          <div className="invite-event" key={row.startsAt + ':' + index}>
            <div><strong>{row.name}</strong><small>{formatTime(row.startsAt, data.timeZone)}{row.venue && ' · ' + row.venue}</small></div>
            {row.mapUrl && <a href={row.mapUrl} rel="noreferrer" target="_blank">Open map</a>}
          </div>)}
      </section>)}
      {data.invitation && <div className="invite-actions invite-save">
        <button type="button" className="invite-secondary" onClick={() => setShowInvitation(true)}>View the invitation</button>
      </div>}
    </section>}
    <PlannedBy brand={data?.agency} />
  </main>
}

// couplePage is the path of the couple page's public link, when that is on.
type SharedPage = GuestPage & { invitation: PublicInvitation; couplePage?: string }

// The public share link, /i/{slug}: the published invitation with the
// functions every guest may see. It takes no RSVPs, so guests reply to the
// family's contacts on WhatsApp instead.
export function SharedInvitation({ slug }: { slug: string }) {
  const [data, setData] = useState<SharedPage>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/public-invitation/' + slug, { credentials: 'omit', signal: controller.signal })
      .then(response => {
        if (response.status === 404) throw new Error('This invitation link is unavailable. Ask the family for a new link.')
        if (!response.ok) throw new Error('This invitation can’t be opened right now. Try again in a minute.')
        return response.json() as Promise<SharedPage>
      })
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [slug])
  const music = useCallback(async () => {
    const response = await fetch('/api/public-invitation/' + slug + '/music', { credentials: 'omit' })
    if (!response.ok) throw new Error('Music is unavailable.')
    return response.blob()
  }, [slug])
  if (!data) return <main className="guest-wedding-page">
    <h1>Wedding invitation</h1>
    {error ? <p role="alert">{error}</p> : <p role="status">Opening the invitation…</p>}
  </main>
  const contacts = data.invitation.content.contacts.filter(contact => whatsappNumber(contact.phone).length >= 10)
  const message = encodeURIComponent('Namaste! Thank you for the invitation to ' + data.name + '’s wedding.')
  const reply = contacts.length > 0 && <div className="shared-reply">
    <p>Reply to the family on WhatsApp.</p>
    <ul>{contacts.map(contact => <li key={contact.name + contact.phone}>
      <a href={'https://wa.me/' + whatsappNumber(contact.phone) + '?text=' + message} target="_blank" rel="noreferrer">
        Message {contact.name}{contact.role && ' (' + contact.role + ')'}</a>
    </li>)}</ul>
  </div>
  return <><Invitation page={data} invitation={data.invitation} loadMusic={music}
    rsvp={reply || undefined} source="shared_invite"
    below={data.couplePage && <div className="couple-below"><MeetTheCouple href={data.couplePage} /></div>} /><PlannedBy brand={data.agency} /></>
}

// A family preview link, /p/{slug}: the saved draft, marked as a preview, for
// parents and siblings to check before it is published.
export function FamilyPreview({ slug }: { slug: string }) {
  const [data, setData] = useState<SharedPage>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/invitation-preview/' + slug, { credentials: 'omit', signal: controller.signal })
      .then(response => {
        if (response.status === 404) throw new Error('This preview link has ended. Ask whoever sent it for a new one.')
        if (!response.ok) throw new Error('This preview can’t be opened right now. Try again in a minute.')
        return response.json() as Promise<SharedPage>
      })
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [slug])
  if (!data) return <main className="guest-wedding-page">
    <h1>Invitation preview</h1>
    {error ? <p role="alert">{error}</p> : <p role="status">Opening the preview…</p>}
  </main>
  return <>
    <div className="family-preview-mark" aria-hidden="true"><span>PREVIEW</span></div>
    <p className="family-preview-note"><strong>Preview</strong> · not sent to guests yet</p>
    <Invitation page={data} invitation={data.invitation} source="family_preview" rsvp={<div className="shared-reply">
      <p>This is a preview. Tell whoever sent you the link what to change, or that it’s ready to send.</p>
    </div>} />
    <PlannedBy brand={data.agency} />
  </>
}
