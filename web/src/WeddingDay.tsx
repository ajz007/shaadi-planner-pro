import { arrivalCoverage, weddingDays } from './WeddingLogistics'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { matchesGuestSearch } from './GuestSearch'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { CallLink, driverConfirmation, pickupOpen, pickupRoute } from './PickupCard'
import type { Pickup } from './PickupCard'
import { needsRoom } from './roomPlan'
import type { PlanGuest } from './roomPlan'
import './schedule.css'
import { entryStart, showDate, startOf } from './ScheduleBoard'
import type { ScheduleEntry } from './ScheduleBoard'
import { NowAndNext, nowAndNext } from './ScheduleDay'
import type { Plan, Task } from './Workspace'
import type { VendorContact } from './VendorContacts'
import { useWorkspaceData } from './WorkspaceData'
import type { Guest } from './WorkspaceGuests'
import type { ImportedSection } from './WorkspaceImport'

type Room = { id: string; label: string; beds: number; guests: string[]; number: string; hotelId: string; status?: string }
type Hotel = { id: string; name: string }
type Records = { guests?: Guest[]; pickups?: Pickup[]; rooms?: { rooms: Room[]; hotels: Hotel[] }; contacts?: ImportedSection | null; vendors?: VendorContact[] }
const parts = [['guests', '/guests', 'guests'], ['pickups', '/transportation', 'pickups'], ['rooms', '/rooms', 'rooms'],
  ['contacts', '/emergency-contacts', 'emergency contacts'], ['vendors', '/vendor-contacts', 'vendors']] as const
type Part = typeof parts[number][0]

const firstShown = 3
const found = 20
const plural = (count: number, one: string, many: string) => count + ' ' + (count === 1 ? one : many)

// The first few of a list, with the rest one tap away.
function ShortList<T>({ items, label, children }: { items: T[]; label: string; children: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false)
  if (!items.length) return null
  return <>
    <ul className="task-list" aria-label={label}>{(all ? items : items.slice(0, firstShown)).map(children)}</ul>
    {items.length > firstShown && <button type="button" className="focus-secondary" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : 'Show all ' + items.length}<span className="focus-sr-only"> {label.toLowerCase()}</span></button>}
  </>
}

// One screen for the day itself: what is on, what still needs someone, and who to call.
// Family members have no guest, pickup, room or contact access, so they see the schedule and their tasks.
export function WeddingDay({ plan, entries, now, preview, vendorsHref, href, reload }: {
  plan: Plan; entries: ScheduleEntry[]; now: string; preview: boolean; vendorsHref: string
  href: (page?: string) => string
  // Loads the schedule and tasks again; this page loads the rest.
  reload: (signal: AbortSignal) => Promise<void>
}) {
  const { request } = useWorkspaceData()
  const { wedding, people, tasks } = plan
  const organizer = wedding.role !== 'family'
  const base = '/weddings/' + wedding.id
  const today = now.slice(0, 10)
  const [records, setRecords] = useState<Records>({})
  // What the last check could not load. Its section says so, rather than look clear.
  const [failed, setFailed] = useState<Part[]>([])
  const [checked, setChecked] = useState('')
  const [checking, setChecking] = useState(false)
  const [chosenDay, setDay] = useState('')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  // What the last tap did, shown where it was tapped: at a row, or at its section once the row has gone.
  const [notice, setNotice] = useState<{ section: string; row: string; text: string; refused: boolean }>()
  const [error, setError] = useState('')
  // Tasks finished on this visit stay in place, so a slip is easy to undo.
  const [finished, setFinished] = useState<string[]>([])

  const latestLoad = useRef(0)
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!organizer) return []
    const turn = ++latestLoad.current
    const results = await Promise.allSettled(parts.map(([, path]) => request<unknown>(base + path, undefined, signal)))
    if (signal?.aborted || turn !== latestLoad.current) return undefined
    const fresh = Object.fromEntries(results.flatMap((result, index) => result.status === 'fulfilled' ? [[parts[index][0], result.value]] : []))
    setRecords(current => ({ ...current, ...fresh }))
    const missing = parts.filter((_, index) => results[index].status === 'rejected').map(([part]) => part)
    setFailed(missing)
    if (missing.length) setChecked('')
    return missing
  }, [base, organizer, request])

  // Several people work from this page at once, so it checks again on return and every two minutes.
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let running = false
    const check = async (first: boolean) => {
      if (running || (!first && document.hidden)) return
      running = true
      setChecking(true)
      // The schedule and plan were loaded just before this page opened.
      const schedule = first ? true : await reload(controller.signal).then(() => true, () => false)
      const missing = await load(controller.signal)
      running = false
      if (controller.signal.aborted) return
      setChecking(false)
      if (!schedule) setChecked('')
      else if (missing?.length === 0) setChecked(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: wedding.timeZone }).format(new Date()))
      setError(schedule ? '' : 'Could not update the schedule. What you see may be out of date.')
    }
    void check(attempt === 0)
    const again = () => void check(false)
    const timer = setInterval(again, 120_000)
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
    // reload is new on every render, and always does the same thing.
  }, [load, attempt, wedding.timeZone])

  const { guests, pickups, rooms, contacts, vendors } = records
  const days = weddingDays(today, wedding.date, entries, pickups ?? [], guests ?? [], tasks)
  // Today, unless the functions haven't started yet: then the first day that has one.
  const eventDays = entries.map(entry => entry.date).sort()
  const upcoming = eventDays.find(day => day >= today) ?? (wedding.date > today ? wedding.date : today)
  const started = eventDays.length > 0 && eventDays[0] <= today
  const day = days.includes(chosenDay) ? chosenDay : started ? today : upcoming
  const dayStart = startOf(day)
  // The night isn't over at midnight: yesterday's pickups and rooms stay until morning, or until its last function ends.
  const yesterday = new Date((startOf(today) - 1440) * 60_000).toISOString().slice(0, 10)
  const night = day === today && (now.slice(11) < '06:00' || nowAndNext(entries, now).current.some(entry => entry.date < today)) ? yesterday : ''
  const events = entries.filter(entry => entry.date === day || (entryStart(entry) < dayStart && entryStart(entry) + (entry.duration ?? 0) > dayStart))
    .sort((a, b) => entryStart(a) - entryStart(b))

  // Pickups: the day's, any still open from a night that isn't over, and any with no date, which would otherwise never come up.
  const dayPickups = (pickups ?? []).filter(pickup => (!pickup.date || pickup.date === day || (pickup.date === night && pickupOpen(pickup))) && pickup.status !== 'Cancelled')
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'))
  const pickupProblems = dayPickups.filter(pickup => pickupOpen(pickup) && (pickup.driverConfirmed !== 'Yes' || pickup.needsReview || !pickup.date))
  const { missing: stranded, review: uncertain } = arrivalCoverage((guests ?? [])
    .filter(guest => guest.arrivalDate === day || (night && guest.arrivalDate === night))
    .sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate) || (a.arrivalTime || '99').localeCompare(b.arrivalTime || '99')), pickups ?? [])
  const attention = pickupProblems.length + stranded.length + uncertain.length

  // Rooms: guests sleeping there that night, and the rooms they are in.
  const staying = new Map((guests ?? []).filter(guest => needsRoom(guest as PlanGuest) && (!guest.arrivalDate || guest.arrivalDate <= day)
    && (!guest.departureDate || guest.departureDate > (night || day))).map(guest => [guest.id, guest]))
  const inRoom = new Set((rooms?.rooms ?? []).flatMap(room => room.guests))
  const roomless = rooms ? [...staying.values()].filter(guest => !inRoom.has(guest.id) && !guest.links?.some(link => link.section === 'Accommodation')) : []
  const roomProblems = guests ? (rooms?.rooms ?? []).flatMap(room => {
    const here = room.guests.filter(id => staying.has(id)).length
    if (!here) return []
    const problems = [here > room.beds && plural(here, 'guest', 'guests') + ' for ' + plural(room.beds, 'bed', 'beds'),
      room.status === 'tentative' && 'booking not confirmed', !room.number && 'room number not set'].filter(Boolean)
    return problems.length ? [{ room, problems: problems.join(' · ') }] : []
  }) : []

  const due = tasks.filter(task => (!task.done || finished.includes(task.id)) && task.due && task.due <= day).sort((a, b) => a.due!.localeCompare(b.due!))
  const isOverdue = (task: Task) => !task.done && task.due! < today
  const dueOpen = due.filter(task => !task.done).length

  const contactColumn = (name: string) => contacts?.columns.indexOf(name) ?? -1
  const listed = (contacts?.rows ?? []).map(row => {
    const value = (name: string) => row.values[contactColumn(name)] ?? ''
    return { id: row.number, name: value('Name'), type: value('Type'), service: value('Role/Service'), phone: value('Phone'), backup: value('Backup Phone'), hours: value('Availability') }
  }).filter(contact => contact.name)
  // A vendor already among the imported contacts under the same name isn't repeated unless its number is new.
  const keyContacts = [...(vendors ?? []).filter(vendor => vendor.phone && !listed.some(contact => contact.name.trim().toLowerCase() === vendor.name.trim().toLowerCase()
    && [contact.phone, contact.backup].some(phone => phone.replace(/\D/g, '').slice(-10) === vendor.phone.replace(/\D/g, '').slice(-10))))
    .map(vendor => ({ id: vendor.id, name: vendor.name, type: 'Vendor', service: vendor.category, phone: vendor.phone, backup: '', hours: '' })), ...listed]
  const query = search.trim().toLowerCase()
  const matches = (name: string, phone: string, ...more: string[]) => matchesGuestSearch({ name: [name, ...more].join(' '), household: '', workbookId: '', phone }, search)
  const drivers = dayPickups.filter(pickup => pickup.driver && matches(pickup.driver, pickup.driverPhone ?? '', pickupRoute(pickup)))
  const shownContacts = keyContacts.filter(contact => matches(contact.name, contact.phone, contact.type, contact.service))
  const foundGuests = query ? (guests ?? []).filter(guest => matchesGuestSearch(guest, search)) : []

  const locked = saving || preview
  // Each change is saved, then read back, also after a refusal: someone else may have changed the same record.
  async function save(section: string, row: string, done: string, change: () => Promise<unknown>, readBack: () => Promise<boolean>) {
    setSaving(true); setNotice(undefined)
    let refused = ''
    try { await change() } catch (failure) { refused = failure instanceof Error ? failure.message : 'Could not save the change.' }
    const fresh = await readBack().catch(() => false)
    setNotice(refused ? { section, row, text: fresh ? refused.replace(/Refresh (and try again|the plan and review the latest details)\./, 'The latest is shown now. Try again if it still needs doing.') : refused, refused: true }
      : done || !fresh ? { section, row: '', text: (done || 'Saved.') + (fresh ? '' : ' Refresh to see the latest.'), refused: false } : undefined)
    setSaving(false)
    return !refused
  }
  const confirmDriver = (pickup: Pickup) => save('pickups', pickup.id, 'Driver confirmed for ' + pickupRoute(pickup) + '.',
    () => request(base + '/transportation/' + pickup.id + '/progress', { driverConfirmed: 'Yes', revision: pickup.revision }), async () => {
      const missing = await load()
      return !!missing && !missing.includes('pickups')
    })
  async function setDone(task: Task, done: boolean) {
    // Marked first, so the row doesn't drop out while the plan is read back.
    if (done) setFinished(ids => [...ids, task.id])
    const kept = await save('tasks', task.id, '', () => request(base + '/complete', { task: task.id, revision: task.revision, done }), () => reload(new AbortController().signal).then(() => true))
    if (kept !== done) setFinished(ids => ids.filter(id => id !== task.id))
  }
  const show = (shown: boolean) => notice && shown && (notice.refused ? <ErrorNotice>{notice.text}</ErrorNotice> : <SavedNotice>{notice.text}</SavedNotice>)
  const rowNotice = (row: string) => show(notice?.row === row)
  // rows are the ones listed, so a message for one that has gone still has a place.
  const sectionNotice = (section: string, rows: string[]) => show(notice?.section === section && !rows.includes(notice.row))
  const unavailable = (...needed: Part[]) => {
    const missing = parts.filter(([part]) => needed.includes(part) && failed.includes(part))
    if (!missing.length) return null
    const stale = missing.every(([part]) => records[part] !== undefined)
    return <ErrorNotice onRetry={() => setAttempt(count => count + 1)}>{'Could not ' + (stale ? 'update ' : 'load ') + missing.map(([, , name]) => name).join(' and ')
      + (stale ? '. What you see may be out of date.' : '.')}</ErrorNotice>
  }
  const ready = (...needed: Part[]) => needed.every(part => records[part] !== undefined)
  const waiting = (...needed: Part[]) => !ready(...needed) && !needed.some(part => failed.includes(part))
  const dayName = day === today ? 'today' : 'on ' + showDate(day)
  const position = days.indexOf(day)

  // On a phone the sections are a scroll apart, so each one's count takes you to it.
  const jumps: [string, number | undefined][] = [['Pickups', ready('pickups', 'guests') ? attention : undefined],
    ['Rooms', ready('rooms', 'guests') ? roomless.length + roomProblems.length : undefined], ['Tasks', dueOpen]]
  const jump = (label: string) => {
    const section = document.querySelector<HTMLElement>('.wedding-day section[aria-label="' + label + '"]')
    section?.scrollIntoView({ block: 'start' })
    section?.focus({ preventScroll: true })
  }

  return <div className="wedding-day">
    <NowAndNext entries={entries} now={now} />
    <div className="wedding-day-bar">
      <div className="schedule-days">
        <button type="button" className="focus-secondary" aria-label="Previous day" disabled={position <= 0} onClick={() => setDay(days[position - 1])}>‹</button>
        <label><span className="focus-sr-only">Day</span><select value={day} onChange={event => setDay(event.target.value)}>
          {days.map(item => <option key={item} value={item}>{item === today ? 'Today · ' : ''}{showDate(item)}</option>)}</select></label>
        <button type="button" className="focus-secondary" aria-label="Next day" disabled={position >= days.length - 1} onClick={() => setDay(days[position + 1])}>›</button>
      </div>
      {organizer && !preview && <p className="focus-note">{checking ? 'Checking for changes…' : checked && 'Checked at ' + checked}{' '}
        <button type="button" className="focus-secondary" disabled={checking} onClick={() => setAttempt(count => count + 1)}>Refresh</button></p>}
    </div>
    {organizer && <div className="guest-summary" role="group" aria-label="Needs attention">
      {jumps.map(([label, total]) => <button type="button" className="focus-secondary" key={label} onClick={() => jump(label)}><strong>{total ?? '–'}</strong> {label}</button>)}
      <button type="button" className="focus-secondary" onClick={() => jump('Who to call')}>Who to call</button>
    </div>}
    <ErrorNotice>{error}</ErrorNotice>
    <div className="focus-record-grid">
      {organizer && <section className="focus-card" tabIndex={-1} aria-label="Pickups">
        <div className="focus-heading"><h2>Pickups</h2><a href={href('Transportation')}>Transportation →</a></div>
        {unavailable('pickups', 'guests')}
        {waiting('pickups', 'guests') && <LoadingNotice>Loading pickups…</LoadingNotice>}
        {ready('pickups', 'guests') && <>
          <p className={attention ? 'wedding-day-count is-open' : 'wedding-day-count'}>{attention
            ? [pickupProblems.length && plural(pickupProblems.length, 'pickup', 'pickups') + ' to sort out', stranded.length && plural(stranded.length, 'guest', 'guests') + ' without a pickup', uncertain.length && plural(uncertain.length, 'arrival', 'arrivals') + ' to verify'].filter(Boolean).join(' · ')
            : dayPickups.length ? 'All ' + plural(dayPickups.length, 'pickup', 'pickups') + ' ' + dayName + ' ready or done.' : 'No pickups ' + dayName + '.'}</p>
          {sectionNotice('pickups', pickupProblems.map(pickup => pickup.id))}
          <ShortList items={pickupProblems} label="Pickups to sort out">{pickup => <li key={pickup.id}>
            <div><h3>{pickup.date && pickup.date !== day && 'Yesterday '}{pickup.time || 'Time not set'} · {pickupRoute(pickup)}</h3>
              <p>{plural(pickup.passengers.length, 'passenger', 'passengers')} · {pickup.driver || 'No driver'} <CallLink name={pickup.driver || 'the driver'} phone={pickup.driverPhone} /></p>
              <p>{[!pickup.date && 'Date not set', pickup.needsReview && 'Arrival changed: check the pickup time', pickup.driverConfirmed !== 'Yes' && driverConfirmation(pickup)].filter(Boolean).join(' · ')}</p>{rowNotice(pickup.id)}</div>
            {pickup.driver && pickup.driverConfirmed !== 'Yes' && <div className="task-actions"><button type="button" className="focus-secondary" disabled={locked} onClick={() => void confirmDriver(pickup)}>
              Driver confirmed<span className="focus-sr-only"> for {pickupRoute(pickup)}</span></button></div>}
          </li>}</ShortList>
          <ShortList items={uncertain} label="Arrivals to verify">{guest => <li key={guest.id}>
            <div><h3>{guest.name}</h3><p>Ride on departure day. Check whether it also covers arrival.</p></div></li>}</ShortList>
          <ShortList items={stranded} label="Guests without a pickup">{guest => <li key={guest.id}>
            <div><h3>{guest.name}</h3><p>{[(guest.arrivalDate === day ? 'Arrives ' : 'Yesterday, ') + (guest.arrivalTime || 'at a time not recorded'), guest.arrivalMode, guest.arrivalPlace].filter(Boolean).join(' · ')} <CallLink name={guest.name} phone={guest.phone} /></p></div></li>}</ShortList>
        </>}
      </section>}
      {organizer && <section className="focus-card" tabIndex={-1} aria-label="Rooms">
        <div className="focus-heading"><h2>Rooms</h2><a href={href('Accommodation')}>Accommodation →</a></div>
        {unavailable('rooms', 'guests')}
        {waiting('rooms', 'guests') && <LoadingNotice>Loading rooms…</LoadingNotice>}
        {ready('rooms', 'guests') && <>
          <p className={roomless.length + roomProblems.length ? 'wedding-day-count is-open' : 'wedding-day-count'}>{roomless.length + roomProblems.length
            ? [roomless.length && plural(roomless.length, 'guest', 'guests') + ' without a room', roomProblems.length && plural(roomProblems.length, 'room', 'rooms') + ' to check'].filter(Boolean).join(' · ')
            : staying.size ? 'Everyone staying ' + dayName + ' has a room.' : 'No one needs a room ' + dayName + '.'}</p>
          <ShortList items={roomless} label="Guests without a room">{guest => <li key={guest.id}>
            <div><h3>{guest.name}</h3><p>{[guest.household, !guest.arrivalDate && 'Arrival date not recorded'].filter(Boolean).join(' · ')} <CallLink name={guest.name} phone={guest.phone} /></p></div></li>}</ShortList>
          <ShortList items={roomProblems} label="Rooms to check">{({ room, problems }) => <li key={room.id}>
            <div><h3>{[rooms?.hotels.find(hotel => hotel.id === room.hotelId)?.name, room.label].filter(Boolean).join(' · ')}</h3>
              <p>{problems.charAt(0).toUpperCase() + problems.slice(1)}</p></div></li>}</ShortList>
        </>}
      </section>}
      <section className="focus-card" tabIndex={-1} aria-label="Tasks">
        <div className="focus-heading"><h2>Tasks</h2><a href={href('Family Responsibilities')}>All tasks →</a></div>
        <p className={dueOpen ? 'wedding-day-count is-open' : 'wedding-day-count'}>{dueOpen ? plural(dueOpen, 'task', 'tasks') + ' due by ' + (day === today ? 'today' : showDate(day))
          + (due.some(isOverdue) ? ' · ' + due.filter(isOverdue).length + ' overdue' : '') : 'Nothing due by ' + (day === today ? 'today' : showDate(day)) + '.'}</p>
        {sectionNotice('tasks', due.map(task => task.id))}
        <ShortList items={due} label="Tasks due">{task => <li key={task.id} className={task.done ? 'is-done' : undefined}>
          <div><h3>{task.title}</h3><p><span className="focus-chip" data-task={task.done ? 'done' : isOverdue(task) ? 'overdue' : task.due === today ? 'today' : 'open'}>
            {task.done ? 'Done' : isOverdue(task) ? 'Overdue' : task.due === today ? 'Due today' : 'Due ' + showDate(task.due!)}</span>{' '}
            {!task.assignee ? 'No owner' : task.assignee === wedding.personId ? 'You' : people.find(person => person.id === task.assignee)?.name ?? 'Someone else'}</p>{rowNotice(task.id)}</div>
          {(organizer || task.assignee === wedding.personId) && <div className="task-actions"><button type="button" className="focus-secondary" disabled={locked} onClick={() => void setDone(task, !task.done)}>
            {task.done ? 'Undo' : 'Mark done'}<span className="focus-sr-only"> {task.title}</span></button></div>}
        </li>}</ShortList>
      </section>
      <section className="focus-card" aria-label="Schedule for the day">
        <div className="focus-heading"><h2>{day === today ? 'Today' : showDate(day)}</h2><a href={href(organizer ? 'Schedule Board' : 'Functions & Events')}>{organizer ? 'Schedule Board' : 'All functions'} →</a></div>
        {!events.length && <EmptyNotice>Nothing is scheduled {dayName}.</EmptyNotice>}
        <ul className="task-list" aria-label="Events">{events.map(entry => <li key={entry.id} className={entry.status.toLowerCase() === 'done' ? 'is-done' : undefined}>
          <div><h3>{entry.date === day ? entry.time : 'Since ' + entry.time} · {entry.name}</h3><p>{[entry.place || 'Venue not set', entry.owner && 'Owner: ' + entry.owner].filter(Boolean).join(' · ')}</p></div></li>)}</ul>
      </section>
      {organizer && <section className="focus-card wedding-day-contacts" tabIndex={-1} aria-label="Who to call">
        <div className="focus-heading"><h2>Who to call</h2>{vendorsHref && <a href={vendorsHref}>Vendor records →</a>}</div>
        <label className="focus-field">Find a guest, driver or contact<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
        {unavailable('contacts', 'vendors', 'pickups', 'guests')}
        {waiting('contacts', 'vendors', 'pickups', 'guests') && <LoadingNotice>Loading contacts…</LoadingNotice>}
        {drivers.length > 0 && <><h3>Drivers {dayName}</h3>
          <ShortList items={drivers} label="Drivers">{pickup => <li key={pickup.id}>
            <div><h4>{pickup.driver}</h4><p>{[pickup.date && pickup.date !== day ? 'Yesterday ' + pickup.time : pickup.time, pickupRoute(pickup), pickup.vehicle, pickup.vehicleNumber].filter(Boolean).join(' · ')}</p></div>
            <div className="task-actions">{pickup.driverPhone ? <CallLink name={pickup.driver} phone={pickup.driverPhone} /> : <small>No number saved</small>}</div></li>}</ShortList></>}
        {shownContacts.length > 0 && <><h3>Vendors and emergency contacts</h3>
          <ShortList items={shownContacts} label="Vendors and emergency contacts">{contact => <li key={contact.id}>
            <div><h4>{contact.name}</h4><p>{[contact.type, contact.service, contact.hours].filter(Boolean).join(' · ')}</p></div>
            <div className="task-actions">{contact.phone || contact.backup ? <><CallLink name={contact.name} phone={contact.phone} /><CallLink name={contact.name + ' (backup)'} phone={contact.backup} /></> : <small>No number saved</small>}</div></li>}</ShortList></>}
        {foundGuests.length > 0 && <><h3>Guests</h3>
          <ul className="task-list" aria-label="Guests">{foundGuests.slice(0, found).map(guest => <li key={guest.id}>
            <div><h4>{guest.name}</h4><p>{guest.household}</p></div>
            <div className="task-actions">{guest.phone ? <CallLink name={guest.name} phone={guest.phone} /> : <small>No number saved</small>}</div></li>)}</ul>
          {foundGuests.length > found && <p className="focus-note">Showing {found} of {foundGuests.length}. Type more of the name.</p>}</>}
        {query && ready('contacts', 'vendors', 'pickups', 'guests') && !drivers.length && !shownContacts.length && !foundGuests.length && <EmptyNotice>No one matches “{search.trim()}”.</EmptyNotice>}
        {!query && ready('contacts', 'vendors') && !keyContacts.length && <p className="focus-note">Vendors with a saved phone number appear here, and so do your <a href={href('Emergency Contacts')}>contacts</a>. There are none for this wedding yet.</p>}
      </section>}
    </div>
  </div>
}
