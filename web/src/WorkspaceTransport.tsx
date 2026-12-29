import { arrivalCoverage } from './WeddingLogistics'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PrintSection } from './PlanActions'
import { VoiceField, VoiceNotice } from './VoiceField'
import type { Guest } from './WorkspaceGuests'
import { arrivalBy, arrivalPlaces, guestLabels, localDay, shownDate } from './WorkspaceGuests'
import { useEditorFocus } from './useEditorFocus'
import { useWorkspaceData } from './WorkspaceData'
import { PlaceDetails } from './WorkspacePlanning'
import type { Place } from './WorkspacePlanning'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { CallLink, PickupCard, driverConfirmation, pickupOpen, pickupRoute } from './PickupCard'
import type { Arrival, Pickup } from './PickupCard'
import { Icon } from './Icons'
import { closeMenu, PageAction, PageMenu } from './WeddingHeader'

type Editor = { pickup?: Pickup; guestIds: string[]; date: string; time: string; point?: string; placeId?: string }
const statusOptions = ['Planned', 'Pending', 'Confirmed', 'Completed', 'Cancelled']
const fields = [
  ['date', 'Pickup date', 'date'], ['time', 'Pickup time', 'time'], ['pickupPoint', 'Pickup point', 'text'],
  ['dropPoint', 'Drop-off point', 'text'], ['vehicle', 'Vehicle', 'text'], ['vehicleNumber', 'Vehicle number', 'text'],
  ['driver', 'Driver', 'text'], ['driverPhone', 'Driver’s phone', 'tel'], ['notes', 'Notes', 'text'],
] as const
const arrivalLabels: Record<keyof Arrival, string> = {
  date: 'Arrival date', time: 'Arrival time', mode: 'Arrival mode', transport: 'Transport required', place: 'Arrival station or airport',
}

const groupArrival = (guest: Guest) => [shownDate(guest.arrivalDate), guest.arrivalTime, arrivalBy(guest)].filter(Boolean).join(' · ') || 'Arrival not recorded'
const displayChange = (field: keyof Arrival, value = '') => value ? (field === 'date' ? shownDate(value) : value) : 'Not recorded'
const vehicleDetails = (pickup: Pickup) => [pickup.vehicle, pickup.vehicleNumber, pickup.driver].filter(Boolean).join(' · ')
const guestCount = (count: number) => count + (count === 1 ? ' guest' : ' guests')
const maxPassengers = 100
const byPickupTime = (a: Pickup, b: Pickup) => (a.date || '9999').localeCompare(b.date || '9999') ||
  (a.time || '99').localeCompare(b.time || '99') || pickupRoute(a).localeCompare(pickupRoute(b))

export function WorkspaceTransport({ wedding, people, workbookView, places, placesHref }: {
  wedding: { id: string; name: string; timeZone: string }; people: { id: string; name: string }[]; workbookView: boolean
  places: Place[]; placesHref: string
}) {
  const { preview, request } = useWorkspaceData()
  const [data, setData] = useState<{ guests: Guest[]; pickups: Pickup[] }>()
  // Until a date is chosen, today is shown when it has pickups or arrivals to collect.
  const [chosenDate, setDate] = useState<string>()
  const [sortBy, setSortBy] = useState('date')
  const [view, setView] = useState<'' | 'unassigned' | 'unconfirmed' | 'review'>('')
  const [editor, setEditor] = useState<Editor>()
  const [editorKey, setEditorKey] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // The pickup the last quick change was for, so its result shows on that card.
  const [noticeAt, setNoticeAt] = useState('')
  const [guestQuery, setGuestQuery] = useState('')
  const [passengerLabel, setPassengerLabel] = useState('')
  // Guests ticked to share one pickup, and the arrival place those shown are narrowed to.
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [arrivingAt, setArrivingAt] = useState<string>()
  const [assignTo, setAssignTo] = useState('')
  const [placing, setPlacing] = useState(false)
  const base = '/weddings/' + wedding.id
  const today = localDay(wedding.timeZone)
  const { heading, returnTarget, fallback } = useEditorFocus(editor ? editorKey : undefined, busy)

  async function load(signal?: AbortSignal) {
    const [guests, pickups] = await Promise.all([
      request<Guest[]>(base + '/guests', undefined, signal),
      request<Pickup[]>(base + '/transportation', undefined, signal),
    ])
    setData({ guests, pickups })
  }

  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [base, request, attempt])

  const guests = data?.guests ?? []
  const pickups = data?.pickups ?? []
  const dates = [...new Set([...guests.map(guest => guest.arrivalDate), ...pickups.map(pickup => pickup.date)].filter(Boolean))].sort()
  const { missing: needsPickup, review } = arrivalCoverage(guests, pickups)
  const date = chosenDate ?? (needsPickup.some(guest => guest.arrivalDate === today) || pickups.some(pickup => pickup.date === today) ? today : '')
  const onDate = pickups.filter(pickup => !date || (pickup.date || 'missing') === date)
  const unconfirmed = (pickup: Pickup) => pickupOpen(pickup) && pickup.driverConfirmed !== 'Yes'
  const visible = onDate.filter(pickup => view === 'review' ? pickup.needsReview : view !== 'unconfirmed' || unconfirmed(pickup))
    .sort((a, b) => {
      if (sortBy === 'review') return Number(b.needsReview) - Number(a.needsReview) || byPickupTime(a, b)
      if (sortBy === 'route') return pickupRoute(a).localeCompare(pickupRoute(b)) || byPickupTime(a, b)
      return byPickupTime(a, b)
    })
  const uncertain = review.filter(guest => !date || guest.arrivalDate === date)
  const pending = needsPickup.filter(guest => !date || (guest.arrivalDate || 'missing') === date)
  const summary = ([['', 'Pickups', onDate.length], ['unassigned', pending.length === 1 ? 'Guest needs a pickup' : 'Guests need a pickup', pending.length],
    ['unconfirmed', 'Driver not confirmed', onDate.filter(unconfirmed).length], ['review', 'Arrival changed', onDate.filter(pickup => pickup.needsReview).length]] as const)
    .filter(([value, , count]) => !value || count > 0 || value === view)
  const pendingPlaces = arrivalPlaces(pending)
  const narrowed = arrivingAt !== undefined && pending.some(guest => (guest.arrivalPlace ?? '') === arrivingAt) ? arrivingAt : undefined
  const listed = pending.filter(guest => narrowed === undefined || (guest.arrivalPlace ?? '') === narrowed)
  const chosen = listed.filter(guest => ticked.has(guest.id))
  const openPickups = pickups.filter(pickupOpen).sort(byPickupTime)
  const target = openPickups.find(pickup => pickup.id === assignTo)
  const groups = new Map<string, Guest[]>()
  for (const guest of listed) {
    const key = JSON.stringify([guest.arrivalDate, guest.household || guest.id])
    const group = groups.get(key) ?? []
    group.push(guest)
    groups.set(key, group)
  }
  const waiting = [...groups.values()].sort((a, b) => (a[0].arrivalDate || '9999').localeCompare(b[0].arrivalDate || '9999'))
  const tick = (ids: string[], on: boolean) => setTicked(current => {
    const next = new Set(current)
    for (const id of ids) if (on) next.add(id); else next.delete(id)
    return next
  })
  const changes = (pickup: Pickup) => pickup.status === 'Cancelled' ? [] : pickup.passengers.flatMap(passenger =>
    (Object.keys(arrivalLabels) as (keyof Arrival)[]).flatMap(field => (passenger.arrival[field] ?? '') === (passenger.reviewed[field] ?? '') ? [] : [{
      key: passenger.id + ':' + field, name: passenger.name, label: arrivalLabels[field],
      from: displayChange(field, passenger.reviewed[field]), to: displayChange(field, passenger.arrival[field]),
    }]))

  function open(next: Editor, trigger: HTMLButtonElement) {
    returnTarget.current = trigger
    setEditorKey(current => current + 1)
    setEditor(next); setGuestQuery(''); setPassengerLabel(''); setPlacing(false); setError(''); setFeedback(''); setNoticeAt('')
  }

  // One pickup for these guests: what they share is filled in, the rest is left to choose.
  function assign(group: Guest[], trigger: HTMLButtonElement) {
    const shared = (field: 'arrivalDate' | 'arrivalTime') => group.every(guest => guest[field] === group[0][field]) ? group[0][field] : ''
    const from = new Map(arrivalPlaces(group).map(place => [place.toLowerCase(), place]))
    const point = from.size === 1 ? [...from.values()][0] : ''
    const placeId = point && places.find(place => place.name.trim().toLowerCase() === point.toLowerCase())?.id
    open({ guestIds: group.map(guest => guest.id), date: shared('arrivalDate'), time: shared('arrivalTime'),
      point: placeId ? '' : point, placeId: placeId || '' }, trigger)
  }

  async function setArrivalPlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = String(new FormData(event.currentTarget).get('arrivalPlace')).trim()
    if (!value || !chosen.length) return
    setBusy(true); setNoticeAt('waiting'); setError(''); setFeedback('')
    try {
      await request(base + '/guests/bulk', { field: 'arrivalPlace', value, blanksOnly: false, guests: chosen.map(({ id, revision }) => ({ id, revision })) })
      // The guests stay ticked, ready to be given a pickup from there.
      setPlacing(false); setArrivingAt(undefined)
      setFeedback(value + ' saved for ' + guestCount(chosen.length) + '.')
      await load().catch(() => setError('The place was saved. Refresh to see the latest plan.'))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the place.')
    } finally {
      setBusy(false)
    }
  }

  // A change made on a pickup's card, without opening its form.
  async function quickSave(pickup: Pickup, action: 'progress' | 'arrival', body: object, done: string) {
    setBusy(true); setNoticeAt(pickup.id); setError(''); setFeedback('')
    try {
      await request(base + '/transportation/' + pickup.id + '/' + action, body)
      setFeedback(done)
      await load().catch(() => setError('The change was saved. Refresh to see the latest plan.'))
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the change.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !data) return
    const raw = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value).trim()]))
    if ((!raw.pickupPoint && !raw.pickupPlaceId) || (!raw.dropPoint && !raw.dropPlaceId)) {
      setError('Choose a saved place or enter a pickup and drop-off point.')
      return
    }
    const passengers = editor.guestIds.flatMap(id => {
      const guest = guests.find(guest => guest.id === id)
      return guest ? [{ id, revision: guest.revision }] : []
    })
    if (!passengers.length) { setError('Select at least one passenger.'); return }
    setBusy(true); setError('')
    try {
      await request(base + '/transportation' + (editor.pickup ? '/' + editor.pickup.id : ''), {
        ...raw, passengers, revision: editor.pickup?.revision ?? 0,
      })
      setEditor(undefined); setTicked(new Set()); setAssignTo(''); setFeedback('Pickup saved.')
      await load().catch(() => setError('Pickup saved. Refresh to see the latest plan.'))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the pickup.')
    } finally {
      setBusy(false)
    }
  }

  function editPickup(pickup: Pickup, trigger: HTMLButtonElement) {
    open({ pickup, guestIds: pickup.passengers.map(guest => guest.id), date: pickup.date, time: pickup.time }, trigger)
  }

  const byGuest = new Map(guests.map(guest => [guest.id, guest]))
  const showWaiting = view === 'unassigned' || (!view && pending.length > 0)
  const noticeOnCard = (noticeAt === 'waiting' && showWaiting) || (!workbookView && view !== 'unassigned' && visible.some(pickup => pickup.id === noticeAt))
  const notices = <><SavedNotice>{feedback}</SavedNotice><ErrorNotice onRetry={data ? undefined : retry}>{error}</ErrorNotice></>
  const printable = visible.filter(pickup => pickup.status !== 'Cancelled')
  const placeFor = (id: string) => places.find(place => place.id === id)
  const routePlaces = (pickup: Pickup) => [
    { label: 'Pickup', place: placeFor(pickup.pickupPlaceId) }, { label: 'Drop-off', place: placeFor(pickup.dropPlaceId) },
  ]
  const routeDetails = (pickup: Pickup) => routePlaces(pickup).map(({ label, place }) => place &&
    <details key={label}><summary>{label} directions</summary><PlaceDetails place={place} /></details>)
  const selectedGuests = editor ? guests.filter(guest => editor.guestIds.includes(guest.id)) : []
  const selectedPlaces = arrivalPlaces(selectedGuests)
  const query = guestQuery.trim().toLowerCase()
  const labels = guestLabels(guests)
  const listedGuests = guests.filter(guest => (!passengerLabel || guest.labels?.includes(passengerLabel)) &&
    (!query || (guest.name + ' ' + guest.household + ' ' + (guest.arrivalPlace ?? '')).toLowerCase().includes(query)))
  const allListedSelected = listedGuests.every(guest => editor?.guestIds.includes(guest.id))
  const selectedWithMatches = new Set([...(editor?.guestIds ?? []), ...listedGuests.map(guest => guest.id)])
  const current = editor?.pickup
  const pickupChanges = (pickup: Pickup) => <ul>{changes(pickup).map(change =>
    <li key={change.key}>{change.name} · {change.label}: {change.from} → {change.to}</li>)}</ul>

  const savedPlace = (field: string, label: string, value?: string) => <label className="focus-field">{label}<select name={field} defaultValue={value}>
    <option value="">Enter a point instead</option>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
  </select></label>
  const pickupField = (name: typeof fields[number][0]) => {
    const [field, label, type] = fields.find(([field]) => field === name)!
    return type === 'text'
      ? <VoiceField name={field} label={label} multiline={field === 'notes'}
        defaultValue={field === 'pickupPoint' ? (current ? current.pickupDetail : editor?.point) : field === 'dropPoint' ? current?.dropDetail : current?.[field]} />
      : <label className="focus-field">{label}
        <input name={field} type={type} required={type !== 'tel'} maxLength={type === 'tel' ? 40 : undefined}
          defaultValue={field === 'date' ? editor?.date : field === 'time' ? editor?.time : current?.driverPhone ?? ''} /></label>
  }
  return <>
    <section className="focus-card">
      <div className="focus-heading"><div><h2 className="workspace-section-title" ref={fallback} tabIndex={-1}>Transportation</h2><p>Assign arrivals to pickups and share the saved plan.</p></div>
        <div className="focus-actions">
          <PageAction><button disabled={!data || busy || preview}
            onClick={event => open({ guestIds: [], date: date === 'missing' ? '' : date, time: '' }, event.currentTarget)}><Icon name="add" />Add pickup</button></PageAction>
          <PageMenu>
              <button type="button" className="focus-secondary" disabled={busy} onClick={event => {
                closeMenu(event.currentTarget)?.focus()
                setEditor(undefined); setError(''); setFeedback(''); setNoticeAt('')
                void load().catch(error => setError(error.message))
              }}><Icon name="refresh" />Refresh transportation</button>
              {data && <button type="button" className="focus-secondary" onClick={event => { closeMenu(event.currentTarget)?.focus(); window.print() }}><Icon name="print" />Print pickup plan</button>}
          </PageMenu>
          {data && <PrintSection title="Pickup plan" weddingName={wedding.name} button={false}
            filters={(date === 'missing' ? 'Date not recorded' : date ? shownDate(date) : 'All pickup dates') + (view === 'review' ? ' · Arrival changed only' : view === 'unconfirmed' ? ' · Driver not confirmed only' : '')}
            columns={['Date', 'Time', 'Route', 'Addresses', 'Passengers', 'Vehicle / driver', 'Owner', 'Status']}
            records={printable.map(pickup => [shownDate(pickup.date), pickup.time, pickupRoute(pickup),
              routePlaces(pickup).filter(({ place }) => place).map(({ label, place }) => label + ' ' + place?.address).join(' · '),
              pickup.passengers.map(passenger => passenger.name).join(', '), [vehicleDetails(pickup), pickup.driverPhone].filter(Boolean).join(' · '),
              pickup.owner, pickup.needsReview ? 'Needs review' : pickup.status])} />}
        </div>
      </div>
      {data && <div className="guest-summary" role="group" aria-label="Pickups to check">
        {summary.map(([value, label, count]) => <button type="button" className="focus-secondary" key={value} aria-pressed={view === value}
          onClick={() => setView(value)}><strong>{count}</strong> {label}</button>)}
      </div>}
      <div className="focus-filters transport-filters">
      <label className="focus-field">Pickup and arrival date<select aria-label="Pickup and arrival date" value={date} onChange={event => setDate(event.target.value)}>
        <option value="">All dates</option><option value={today}>Today · {shownDate(today)}</option>
        {dates.filter(value => value !== today).map(value => <option key={value} value={value}>{shownDate(value)}</option>)}
        <option value="missing">Date not recorded</option>
      </select></label>
      <label className="focus-field">Sort by<select aria-label="Sort by" value={sortBy} onChange={event => setSortBy(event.target.value)}>
        <option value="date">Pickup date and time</option><option value="review">Needs review first</option><option value="route">Route</option>
      </select></label>
      {data && <div className="filter-summary">
        <p role="status">{visible.length} of {pickups.length} pickups{date && date !== 'missing' && ' · ' + (date === today ? 'Today' : shownDate(date))}</p>
        <button className="focus-secondary" disabled={!date && !view} onClick={() => { setDate(''); setView('') }}>Clear filters</button>
      </div>}
      </div>
      {!noticeOnCard && notices}
      {!data && !error && <LoadingNotice>Loading transportation…</LoadingNotice>}
    </section>
    {editor && <form key={editorKey} className="focus-card transport-panel" onSubmit={event => void save(event)}>
      <h2 ref={heading} tabIndex={-1}>{current ? (current.needsReview ? 'Review pickup' : 'Edit pickup') : 'Add pickup'}</h2>
      {current?.needsReview && <><p>Compare these changes with the pickup time. Saving confirms you reviewed the selected passengers’ latest details.</p>
        <ul>{changes(current).map(change => <li key={change.key}>{change.name} · {change.label}: {change.from} → {change.to}</li>)}</ul></>}
      <fieldset className="workspace-fields" disabled={busy}>
        <h3>Passengers · {editor.guestIds.length} selected</h3>
        {selectedGuests.length > 0 && <p>{selectedGuests.map(guest => guest.name + ' (' + groupArrival(guest) + ')').join(' · ')}</p>}
        <VoiceField label="Find passengers" value={guestQuery} onValueChange={setGuestQuery} search />
        {!!labels.length && <label className="focus-field">Passenger label
          <select value={passengerLabel} onChange={event => setPassengerLabel(event.target.value)}>
            <option value="">Any label</option>{labels.map(label => <option key={label}>{label}</option>)}
          </select>
        </label>}
        {passengerLabel && <div className="focus-actions">
          <button type="button" className="focus-secondary" disabled={allListedSelected || selectedWithMatches.size > maxPassengers}
            onClick={() => setEditor({ ...editor, guestIds: [...selectedWithMatches] })}>Select matching passengers ({listedGuests.length})</button>
          {selectedWithMatches.size > maxPassengers && <p>Choose up to {maxPassengers} passengers per pickup.</p>}
        </div>}
        <div className="transport-passengers">
          {listedGuests.map(guest => <label className="focus-item" key={guest.id}>
            <span>{guest.name}<small>{guest.household && guest.household + ' · '}{groupArrival(guest)}</small></span>
            <input type="checkbox" checked={editor.guestIds.includes(guest.id)} onChange={event => setEditor({
              ...editor, guestIds: event.target.checked ? [...editor.guestIds, guest.id] : editor.guestIds.filter(id => id !== guest.id),
            })} />
          </label>)}
          {!listedGuests.length && <p>No passengers match these filters.</p>}
        </div>
        <h3>Pickup</h3>
        {selectedPlaces.length > 1 && <p className="pickup-others">These guests arrive at different places: {selectedPlaces.map(place =>
          place + ' (' + selectedGuests.filter(guest => guest.arrivalPlace === place).length + ')').join(', ')}.</p>}
        <div className="focus-form-grid">
          {pickupField('date')}
          {pickupField('time')}
          {savedPlace('pickupPlaceId', 'Saved pickup place', current ? current.pickupPlaceId : editor.placeId)}
          {pickupField('pickupPoint')}
          {savedPlace('dropPlaceId', 'Saved drop-off place', current?.dropPlaceId)}
          {pickupField('dropPoint')}
        </div>
        <p><a href={placesHref}>Manage saved places</a></p>
        <h3>Vehicle and driver</h3>
        <div className="focus-form-grid">
          {pickupField('vehicle')}
          {pickupField('vehicleNumber')}
          {pickupField('driver')}
          {pickupField('driverPhone')}
          <label className="focus-field">Driver confirmed<select name="driverConfirmed" defaultValue={current?.driverConfirmed ?? ''}>
            <option value="">Not recorded</option><option>Yes</option><option>No</option>
          </select></label>
          <label className="focus-field">Pickup status<select name="status" defaultValue={statusOptions.includes(current?.status ?? '') ? current?.status : 'Planned'}>
            {statusOptions.map(status => <option key={status}>{status}</option>)}
          </select></label>
          <label className="focus-field">Pickup owner<select name="ownerId" defaultValue={current?.ownerId ?? ''}>
            <option value="">{current?.owner && !current.ownerId ? 'Keep ' + current.owner : 'Unassigned'}</option>
            {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <details className="guest-more" open={!!current?.notes}>
            <summary>More details</summary>
            {pickupField('notes')}
          </details>
        </div>
        <VoiceNotice />
        <div className="focus-actions"><button disabled={busy}><Icon name="check" />{busy ? 'Saving…' : current?.needsReview ? 'Save and mark reviewed' : 'Save pickup'}</button>
          <button type="button" className="focus-secondary" onClick={() => { setEditor(undefined); setError('') }}>Cancel</button></div>
      </fieldset>
      <ErrorNotice>{error}</ErrorNotice>
    </form>}
    {!!uncertain.length && <section className="focus-card transport-panel">
      <h2>Arrivals to verify</h2>
      <p>These guests have a ride on their departure day. Check whether it also covers arrival.</p>
      <ul>{uncertain.map(guest => <li key={guest.id}>{guest.name} {groupArrival(guest)}</li>)}</ul>
    </section>}
    {data && showWaiting && <section className="focus-card transport-panel">
      <h2>Guests who need a pickup</h2>
      {!waiting.length ? <EmptyNotice>{uncertain.length ? 'Check the arrivals listed above.' : 'Everyone in this selection who needs transport has a pickup.'}</EmptyNotice> : <>
        <p>Tick everyone who can travel together, from any family, then give them one pickup.</p>
        {pendingPlaces.length > 0 && <label className="focus-field pickup-from">Arriving at<select value={narrowed ?? 'any'}
          onChange={event => setArrivingAt(event.target.value === 'any' ? undefined : event.target.value)}>
          <option value="any">Any place ({pending.length})</option>
          {[...pendingPlaces, ''].map(place => ({ place, count: pending.filter(guest => (guest.arrivalPlace ?? '') === place).length })).filter(({ count }) => count > 0)
            .map(({ place, count }) => <option key={place} value={place}>{place || 'Not recorded'} ({count})</option>)}
        </select></label>}
        <div className="guest-selection-bar">
          <strong role="status">{chosen.length ? guestCount(chosen.length) + ' ticked' : 'Tick the guests to pick up'}</strong>
          <div className="focus-actions">
            {chosen.length < listed.length && <button type="button" className="focus-secondary" disabled={busy}
              onClick={() => tick(listed.map(guest => guest.id), true)}>Tick all {listed.length}</button>}
            {chosen.length > 0 && <>
              <button type="button" className="focus-secondary" disabled={busy} onClick={() => { setTicked(new Set()); setPlacing(false) }}>Untick all</button>
              <button type="button" className="focus-secondary" disabled={busy || preview} aria-expanded={placing} onClick={() => setPlacing(value => !value)}>Set station or airport</button>
              {openPickups.length > 0 && <select className="pickup-target" aria-label="Which pickup" value={target?.id ?? ''} disabled={busy} onChange={event => setAssignTo(event.target.value)}>
                <option value="">New pickup</option>
                {openPickups.map(pickup => <option key={pickup.id} value={pickup.id}>{[shownDate(pickup.date), pickup.time, pickupRoute(pickup)].filter(Boolean).join(' · ')}</option>)}
              </select>}
              <button type="button" disabled={busy || preview || chosen.length + (target?.passengers.length ?? 0) > maxPassengers}
                onClick={event => target ? open({ pickup: target, date: target.date, time: target.time,
                  guestIds: [...new Set([...target.passengers.map(guest => guest.id), ...chosen.map(guest => guest.id)])] }, event.currentTarget)
                  : assign(chosen, event.currentTarget)}>{target ? 'Add ' + guestCount(chosen.length) : 'Assign pickup to ' + guestCount(chosen.length)}</button>
            </>}
          </div>
          {chosen.length + (target?.passengers.length ?? 0) > maxPassengers && <p>A pickup can have up to {maxPassengers} passengers.</p>}
          {placing && chosen.length > 0 && <form className="pickup-place" onSubmit={event => void setArrivalPlace(event)}>
            <label className="focus-field">Where do they get off?<input name="arrivalPlace" required maxLength={120} autoFocus autoComplete="off" disabled={busy}
              placeholder="e.g. Pune Junction" list="pickup-arrival-places" /></label>
            <datalist id="pickup-arrival-places">{[...new Set([...arrivalPlaces(guests), ...places.map(place => place.name)])].map(place => <option key={place} value={place} />)}</datalist>
            <div className="focus-actions"><button disabled={busy}><Icon name="check" />{busy ? 'Saving…' : 'Save for ' + guestCount(chosen.length)}</button>
              <button type="button" className="focus-secondary" disabled={busy} onClick={() => setPlacing(false)}>Cancel</button></div>
          </form>}
        </div>
        {noticeAt === 'waiting' && notices}
        <div className="focus-record-grid">
          {waiting.map(group => {
            const name = group[0].household || group[0].name
            return <article className="focus-card" key={group[0].id}>
              <div className="guest-card-heading"><h3>{name}</h3>
                {group.length > 1 && <label className="guest-select"><input type="checkbox" aria-label={'Tick everyone in ' + name} disabled={busy}
                  checked={group.every(guest => ticked.has(guest.id))} onChange={event => tick(group.map(guest => guest.id), event.target.checked)} /></label>}</div>
              <p>{shownDate(group[0].arrivalDate) || 'Arrival date not recorded'}</p>
              <div className="pickup-arrivals">{group.map(guest => <label key={guest.id}><input type="checkbox" checked={ticked.has(guest.id)} disabled={busy}
                onChange={event => tick([guest.id], event.target.checked)} /> <span>{guest.name}
                <small>{[guest.arrivalTime || 'Time not recorded', arrivalBy(guest)].filter(Boolean).join(' · ')}</small></span></label>)}</div>
              <button className="focus-secondary" disabled={busy || preview} onClick={event => assign(group, event.currentTarget)}>Assign pickup</button>
            </article>
          })}</div>
      </>}
    </section>}
    {data && view !== 'unassigned' && <section className="focus-card transport-panel">
      <h2>Pickups</h2>
      {!visible.length && <EmptyNotice>{pickups.length ? 'No pickups for this selection.' : 'No pickups yet.'}</EmptyNotice>}
      {workbookView && visible.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Transportation table">
        <table className="imported-records workspace-sheet"><thead><tr>{['Route', 'Date and time', 'Passengers', 'Vehicle / driver', 'Owner', 'Status', 'Action'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{visible.map(pickup => <tr key={pickup.id}>
            <th scope="row">{pickupRoute(pickup)}{routeDetails(pickup)}</th><td>{shownDate(pickup.date)} {pickup.time}</td>
            <td>{pickup.passengers.length} · {pickup.passengers.map(guest => guest.name).join(', ')}</td>
            <td>{vehicleDetails(pickup)} <CallLink name={pickup.driver || 'the driver'} phone={pickup.driverPhone} />{driverConfirmation(pickup) && <small>{driverConfirmation(pickup)}</small>}</td><td>{pickup.owner}</td>
            <td>{pickup.needsReview ? <><span className="focus-chip pickup-review">Needs review</span>
              <details className="focus-completed"><summary>Arrival changes</summary>{pickupChanges(pickup)}</details></> : pickup.status}</td>
            <td><button className="focus-secondary" disabled={busy || preview}
              onClick={event => editPickup(pickup, event.currentTarget)}>{pickup.needsReview ? 'Review pickup' : 'Edit pickup'}</button></td>
          </tr>)}</tbody></table>
      </div> : <div className="focus-record-grid">{visible.map(pickup => <PickupCard key={pickup.id} pickup={pickup} guests={byGuest} today={today}
        disabled={busy || preview} busy={busy} notice={noticeAt === pickup.id && notices} directions={routeDetails(pickup)} changes={pickupChanges(pickup)}
        onProgress={change => void quickSave(pickup, 'progress', { ...change, revision: pickup.revision },
          change.status ? 'Pickup completed.' : 'Driver confirmed.')}
        onArrival={change => quickSave(pickup, 'arrival', change, 'New arrival and pickup time saved.')}
        onEdit={trigger => editPickup(pickup, trigger)} />)}</div>}
    </section>}
  </>
}
