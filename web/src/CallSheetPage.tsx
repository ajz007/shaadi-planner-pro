import { useEffect, useState } from 'react'
import { AgencyMark } from './AgencyBrand'
import type { AgencyBrand } from './AgencyBrand'
import { arrivesDayBefore } from './callSheetDay'
import { whatsappDigits } from './GuestSearch'
import './call-sheet.css'

type CallSheet = {
  wedding: string; date: string; timeZone: string; vendor: string; category: string; agency: AgencyBrand
  contactName: string; contactPhone: string; notes: string; updatedAt: string
  events: { name: string; startsAt: string; arrive: string; venue: string; address: string; mapUrl: string }[]
  activities: { date: string; time: string; location: string; activity: string; duration: string }[]
}
type Item = { key: string; time: string; name: string; place: string; address: string; map: string; note: string }

// Kept apart from the planner's own helpers, so a vendor's phone loads this page alone.
const localTime = (startsAt: string, timeZone: string) => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone }).format(new Date(startsAt)).split(' ')
const formatDay = (day: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'))
const dayBefore = (day: string) => new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
const clock = (time: string) => new Intl.DateTimeFormat('en-IN', { timeStyle: 'short', timeZone: 'UTC' }).format(new Date('2000-01-01T' + time + ':00Z'))

// What one vendor sees from their link: where to be, when, and who to ask for.
export function CallSheetPage({ token }: { token: string }) {
  const [sheet, setSheet] = useState<CallSheet>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/call-sheet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ token }), signal: controller.signal })
      .then(response => {
        if (response.status === 404) throw new Error('This call sheet has expired or is no longer shared. Ask the organizer for a new link.')
        if (!response.ok) throw new Error('This call sheet can’t be opened right now. Try again in a minute.')
        return response.json() as Promise<CallSheet>
      })
      .then(result => { if (!controller.signal.aborted) setSheet(result) })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof TypeError ? 'You seem to be offline. Connect and open the link again.' : failure.message) })
    return () => controller.abort()
  }, [token])
  if (!sheet) return <main className="call-sheet"><h1>Call sheet</h1>{error ? <p role="alert">{error}</p> : <p role="status">Opening the call sheet…</p>}</main>

  const days = new Map<string, Item[]>()
  const add = (day: string, item: Item) => days.set(day, [...days.get(day) ?? [], item])
  sheet.events.forEach((event, index) => {
    const [day, time] = localTime(event.startsAt, sheet.timeZone)
    const where = { place: event.venue, address: event.address, map: event.mapUrl, note: '' }
    if (event.arrive) add(arrivesDayBefore(time, event.arrive) ? dayBefore(day) : day, { ...where, key: 'arrive-' + index, time: event.arrive, name: 'Arrive for ' + event.name })
    add(day, { ...where, key: 'event-' + index, time, name: event.name + ' starts' })
  })
  sheet.activities.forEach((activity, index) => add(activity.date, { key: 'activity-' + index, time: activity.time, name: activity.activity,
    place: activity.location, address: '', map: '', note: activity.duration }))
  const digits = whatsappDigits(sheet.contactPhone)
  return <main className="call-sheet">
    <header>
      {sheet.agency.name && <AgencyMark brand={sheet.agency} />}
      <p className="call-sheet-label">Call sheet</p>
      <h1>{sheet.vendor}</h1>
      <p>{sheet.category && sheet.category + ' · '}{sheet.wedding}</p>
    </header>
    {(sheet.contactName || sheet.contactPhone) && <section aria-label="On the day, call"><h2>On the day, call</h2>
      <p>{sheet.contactName && <strong>{sheet.contactName}</strong>} {sheet.contactPhone && <a href={'tel:' + sheet.contactPhone.replace(/[^+\d]/g, '')} aria-label={'Call ' + (sheet.contactName || 'the organizer') + ' on ' + sheet.contactPhone}>{sheet.contactPhone}</a>}
        {digits && <> · <a href={'https://wa.me/' + digits} target="_blank" rel="noreferrer">WhatsApp</a></>}</p></section>}
    {sheet.notes && <section aria-label="Notes"><h2>Notes</h2><p className="call-sheet-notes">{sheet.notes}</p></section>}
    {days.size === 0 && <p>No times have been added yet. The organizer can add them, and they will show here.</p>}
    {[...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, items]) => <section key={day} aria-label={formatDay(day)}><h2>{formatDay(day)}</h2>
      <ul>{items.sort((a, b) => a.time.localeCompare(b.time)).map(item => <li key={item.key}>
        <span className="call-sheet-time">{clock(item.time)}</span>
        <div><strong>{item.name}</strong>
          {item.note && <p>{item.note}</p>}
          {item.place && <p>{item.place}</p>}
          {item.address && <p>{item.address}</p>}
          {item.map && <p><a href={item.map} target="_blank" rel="noreferrer">Open map</a></p>}</div>
      </li>)}</ul></section>)}
    <footer><p>This page always shows the latest plan. Check it again before you set out.</p>
      <button type="button" onClick={() => window.print()}>Print</button></footer>
  </main>
}
