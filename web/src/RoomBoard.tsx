import { useState, useSyncExternalStore } from 'react'
import type { HTMLAttributes, ReactNode } from 'react'
import { columns, isOff, unbookedDays } from './boardRows'
import type { Party } from './boardRows'
import { Icon } from './Icons'
import { dayLabel, forGroup, groupName, onNight } from './roomPlan'
import type { Night, Stay } from './roomPlan'

export type BoardRoom = { id: string; label: string; number: string; name: string; beds: number; for: string; booked: boolean; nights: Stay; parties: Party[]; extra: number; checks: number }
export type BoardGroup = { key: string; name: string; note: string; rooms: BoardRoom[] }

function narrower(query: string) {
  const subscribe = (onChange: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }
  return () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}
export const usePhone = narrower('(max-width: 740px)')
// Too narrow for the guests beside the rooms: a phone, a tablet or a small laptop. The same width is in room-planner.css.
export const useOneAtATime = narrower('(max-width: 1100px)')
const weekday = (date: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
const people = (count: number) => count + (count === 1 ? ' person' : ' people')
// "14 Feb – 16 Feb", or as much of it as is known.
export const nightsText = ({ from, to }: Stay) => dayLabel(from) && dayLabel(to) ? dayLabel(from) + ' – ' + dayLabel(to)
  : dayLabel(from) ? 'from ' + dayLabel(from) : dayLabel(to) ? 'until ' + dayLabel(to) : 'dates not known'
const tone = (group: string) => ' is-' + (group === 'bride' || group === 'groom' ? group : group ? 'named' : 'anyone')

// Everyone in every room across all the days. A day is picked out, never shown on its own.
export function RoomBoard({ nights, day, onDay, groups, sides, side, onSide, stays, nameOf, groupOf, ticked, onPick, putting, onPut, open, onOpen, details, onNumber, disabled, dropZone, dragOf, over, phone }: {
  nights: Night[]; day: string; onDay: (day: string) => void; groups: BoardGroup[]
  // Who rooms are for, with how many each has; choosing one shows only theirs.
  sides: { group: string; rooms: number }[]; side: string | undefined; onSide: (side: string | undefined) => void
  stays: Map<string, Stay>; nameOf: (guest: string) => string; groupOf: (guest: string) => string
  ticked: (ids: string[]) => boolean; onPick: (ids: string[]) => void
  // While guests are ticked: whether a room can take them, with what it would need.
  putting?: (room: string) => { here: boolean; text: string; count: number }; onPut: (room: string) => void
  // The room open for changes, and what is shown for it.
  open?: string; onOpen: (room: string) => void; details: (room: string) => ReactNode; onNumber: (room: string, number: string) => void; disabled: boolean
  dropZone: (room: string) => HTMLAttributes<HTMLElement>; dragOf: (guests: string[]) => HTMLAttributes<HTMLElement> & { draggable: boolean }; over?: string; phone: boolean
}) {
  const days = nights.map(night => night.night), track = { gridTemplateColumns: 'repeat(' + (days.length || 1) + ', minmax(0, 1fr))' }
  // With a day picked, rooms with no part in it are folded into a line, until asked for.
  const [unfolded, setUnfolded] = useState('')
  const folded = (room: BoardRoom) => Boolean(day) && open !== room.id && isOff(room, day)
  // Someone who comes later than the rest of their family is named on the bar.
  const late = (party: Party) => party.guests.find(id => (stays.get(id)?.from ?? '') > party.from)
  const bar = (party: Party) => {
    const place = columns(party, days), after = late(party), away = day && !onNight(party, day)
    return <button type="button" key={party.key} className={'room-party' + tone(groupOf(party.guests[0])) + (party.guessed ? ' is-guessed' : '') + (place ? '' : ' is-elsewhere') + (away ? ' is-other-day' : '')} aria-pressed={ticked(party.guests)}
      style={{ gridColumn: place ? (place[0] + 1) + ' / ' + (place[1] + 1) : '1 / -1', gridRow: party.lane + 1 }} title={party.guests.map(nameOf).join(', ') + ', ' + nightsText(party) + (party.guessed ? ', dates guessed' : '')}
      aria-label={party.name + ', ' + people(party.guests.length) + ', ' + nightsText(party) + (party.guessed ? ', dates guessed' : '')} onClick={() => onPick(party.guests)} {...dragOf(party.guests)}>
      {party.name} <span>{!place ? nightsText(party) : party.guests.length > 1 ? party.guests.length + (after && !phone ? ', ' + nameOf(after).split(/\s+/)[0] + ' from ' + dayLabel(stays.get(after)!.from) : '') : ''}</span></button>
  }
  return <section className="room-board" aria-label="Rooms, all days">
    {sides.length > 0 && <div className="room-sides" role="group" aria-label="Rooms for">{sides.map(item =>
      <button type="button" className={'focus-secondary' + tone(item.group)} key={item.group} aria-pressed={side === item.group} onClick={() => onSide(side === item.group ? undefined : item.group)}>
        <i aria-hidden="true" />{groupName(item.group)} · {item.rooms} {item.rooms === 1 ? 'room' : 'rooms'}</button>)}</div>}
    <div className="room-board-scroll" role="region" aria-label="Room by room" tabIndex={0}><div className="room-board-sheet" style={{ minWidth: phone ? 6.5 + days.length * 4.2 + 'rem' : 13 + days.length * 5.5 + 'rem' }}>
      {nights.length > 0 && <div className="room-board-row room-board-days"><span>{!phone && 'Type the hotel’s room number over the name when you get it'}</span><div style={track}>{nights.map(night =>
        <button type="button" key={night.night} aria-pressed={day === night.night} aria-label={dayLabel(night.night) + ', ' + people(night.people) + ' staying, ' + night.without + ' without a room'} onClick={() => onDay(day === night.night ? '' : night.night)}>
          <b>{weekday(night.night)} {phone ? Number(night.night.slice(8)) : dayLabel(night.night)}</b><small>{night.people} staying</small>
          {night.without ? <small className="is-short">{night.without} no room</small> : <small>{night.rooms - night.used} free</small>}</button>)}</div></div>}
      {groups.map(group => <section key={group.key}>
        <h3>{group.name} <small>{group.note}</small></h3>
        {group.rooms.filter(room => unfolded === day || !folded(room)).map(room => { const put = putting?.(room.id); return <div key={room.id}>
          <div role="group" aria-label={room.name} className={'room-board-row' + (room.extra ? ' needs-mattress' : '') + (over === room.id ? ' is-drop' : '')} {...dropZone(room.id)}>
            <div className="room-board-name">
              <i className={'room-board-for' + tone(room.for)} title={'For ' + forGroup(room.for)} aria-hidden="true" />
              {room.booked ? <input key={room.number} defaultValue={room.number} placeholder={room.label} maxLength={20} disabled={disabled} className={room.number ? undefined : 'is-unnumbered'} aria-label={'Hotel’s number for ' + room.label} title={room.name}
                onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} onBlur={event => { const value = event.currentTarget.value.trim(); if (value !== room.number) onNumber(room.id, value) }} /> : <b>{room.label}</b>}
              {put ? put.here ? <small>Here now</small> : <button type="button" className="focus-secondary" disabled={disabled} title={put.text} aria-label={'Put ' + put.count + ' in ' + room.name + ', ' + put.text} onClick={() => onPut(room.id)}>Put here</button>
                : <button type="button" className="room-board-open" aria-expanded={open === room.id} aria-label={'Details of ' + room.name} onClick={() => onOpen(room.id)}>{room.beds} {room.beds === 1 ? 'bed' : 'beds'} <Icon name="more" /></button>}
              {room.extra > 0 && <small className="room-board-extra">+ {room.extra} {room.extra === 1 ? 'mattress' : 'mattresses'}</small>}
              {unbookedDays(room, days).length > 0 && <small className="room-board-check">Not booked {unbookedDays(room, days).map(dayLabel).join(', ')}</small>}
              {room.checks > 0 && <small className="room-board-check">{room.checks} to check</small>}</div>
            <div className="room-board-track" style={track}>
              <div className="room-board-cells" aria-hidden="true" style={track}>{days.map(night => <i key={night} className={[room.booked && !onNight(room.nights, night) && 'is-away', night === day && 'is-day'].filter(Boolean).join(' ') || undefined} />)}</div>
              {room.parties.map(bar)}
            </div>
          </div>
          {open === room.id && !put && <div className="room-board-details">{details(room.id)}</div>}
        </div> })}
        {group.rooms.some(folded) && <p className="room-board-folded">{group.rooms.filter(folded).length} {group.rooms.filter(folded).length === 1 ? 'room' : 'rooms'} not {group.key === 'planned' ? 'used' : 'booked'} on {dayLabel(day)}
          {' '}<button type="button" className="studio-link" onClick={() => setUnfolded(unfolded === day ? '' : day)}>{unfolded === day ? 'Hide' : 'Show'}</button></p>}
      </section>)}
    </div></div>
    <p className="room-board-key" aria-hidden="true"><span><i className="is-away" />Not booked that night</span><span><i className="is-guessed" />Dates guessed, not given yet</span></p>
  </section>
}
