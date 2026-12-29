import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Guest } from './WorkspaceGuests'
import { shownDate } from './WorkspaceGuests'
import { Icon } from './Icons'

export type Arrival = { date: string; time: string; mode: string; transport: string; place?: string }
export type Passenger = { id: string; name: string; arrival: Arrival; reviewed: Arrival }
export type Pickup = {
  id: string; date: string; time: string; pickupPoint: string; dropPoint: string; vehicle: string
  vehicleNumber: string; driver: string; driverPhone?: string; ownerId: string; owner: string; status: string
  driverConfirmed: string; notes: string; revision: number; passengers: Passenger[]; needsReview: boolean
  pickupPlaceId: string; dropPlaceId: string; pickupDetail: string; dropDetail: string
}
export type ArrivalChange = {
  arrivalDate: string; arrivalTime: string; date: string; time: string; revision: number; passengers: { id: string; revision: number }[]
}

export const pickupRoute = (pickup: Pickup) => pickup.pickupPoint + ' → ' + pickup.dropPoint
// Finished and cancelled pickups no longer need an answer.
export const pickupOpen = (pickup: Pickup) => !['Completed', 'Cancelled'].includes(pickup.status)
export const driverConfirmation = (pickup: Pickup) => pickup.driverConfirmed ? 'Driver confirmed: ' + pickup.driverConfirmed
  : pickupOpen(pickup) ? 'Driver confirmed: Not recorded' : ''
const telephone = (phone: string) => 'tel:' + phone.replace(/[^+\d]/g, '')

export function CallLink({ name, phone }: { name: string; phone?: string }) {
  return phone ? <a href={telephone(phone)} aria-label={'Call ' + name + ' on ' + phone}>{phone}</a> : null
}

// WhatsApp opens the driver's chat only for a number with its country code;
// otherwise it asks who to send to, rather than guess a number.
function driverMessage(pickup: Pickup) {
  const text = ['Pickup on ' + [shownDate(pickup.date), pickup.time].filter(Boolean).join(' at '), pickupRoute(pickup),
    pickup.passengers.length + (pickup.passengers.length === 1 ? ' passenger: ' : ' passengers: ') + pickup.passengers.map(guest => guest.name).join(', '),
    [pickup.vehicle, pickup.vehicleNumber].filter(Boolean).join(' · '), 'Please reply to confirm.'].filter(Boolean).join('\n')
  const phone = pickup.driverPhone?.trim() ?? ''
  return 'https://wa.me/' + (phone.startsWith('+') ? phone.replace(/\D/g, '') : '') + '?text=' + encodeURIComponent(text)
}

const moment = (date: string, time: string) => date && time ? Date.parse(date + 'T' + time + ':00Z') : NaN

// The pickup moves by as much as the arrival has moved since the pickup was planned.
export function movedPickup(pickup: Pickup, planned: Arrival, date: string, time: string) {
  const moved = new Date(moment(pickup.date, pickup.time) + moment(date, time) - moment(planned.date, planned.time))
  if (Number.isNaN(moved.getTime())) return { date: pickup.date || date, time: pickup.time }
  const text = moved.toISOString()
  return { date: text.slice(0, 10), time: text.slice(11, 16) }
}

function ArrivalForm({ pickup, guests, busy, onSave, onCancel }: {
  pickup: Pickup; guests: Map<string, Guest>; busy: boolean; onSave: (change: ArrivalChange) => void; onCancel: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  const first = pickup.passengers[0]
  const [arrival, setArrival] = useState({ date: first.arrival.date || pickup.date, time: first.arrival.time })
  const [collect, setCollect] = useState<{ date: string; time: string }>()
  // People arriving together are moved together; anyone on another arrival is left alone.
  const [chosen, setChosen] = useState(() => pickup.passengers.filter(guest =>
    guest.arrival.date === first.arrival.date && guest.arrival.time === first.arrival.time).map(guest => guest.id))
  const [problem, setProblem] = useState('')
  const others = pickup.passengers.filter(guest => !chosen.includes(guest.id))
  const pickupAt = collect ?? movedPickup(pickup, first.reviewed, arrival.date, arrival.time)
  return <form className="focus-draft" onSubmit={(event: FormEvent) => {
    event.preventDefault()
    const passengers = chosen.flatMap(id => { const guest = guests.get(id); return guest ? [{ id, revision: guest.revision }] : [] })
    const leaving = chosen.map(id => guests.get(id)).find(guest => guest?.departureDate && guest.departureDate < arrival.date)
    if (!passengers.length) { setProblem('Choose at least one passenger.'); return }
    if (leaving) { setProblem(leaving.name + ' has a departure date before this arrival. Change it in the Guest List first.'); return }
    setProblem('')
    onSave({ arrivalDate: arrival.date, arrivalTime: arrival.time, date: pickupAt.date, time: pickupAt.time, revision: pickup.revision, passengers })
  }}>
    <h4 ref={heading} tabIndex={-1}>Change the arrival</h4>
    <fieldset className="workspace-fields" disabled={busy}>
      <div className="focus-form-grid">
        <label className="focus-field">New arrival date<input type="date" required value={arrival.date} onChange={event => setArrival({ ...arrival, date: event.target.value })} /></label>
        <label className="focus-field">New arrival time<input type="time" required value={arrival.time} onChange={event => setArrival({ ...arrival, time: event.target.value })} /></label>
        <label className="focus-field">Pickup date<input type="date" required value={pickupAt.date} onChange={event => setCollect({ ...pickupAt, date: event.target.value })} /></label>
        <label className="focus-field">Pickup time<input type="time" required value={pickupAt.time} onChange={event => setCollect({ ...pickupAt, time: event.target.value })} /></label>
      </div>
      {pickup.passengers.length > 1 && <fieldset className="pickup-arrivals"><legend>Who is affected?</legend>
        {pickup.passengers.map(guest => <label key={guest.id}><input type="checkbox" checked={chosen.includes(guest.id)}
          onChange={event => setChosen(event.target.checked ? [...chosen, guest.id] : chosen.filter(id => id !== guest.id))} /> {guest.name}
          <small>{[shownDate(guest.arrival.date), guest.arrival.time].filter(Boolean).join(' · ') || 'Arrival not recorded'}</small></label>)}
      </fieldset>}
      {others.length > 0 && (pickupAt.date !== pickup.date || pickupAt.time !== pickup.time) && <p className="pickup-others" role="status">{others.map(guest => guest.name).join(', ')} will
        also be collected at the new time. If that’s too long a wait, give them a separate pickup.</p>}
      <p className="focus-note">This updates the Guest List and this pickup together. If the pickup time changes, the driver needs to confirm again.</p>
      {problem && <p role="alert">{problem}</p>}
      <div className="focus-actions"><button><Icon name="check" />{busy ? 'Saving…' : 'Save new time'}</button>
        <button type="button" className="focus-secondary" onClick={onCancel}>Cancel</button></div>
    </fieldset>
  </form>
}

export function PickupCard({ pickup, guests, today, disabled, busy, notice, directions, changes, onProgress, onArrival, onEdit }: {
  pickup: Pickup; guests: Map<string, Guest>; today: string; disabled: boolean; busy: boolean; notice: ReactNode; directions: ReactNode; changes: ReactNode
  onProgress: (change: { driverConfirmed?: string; status?: string }) => void
  onArrival: (change: ArrivalChange) => Promise<boolean>
  onEdit: (trigger: HTMLButtonElement) => void
}) {
  const [moving, setMoving] = useState(false)
  const open = pickupOpen(pickup)
  const count = pickup.passengers.length
  // A ride on the day someone leaves isn't about their arrival, so only its own time can change, in Edit pickup.
  const leaving = pickup.passengers.some(guest => pickup.date && guests.get(guest.id)?.departureDate === pickup.date && guest.arrival.date !== pickup.date)
  const confirmation = driverConfirmation(pickup)
  const about = <span className="focus-sr-only"> for {pickupRoute(pickup)}</span>
  return <article className="focus-card pickup-card">
    <div className="focus-heading"><h3>{pickupRoute(pickup)}</h3>
      <span className={pickup.needsReview ? 'focus-chip pickup-review' : 'focus-chip'}>{pickup.needsReview ? 'Needs review' : pickup.status || 'Status not set'}</span></div>
    <dl className="focus-record-details guest-arrangements">
      <div><dt>When</dt><dd>{[shownDate(pickup.date), pickup.time].filter(Boolean).join(' · ') || 'Not recorded'}</dd></div>
      <div><dt>Driver</dt><dd><span>{pickup.driver || 'Not assigned'}</span>
        <CallLink name={pickup.driver || 'the driver'} phone={pickup.driverPhone} />
        {confirmation && <small className={open && pickup.driverConfirmed !== 'Yes' ? 'pickup-unconfirmed' : undefined}>{confirmation}</small>}</dd></div>
      {(pickup.vehicle || pickup.vehicleNumber) && <div><dt>Vehicle</dt><dd>{[pickup.vehicle, pickup.vehicleNumber].filter(Boolean).join(' · ')}</dd></div>}
      {pickup.owner && <div><dt>Owner</dt><dd>{pickup.owner}</dd></div>}
      <div><dt>{count} {count === 1 ? 'passenger' : 'passengers'}</dt><dd>{pickup.passengers.map(guest => <span key={guest.id}>{guest.name}
        {guests.get(guest.id)?.phone && <> · <CallLink name={guest.name} phone={guests.get(guest.id)?.phone} /></>}</span>)}</dd></div>
      {pickup.notes && <div><dt>Notes</dt><dd>{pickup.notes}</dd></div>}
    </dl>
    {directions}
    {pickup.needsReview && changes}
    {notice}
    {moving ? <ArrivalForm pickup={pickup} guests={guests} busy={busy} onCancel={() => setMoving(false)}
      onSave={change => void onArrival(change).then(saved => { if (saved) setMoving(false) })} />
      : <div className="focus-actions">
        {open && pickup.driverConfirmed !== 'Yes' && <button type="button" disabled={disabled} onClick={() => onProgress({ driverConfirmed: 'Yes' })}>Driver confirmed{about}</button>}
        {open && <a className="focus-secondary" href={driverMessage(pickup)} target="_blank" rel="noreferrer">WhatsApp details{about}</a>}
        {open && count > 0 && !leaving && <button type="button" className="focus-secondary" disabled={disabled} onClick={() => setMoving(true)}>Late or changed{about}</button>}
        {open && pickup.date && pickup.date <= today && <button type="button" className="focus-secondary" disabled={disabled} onClick={() => onProgress({ status: 'Completed' })}>Mark completed{about}</button>}
        <button type="button" className="focus-secondary" disabled={disabled} onClick={event => onEdit(event.currentTarget)}>{pickup.needsReview ? 'Review pickup' : 'Edit pickup'}{about}</button>
      </div>}
  </article>
}
