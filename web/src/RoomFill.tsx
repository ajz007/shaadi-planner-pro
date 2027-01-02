import { useEffect, useMemo, useState } from 'react'
import { Icon } from './Icons'
import { LoadingNotice } from './Notices'
import { roomKind } from './HotelRooms'
import { fillRooms, remedies } from './fillPlan'
import type { Booked, Fill, FillRoom, FillRules, Refit, Remedy } from './fillPlan'
import { dayLabel, forGroup, needsRoom } from './roomPlan'
import type { Guess, PlanGuest, Stay } from './roomPlan'

export type FillableRoom = FillRoom & { hotelName: string; label: string; number: string; confirmed: boolean
  // Those with different rooms on different nights, who were put there by hand.
  fixed: string[] }
// A room whose guests change, with who is in it now, so a change made elsewhere meanwhile is noticed.
export type RoomChange = { id: string; was: string[]; guests: string[] }

const count = (number: number, one: string, many: string) => number + ' ' + (number === 1 ? one : many)
const range = (from: string, to: string) => dayLabel(from) && dayLabel(to) ? dayLabel(from) + ' – ' + dayLabel(to) : 'every night'
const guessed: Record<Exclude<Guess, ''>, string> = { family: 'their family’s dates', functions: 'the functions they are invited to', booking: 'the hotel’s dates' }

// Fills the booked rooms by who is there each night. The organizer sees every
// change, and what would settle a shortage, before anything is saved.
export function RoomFill({ guests, stays: current, freeStays, refit, rooms, unbooked, busy, readOnly, unsettled, saved, onSave, onClose }: {
  // Each guest's nights in the room they have, and as they would be before getting one.
  guests: PlanGuest[]; stays: Map<string, Stay & { guess: Guess }>; freeStays: Map<string, Stay & { guess: Guess }>; refit: Refit; rooms: FillableRoom[]
  // Rooms planned but not booked anywhere: their guests are waiting for a booked one.
  unbooked: { id: string; guests: string[] }[]
  busy: boolean; readOnly: boolean; unsettled: number
  // The choices made last time for this wedding; saving the rooms keeps the ones made now.
  saved: FillRules; onSave: (changes: RoomChange[], placed: number, rules: FillRules) => void; onClose: () => void
}) {
  const [rules, setRules] = useState<FillRules>(saved)
  // Not remembered: placing everyone again should be asked for each time.
  const [keep, setKeep] = useState(true)
  const [found, setFound] = useState<{ fill: Fill; fixes: Remedy[] }>()
  // Everyone in a confirmed room stays there: the hotel, and perhaps the guests, have been told.
  // So does anyone whose dates are guessed, when those aren't to be placed.
  const input = useMemo(() => rooms.map(room => ({ ...room, keep: keep || room.confirmed ? room.keep : rules.guess === false ? room.keep.filter(id => current.get(id)?.guess || room.fixed.includes(id)) : room.fixed })), [rooms, keep, rules.guess, current])
  const starting = useMemo(() => new Map([...freeStays, ...input.flatMap(room => room.keep.flatMap(id => { const stay = current.get(id); return stay ? [[id, stay] as const] : [] }))]), [freeStays, current, input])
  useEffect(() => {
    setFound(undefined)
    // Let the page show that it is working first: a big wedding takes a few seconds.
    const timer = setTimeout(() => {
      const fill = fillRooms(guests, starting, input, rules, refit)
      setFound({ fill, fixes: remedies(guests, starting, input, rules, fill, refit) })
    }, 30)
    return () => clearTimeout(timer)
  }, [guests, starting, input, rules, refit])
  const stays = found?.fill.stays ?? starting

  const byId = new Map(guests.map(guest => [guest.id, guest]))
  const name = (id: string) => byId.get(id)?.name ?? 'Guest'
  const now = new Map(rooms.flatMap(room => room.keep.map(guest => [guest, room.id] as const)))
  const changed = found ? rooms.filter(room => { const next = found.fill.rooms.get(room.id)!; return next.length !== room.keep.length || next.some(id => !room.keep.includes(id)) }) : []
  const arriving = changed.flatMap(room => found!.fill.rooms.get(room.id)!.filter(id => !room.keep.includes(id)))
  const moved = arriving.filter(id => now.has(id)).length
  const missed = found?.fill.missed ?? [], without = missed.reduce((total, party) => total + party.guests.length, 0)
  // Someone already in a room who would lose it, when starting again.
  const losing = missed.flatMap(party => party.guests).filter(id => now.has(id)).length
  const guesses = [...new Set(arriving)].filter(id => stays.get(id)?.guess)

  const groups = [...new Set(rooms.map(room => room.for))]
  const fewer = found && rules.spare ? groups.map(group => ({ group, empty: rooms.filter(room => room.for === group && !found.fill.rooms.get(room.id)?.length).length })).filter(({ empty }) => empty < rules.spare!) : []
  const leftOut = rules.guess === false ? guests.filter(guest => needsRoom(guest) && freeStays.get(guest.id)?.guess && !now.has(guest.id)).length : 0

  function save() {
    const placed = new Set(arriving)
    const changes = changed.map(room => ({ id: room.id, was: room.keep, guests: found!.fill.rooms.get(room.id)! }))
    const left = unbooked.filter(room => room.guests.some(id => placed.has(id))).map(room => ({ id: room.id, was: room.guests, guests: room.guests.filter(id => !placed.has(id)) }))
    onSave([...changes, ...left], arriving.length, rules)
  }

  const kinds = (book: Booked[]) => {
    const alike = new Map<string, { room: Booked; count: number }>()
    for (const room of book) { const key = JSON.stringify(room); alike.set(key, { room, count: (alike.get(key)?.count ?? 0) + 1 }) }
    return [...alike.values()].map(({ room, count }) => count + ' ' + roomKind(room.beds).toLowerCase() + (count === 1 ? '' : 's') + ' for ' + forGroup(room.for) + ', ' + range(room.from, room.to)).join('; ')
  }
  function fix(remedy: Remedy) {
    const rest = remedy.left ? count(remedy.left, 'person', 'people') + ' would still need a room.' : 'Everyone would have a room.'
    if (remedy.kind === 'spare') return { title: 'Use the rooms kept empty', text: 'None would be left for late guests. ' + rest, use: { spare: 0 } }
    if (remedy.kind === 'borrow') return { title: 'Use ' + count(remedy.fill.borrowed, 'free room', 'free rooms') + ' from the other side', text: 'Ask them first. ' + rest, use: { borrow: true } }
    if (remedy.kind === 'reuse') return { title: 'Use rooms again after a checkout', text: 'New guests would check in the day others leave. ' + rest, use: { reuse: true } }
    if (remedy.kind === 'mattress') return { title: 'Add ' + count(remedy.fill.mattresses, 'extra mattress', 'extra mattresses'), text: 'At most one more person than beds in a room. ' + rest, use: { extra: 1 } }
    return { title: 'Book ' + count(remedy.book.length, 'more room', 'more rooms'), text: kinds(remedy.book) + '. ' + rest, use: undefined }
  }

  return <section className="room-fill" aria-labelledby="room-fill-title">
    <div className="room-planner-head"><h3 id="room-fill-title">Fill rooms automatically</h3>
      <button type="button" className="focus-secondary" onClick={onClose}>Close</button></div>
    <p className="focus-note">Guests get a room that is booked on all their nights. Families stay together, and others share only with men or with women. Nothing changes until you save.</p>
    <div className="room-fill-rules">
      <label><input type="checkbox" checked={keep} onChange={event => setKeep(event.target.checked)} /> Keep guests who already have a booked room where they are</label>
      {!keep && rooms.some(room => room.fixed.length) && <p className="focus-note">Guests with different rooms on different nights stay where you put them.</p>}
      <label><input type="checkbox" checked={rules.keepSides} onChange={event => setRules({ ...rules, keepSides: event.target.checked })} /> Keep the bride’s and groom’s guests in separate rooms</label>
      <label><input type="checkbox" checked={rules.reuse} onChange={event => setRules({ ...rules, reuse: event.target.checked })} /> Use a room again after a checkout</label>
      <label><input type="checkbox" checked={rules.borrow} onChange={event => setRules({ ...rules, borrow: event.target.checked })} /> Use the other side’s free rooms when one side runs out</label>
      <label><input type="checkbox" checked={rules.extra > 0} onChange={event => setRules({ ...rules, extra: event.target.checked ? 1 : 0 })} /> Add one extra mattress to a room when beds run out</label>
      <label><input type="checkbox" checked={rules.guess !== false} onChange={event => setRules({ ...rules, guess: event.target.checked })} /> Place guests who haven’t given both dates, on guessed nights</label>
      <label><select value={rules.spare ?? 0} onChange={event => setRules({ ...rules, spare: Number(event.target.value) })}>{Array.from({ length: 11 }, (_, number) => <option key={number} value={number}>{number}</option>)}</select>
        {' '}{groups.length > 1 ? 'Rooms to keep empty for each side or group, for late guests' : 'Rooms to keep empty, for late guests'}</label>
    </div>
    <p className="focus-note">Your choices are remembered for this wedding when you save the rooms.</p>
    {!keep && <p className="focus-note">Everyone is placed again, except in rooms marked Confirmed.</p>}
    {unsettled > 0 && <p className="room-plan-flag">{count(unsettled, 'guest is', 'guests are')} not marked as a man, woman or child yet, so they share only with their own family. Mark them below for a better result.</p>}
    {leftOut > 0 && <p className="room-plan-flag">{count(leftOut, 'guest is', 'guests are')} left out until they give both dates.</p>}
    {fewer.length > 0 && <p className="room-plan-flag">Fewer rooms than you asked for stay empty: {fewer.map(({ group, empty }) => empty + ' for ' + forGroup(group)).join(', ')}. The others have guests who stay where they are, or there aren’t enough rooms.</p>}
    <div role="status">{!found ? <LoadingNotice>Working out the rooms…</LoadingNotice>
      : <p className="room-fill-result"><strong>{arriving.length ? count(arriving.length, 'guest gets', 'guests get') + ' a room' : 'No guests to place'}</strong>
        {[moved && count(moved, 'of them changes', 'of them change') + ' rooms', found.fill.mattresses && count(found.fill.mattresses, 'extra mattress', 'extra mattresses') + ' to arrange',
          found.fill.borrowed && count(found.fill.borrowed, 'room', 'rooms') + ' borrowed from the other side', losing && count(losing, 'guest who has a room now would', 'guests who have a room now would') + ' be left without one']
          .filter(Boolean).map(text => ' · ' + text)}</p>}</div>
    {found && without > 0 && <div className="room-fill-short">
      <h4>{count(without, 'person', 'people')} still without a room</h4>
      <ul>{missed.map(party => <li key={party.guests[0]}><strong>{party.guests.map(name).join(', ')}</strong> <small className="room-fill-nights">{range(party.from, party.to)}</small></li>)}</ul>
      {found.fixes.length > 0 && <><h4>What would help</h4>
        <ul className="room-fill-fixes">{found.fixes.map(remedy => {
          const { title, text, use } = fix(remedy)
          return <li key={remedy.kind}><span><strong>{title}</strong> <small>{text}</small></span>
            {use && <button type="button" className="focus-secondary" onClick={() => setRules({ ...rules, ...use })}>Try this</button>}</li>
        })}</ul></>}
    </div>}
    {found && changed.length > 0 && <>
      <h4>Rooms that change</h4>
      <ul className="room-fill-list">{changed.map(room => {
        const next = found.fill.rooms.get(room.id)!, leaving = room.keep.filter(id => !next.includes(id))
        return <li key={room.id}><span><strong>{room.number ? 'Room ' + room.number : room.label}</strong> <small>{roomKind(room.beds)} · {room.hotelName}</small></span>
          <span>{next.length ? next.map((id, index) => <span key={id}>{index > 0 && ', '}{room.keep.includes(id) ? name(id) : <b>{name(id)}</b>} <small className="room-fill-nights">{range(stays.get(id)?.from ?? '', stays.get(id)?.to ?? '')}{stays.get(id)?.guess && ' (guessed)'}</small></span>) : 'Empty'}</span>
          {leaving.length > 0 && <small>Leaving: {leaving.map(name).join(', ')}</small>}</li>
      })}</ul>
      {guesses.length > 0 && <p className="focus-note">{count(guesses.length, 'guest hasn’t', 'guests haven’t')} given both dates. The missing ones are guessed from {[...new Set(guesses.map(id => guessed[stays.get(id)!.guess as Exclude<Guess, ''>]))].join(', or ')}.</p>}
    </>}
    <div className="focus-actions">
      <button type="button" disabled={busy || readOnly || !changed.length} onClick={save}><Icon name="check" />Save these rooms</button>
      <button type="button" className="focus-secondary" onClick={onClose}>Cancel</button>
    </div>
  </section>
}
