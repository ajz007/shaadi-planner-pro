import { useEffect, useMemo, useState } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { guessGender, needsCheck, needsRoom, planRooms, roomWarnings } from './roomPlan'
import type { Gender, PlanGuest, PlanRules } from './roomPlan'
import './room-planner.css'

type Room = { id: string; label: string; beds: number; guests: string[] }
const sharingChoices = [2, 3, 4]

// The accommodation planner: see how many rooms each way of sharing needs,
// use one, then move guests between rooms by tapping. Rules only warn.
export function RoomPlanner({ weddingId }: { weddingId: string }) {
  const { request, preview } = useWorkspaceData()
  const path = '/weddings/' + weddingId
  const [guests, setGuests] = useState<PlanGuest[]>()
  const [rooms, setRooms] = useState<Room[]>()
  const [beds, setBeds] = useState(3)
  const [rules, setRules] = useState<PlanRules>({ keepSides: true })
  const [planning, setPlanning] = useState(false)
  const [selected, setSelected] = useState<string>()
  const [renaming, setRenaming] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load(signal?: AbortSignal) {
    const [list, saved] = await Promise.all([request<PlanGuest[]>(path + '/guests', undefined, signal),
      request<{ rooms: Room[] }>(path + '/rooms', undefined, signal)])
    if (signal?.aborted) return
    setGuests(list)
    setRooms(saved.rooms)
    if (!saved.rooms.length) setPlanning(true)
  }

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).catch(failure => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [path]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try { await task(); await load() }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.') }
    finally { setBusy(false) }
  }

  const byId = useMemo(() => new Map((guests ?? []).map(guest => [guest.id, guest])), [guests])
  const staying = useMemo(() => (guests ?? []).filter(needsRoom), [guests])
  const plans = useMemo(() => new Map(sharingChoices.map(size => [size, planRooms(guests ?? [], size, rules)])), [guests, rules])
  const checks = useMemo(() => needsCheck(guests ?? [], beds), [guests, beds])
  if (!guests || !rooms) return <section className="focus-card room-planner"><h2>Room planner</h2>
    <p role="status">{error || 'Loading guests and rooms…'}</p></section>

  const placed = new Set(rooms.flatMap(room => room.guests))
  const unplaced = staying.filter(guest => !placed.has(guest.id))
  const freeBeds = rooms.reduce((total, room) => total + Math.max(0, room.beds - room.guests.length), 0)
  const roomOf = (guest: string) => rooms.find(room => room.guests.includes(guest))
  const firstName = (id: string) => byId.get(id)?.name.trim().split(/\s+/)[0] ?? 'Guest'

  function choosePlan(size: number) {
    if (rooms!.length && !window.confirm('Replace your ' + rooms!.length + ' planned rooms with this plan? Room names and moves you made are lost.')) return
    void run(async () => {
      await request(path + '/rooms/plan', { rooms: plans.get(size) })
      setBeds(size)
      setPlanning(false)
    })
  }

  const move = (guest: string, room: string) => request(path + '/rooms/move', { guest, room, beds })

  // Tapping a guest picks them up; tapping a room puts them there; tapping
  // another guest swaps the two.
  function tapGuest(id: string) {
    if (preview || busy) return
    if (!selected || selected === id) { setSelected(selected === id ? undefined : id); return }
    const from = roomOf(selected)?.id ?? '', to = roomOf(id)?.id ?? ''
    setSelected(undefined)
    if (from === to) return
    void run(async () => { await move(selected, to); await move(id, from) })
  }

  function moveTo(room: string) {
    if (!selected) return
    const guest = selected
    setSelected(undefined)
    void run(() => move(guest, room))
  }

  function saveProfile(guest: PlanGuest, gender: Gender, child = false) {
    void run(() => request(path + '/rooms/profiles', { guests: [{ id: guest.id, gender, child }] }))
  }

  function applySuggestions() {
    const profiles = checks.flatMap(guest => { const guess = guessGender(guest); return guess ? [{ id: guest.id, ...guess }] : [] })
    if (profiles.length) void run(() => request(path + '/rooms/profiles', { guests: profiles }))
  }

  const chip = (id: string) => {
    const guest = byId.get(id)
    const label = guest ? guest.name : 'Removed guest'
    return <button key={id} type="button" className="room-guest" aria-pressed={selected === id} disabled={busy || preview}
      onClick={() => tapGuest(id)}>
      <span>{label}</span>{guest?.gender && <small>{guest.gender === 'male' ? (guest.child ? 'boy' : 'man') : guest.child ? 'girl' : 'woman'}</small>}
    </button>
  }

  const suggested = checks.filter(guest => guessGender(guest))

  return <section className="focus-card room-planner" aria-labelledby="room-planner-title">
    <div className="room-planner-head">
      <h2 id="room-planner-title">Room planner</h2>
      {rooms.length > 0 && <button type="button" className="focus-secondary" onClick={() => setPlanning(value => !value)}>
        {planning ? 'Close plans' : 'Compare sharing plans'}</button>}
    </div>
    <p className="room-planner-summary"><strong>{staying.length}</strong> guests need a stay · <strong>{staying.length - unplaced.length}</strong> in
      rooms · <strong>{rooms.length}</strong> rooms · <strong>{freeBeds}</strong> free beds</p>
    {!staying.length && <p className="focus-note">Mark guests with “Stay required: Yes” in the Guest List, and they appear here.</p>}
    {preview && <p className="focus-note">This is a sample: the planner is read-only.</p>}

    {checks.length > 0 && <div className="room-check">
      <p><strong>{checks.length} {checks.length === 1 ? 'guest needs' : 'guests need'} a quick check.</strong> Who can share a room with
        another family depends on it: men with men, and women and girls with women.</p>
      {suggested.length > 0 && <button type="button" className="focus-secondary" disabled={busy || preview} onClick={applySuggestions}>
        Use {suggested.length} suggestion{suggested.length === 1 ? '' : 's'} from names</button>}
      <ul>{checks.map(guest => {
        const guess = guessGender(guest)
        return <li key={guest.id}><span>{guest.name}{guess && <small> · looks like a {guess.gender === 'male' ? (guess.child ? 'boy' : 'man') : 'woman'}</small>}</span>
          <span className="room-check-choices">
            <button type="button" disabled={busy || preview} onClick={() => saveProfile(guest, 'male')}>Man</button>
            <button type="button" disabled={busy || preview} onClick={() => saveProfile(guest, 'female')}>Woman or girl</button>
            <button type="button" disabled={busy || preview} onClick={() => saveProfile(guest, 'male', true)}>Boy under 16</button>
          </span></li>
      })}</ul>
    </div>}

    {planning && staying.length > 0 && <div className="room-plans">
      <h3>How many rooms?</h3>
      <p className="focus-note">Families stay together. Men from different families can share, and so can women and girls. Every rule only
        suggests: you can move anyone afterwards.</p>
      <label className="inv-editor-toggle"><input type="checkbox" checked={rules.keepSides}
        onChange={event => setRules({ keepSides: event.target.checked })} /> Keep the bride’s and groom’s sides in separate rooms</label>
      <table className="room-plan-table">
        <thead><tr><th scope="col">Sharing</th><th scope="col">Rooms</th><th scope="col">Choose</th></tr></thead>
        <tbody>{sharingChoices.map(size => <tr key={size}>
          <th scope="row">Up to {size} per room</th>
          <td><strong>{plans.get(size)!.length}</strong></td>
          <td><button type="button" disabled={busy || preview} onClick={() => choosePlan(size)}>Use this plan</button></td>
        </tr>)}</tbody>
      </table>
      <p className="focus-note">Using a plan saves its rooms here. You can add the hotels and room numbers later.</p>
    </div>}

    {error && <p role="alert">{error}</p>}

    {rooms.length > 0 && <>
      {selected && <p className="room-moving" role="status">Moving <strong>{byId.get(selected)?.name}</strong>: tap a room’s
        “Move here”, or another guest to swap. <button type="button" className="studio-link" onClick={() => setSelected(undefined)}>Cancel</button></p>}
      {(unplaced.length > 0 || selected) && <div className="room-card room-unplaced">
        <h3>Not in a room yet · {unplaced.length}</h3>
        <div className="room-guests">{unplaced.map(guest => chip(guest.id))}</div>
        {selected && roomOf(selected) && <button type="button" className="focus-secondary" onClick={() => moveTo('')}>Take out of the room</button>}
      </div>}
      <div className="room-grid">
        {rooms.map(room => {
          const warnings = roomWarnings(room, byId, rules)
          return <article key={room.id} className={'room-card' + (warnings.length ? ' has-warning' : '')}>
            <div className="room-card-head">
              {renaming === room.id ? <form onSubmit={event => {
                event.preventDefault()
                const label = String(new FormData(event.currentTarget).get('label') ?? '').trim()
                setRenaming(undefined)
                if (label && label !== room.label) void run(() => request(path + '/rooms/' + room.id, { label, beds: room.beds }))
              }}><input name="label" defaultValue={room.label} maxLength={60} aria-label="Room name" autoFocus
                onBlur={event => event.currentTarget.form?.requestSubmit()} /></form>
                : <h3><button type="button" className="room-name" disabled={preview} onClick={() => setRenaming(room.id)}>{room.label}</button></h3>}
              <span className="room-beds">
                <button type="button" aria-label={'One bed fewer in ' + room.label} disabled={busy || preview || room.beds <= 1}
                  onClick={() => void run(() => request(path + '/rooms/' + room.id, { label: room.label, beds: room.beds - 1 }))}>−</button>
                {room.guests.length}/{room.beds}
                <button type="button" aria-label={'One more bed in ' + room.label} disabled={busy || preview || room.beds >= 12}
                  onClick={() => void run(() => request(path + '/rooms/' + room.id, { label: room.label, beds: room.beds + 1 }))}>+</button>
              </span>
            </div>
            <div className="room-guests">{room.guests.map(chip)}</div>
            {warnings.length > 0 && <ul className="room-warnings">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
            <div className="room-card-actions">
              {selected && !room.guests.includes(selected) && <button type="button" onClick={() => moveTo(room.id)}>Move {firstName(selected)} here</button>}
              {!room.guests.length && !selected && <button type="button" className="focus-secondary" disabled={busy || preview}
                onClick={() => void run(() => request(path + '/rooms/' + room.id, { remove: true }))}>Remove room</button>}
            </div>
          </article>
        })}
      </div>
      {selected && <button type="button" className="focus-secondary" onClick={() => moveTo('new')}>Move {firstName(selected)} to a new room</button>}
      <p className="focus-note">Tap a guest, then “Move here” on another room. Tap two guests to swap them. Tap a room’s name to rename it.
        Families come from the Household column in the Guest List.</p>
    </>}
  </section>
}
