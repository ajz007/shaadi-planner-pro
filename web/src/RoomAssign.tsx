import { useState } from 'react'
import type { ReactNode } from 'react'
import { byFamily } from './boardRows'
import { roomKind } from './HotelRooms'
import { Icon } from './Icons'
import { NightButtons, nightsText } from './RoomBoard'
import type { BoardRoom } from './RoomBoard'
import { dayLabel, forGroup, onNight } from './roomPlan'
import type { Night, PlanGuest, Stay } from './roomPlan'

// Giving rooms by hand: the guests staying on a night, by family, and the rooms to put them in.
export function RoomAssign({ guests, stays, nights, night, onNight: chooseNight, asked, groups, roomsOf, isIn, moves, spans, roomFor, choices, disabled, onMove, message }: {
  guests: PlanGuest[]; stays: Map<string, Stay>; nights: Night[]; night: string; onNight: (night: string) => void
  // What was last looked for at the top of the planner.
  asked?: { find: string }
  groups: { key: string; name: string; rooms: BoardRoom[] }[]
  // A guest's rooms on the night shown or in turn, and whether guests have a room ('' for none) on all the nights a move is for.
  roomsOf: (guest: string) => { text: string; missing: boolean }; isIn: (people: string[], room: string) => boolean
  moves: (people: string[]) => string; spans: ReactNode; roomFor: (room: string, people: string[]) => { text: string }
  choices: (people: string[]) => ReactNode; disabled: boolean; onMove: (people: string[], room: string) => void
  // What the last move from this list did, repeated where it is in sight.
  message: ReactNode
}) {
  const [ticked, setTicked] = useState<string[]>([])
  const [find, setFind] = useState(asked?.find ?? '')
  const [waitingOnly, setWaitingOnly] = useState(() => !asked && guests.some(guest => roomsOf(guest.id).missing))
  const [answered, setAnswered] = useState(asked)
  if (asked !== answered) { setAnswered(asked); setFind(asked?.find ?? ''); setWaitingOnly(false) }
  const day = nights.some(item => item.night === night) ? night : ''
  const there = guests.filter(guest => !day || onNight(stays.get(guest.id)!, day))
  const without = there.filter(guest => roomsOf(guest.id).missing), words = find.trim().toLowerCase()
  const listed = (waitingOnly ? without : there).filter(guest => !words || (guest.name + ' ' + guest.household).toLowerCase().includes(words))
  // Only those still listed move, so no one is moved unseen; a search hides without unticking.
  const open = new Set((waitingOnly ? without : there).map(guest => guest.id)), picked = ticked.filter(id => open.has(id))
  const names = picked.map(id => guests.find(guest => guest.id === id)!.name)
  const tick = (ids: string[], on: boolean) => setTicked([...picked.filter(id => !ids.includes(id)), ...(on ? ids : [])])
  const move = (room: string) => { setTicked([]); onMove(picked, room) }
  const when = day ? ' on ' + dayLabel(day) : ''
  // The people in a room on the night shown, or at any time.
  const inside = (room: BoardRoom) => room.parties.flatMap(party => {
    const count = party.guests.filter(id => !day || onNight(stays.get(id) ?? party, day)).length
    return count ? [{ name: party.name, count }] : []
  })
  const shown = groups.map(group => ({ ...group, rooms: group.rooms.filter(room => !day || !room.booked || onNight(room.nights, day) || inside(room).length) })).filter(group => group.rooms.length)

  return <div className="room-assign">
    {nights.length > 0 && <NightButtons nights={nights} night={day} all onNight={chooseNight} />}
    {spans}
    <div className="room-assign-filters">
      <div className="guest-summary" role="group" aria-label="Guests to show">
        <button type="button" className="focus-secondary" aria-pressed={waitingOnly} onClick={() => setWaitingOnly(true)}><strong>{without.length}</strong> No room yet</button>
        <button type="button" className="focus-secondary" aria-pressed={!waitingOnly} onClick={() => setWaitingOnly(false)}><strong>{there.length}</strong> Everyone staying</button></div>
      <input type="search" value={find} onChange={event => setFind(event.target.value)} placeholder="Find a guest or family" aria-label="Find a guest or family" />
    </div>
    <div className="room-assign-sides">
      <section aria-label="Guests by family">
        <h4>{waitingOnly ? 'Need a room' : 'Staying'}{when} · {listed.length}</h4>
        {!listed.length && <p className="focus-note">{words ? 'No one here by that name.' : !there.length ? 'No one is staying' + when + '.' : 'Everyone staying' + when + ' has a room. Choose “Everyone staying” to move them.'}</p>}
        {byFamily(listed).map(family => {
          const ids = family.guests.map(guest => guest.id), on = ids.filter(id => picked.includes(id)).length
          return <fieldset key={family.key}>
            <legend>{family.key ? <label><input type="checkbox" checked={on === ids.length} ref={box => { if (box) box.indeterminate = on > 0 && on < ids.length }} disabled={disabled}
              onChange={event => tick(ids, event.target.checked)} /><strong>{family.name}</strong> <small>{ids.length}</small></label> : <strong>{family.name}</strong>}</legend>
            {family.guests.map(guest => { const { text, missing } = roomsOf(guest.id); return <label key={guest.id}><input type="checkbox" checked={picked.includes(guest.id)} disabled={disabled} onChange={event => tick([guest.id], event.target.checked)} />
              <span>{guest.name} <small>{nightsText(stays.get(guest.id)!)}</small></span><small className={missing ? 'is-without' : undefined}>{text || 'No room yet'}</small></label> })}
          </fieldset>
        })}
      </section>
      {shown.length > 0 && <section className="room-assign-rooms" aria-label="Rooms">
        {shown.map(group => <div key={group.key}><h4>{group.name}{when && <small>{when}</small>}</h4>
          <ul>{group.rooms.map(room => {
            const people = inside(room), count = people.reduce((total, party) => total + party.count, 0), all = picked.length > 0 && isIn(picked, room.id)
            return <li key={room.id} className={(day ? count > room.beds : room.extra > 0) ? 'needs-mattress' : undefined}><div><strong>{room.name}</strong> <small>{roomKind(room.beds)}, {room.beds} {room.beds === 1 ? 'bed' : 'beds'}{room.for && ', for ' + forGroup(room.for)}</small>
              <span>{[...new Set(people.map(party => party.name + (party.count > 1 ? ' (' + party.count + ')' : '')))].join(', ') || 'Empty'}</span>
              <small>{picked.length && !all ? 'For ' + (day ? 'those' : 'their') + ' nights: ' + roomFor(room.id, picked).text : day ? count > room.beds ? count + ' in ' + room.beds + (room.beds === 1 ? ' bed, ' : ' beds, ') + (count - room.beds) + ' extra ' + (count - room.beds === 1 ? 'mattress' : 'mattresses') : room.beds > count ? room.beds - count + ' free this night' : 'Full this night' : ''}</small></div>
              {picked.length > 0 && (all ? <small>They are here</small> : <button type="button" className="focus-secondary" disabled={disabled} aria-label={'Put ' + picked.length + ' in ' + room.name} onClick={() => move(room.id)}>Put here</button>)}</li>
          })}</ul></div>)}
      </section>}
    </div>
    {!picked.length && <div className="room-assign-message" aria-hidden="true">{message}</div>}
    {picked.length > 0 && <form className="room-moving room-assign-bar" aria-label="Give a room" onSubmit={event => { event.preventDefault(); move(String(new FormData(event.currentTarget).get('room'))) }}>
      <span role="status"><strong>{picked.length} ticked</strong> {names.slice(0, 3).join(', ')}{names.length > 3 && ' and ' + (names.length - 3) + ' more'}{day && <small>{moves(picked)}</small>}</span>
      <select key={picked.join()} name="room" required aria-label="Room for those ticked" defaultValue="" disabled={disabled}>{choices(picked)}</select>
      <button disabled={disabled}><Icon name="check" />Give room</button>
      {!isIn(picked, '') && <button type="button" className="studio-link" disabled={disabled} onClick={() => move('')}>Take out of the room</button>}
      <button type="button" className="studio-link" onClick={() => setTicked([])}>Untick all</button></form>}
  </div>
}
