import { useSyncExternalStore } from 'react'
import type { HTMLAttributes, ReactNode } from 'react'
import { columns } from './boardRows'
import type { Party } from './boardRows'
import { roomKind } from './HotelRooms'
import { dayLabel, forGroup, onNight } from './roomPlan'
import type { Night, Stay } from './roomPlan'
import { guestOf } from './roomTurns'
import type { Span } from './roomTurns'

export type BoardRoom = { id: string; name: string; beds: number; for: string; booked: boolean; nights: Stay; parties: Party[]; extra: number; checks: number }
export type BoardGroup = { key: string; name: string; note: string; rooms: BoardRoom[] }

const narrow = '(max-width: 700px)'
function subscribe(onChange: () => void) {
  const media = window.matchMedia(narrow)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
const weekday = (date: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
const people = (count: number) => count + (count === 1 ? ' person' : ' people')
const mattresses = (count: number) => count + (count === 1 ? ' extra mattress' : ' extra mattresses')
// "14 Feb – 16 Feb", or as much of it as is known.
export const nightsText = ({ from, to }: Stay) => dayLabel(from) && dayLabel(to) ? dayLabel(from) + ' – ' + dayLabel(to)
  : dayLabel(from) ? 'from ' + dayLabel(from) : dayLabel(to) ? 'until ' + dayLabel(to) : 'dates not known'
const tone = (group: string) => ' is-' + (group === 'bride' || group === 'groom' ? group : group ? 'named' : 'anyone')

type Props = {
  // The night shown on its own; '' is every night side by side, where there is room for that.
  night: string; onNight: (night: string) => void
  // The choice of which nights a move is for, while one night is shown.
  spans: ReactNode
  nights: Night[]; groups: BoardGroup[]; waiting: Party[]; stays: Map<string, Stay>
  nameOf: (guest: string) => string; groupOf: (guest: string) => string
  // Set when one group's rooms are shown, so a phone needn't repeat whose they are.
  only?: boolean
  picked?: string; onPick: (party: Party) => void
  // The room open for changes, and what is shown for it.
  open?: string; onOpen: (room: string) => void; details: (room: string) => ReactNode
  dropZone: (room: string) => HTMLAttributes<HTMLElement>; dragOf: (guests: string[]) => HTMLAttributes<HTMLElement> & { draggable: boolean }; over?: string
}

// A button for each night, with the rooms free or the guests without one.
export function NightButtons({ nights, night, all, onNight }: { nights: Night[]; night: string; all?: boolean; onNight: (night: string) => void }) {
  return <div className="room-board-nights" role="group" aria-label="Night">
    {all && <button type="button" className="is-all" aria-pressed={!night} onClick={() => onNight('')}><b>All nights</b></button>}
    {nights.map(item => {
      const free = item.rooms - item.used, short = item.without
      return <button type="button" key={item.night} aria-pressed={item.night === night} className={short ? 'is-short' : undefined} onClick={() => onNight(item.night)}>
        <small>{weekday(item.night)}</small><b>{dayLabel(item.night)}</b>
        <span className="room-board-use" aria-hidden="true"><i style={{ width: (item.rooms ? item.used / item.rooms * 100 : 0) + '%' }} /></span>
        <small>{short ? short + ' without' : item.rooms ? free + ' free' : 'no rooms'}</small></button>
    })}</div>
}

// Which nights a move is for.
export function SpanChoice({ night, span, onSpan }: { night: string; span: Span; onSpan: (span: Span) => void }) {
  return <div className="room-span" role="group" aria-label="Nights to change"><span>A move changes</span>
    {([['all', 'All their nights'], ['only', 'Only ' + dayLabel(night)], ['on', 'From ' + dayLabel(night) + ' on']] as const).map(([value, label]) =>
      <button type="button" className="focus-secondary" key={value} aria-pressed={span === value} onClick={() => onSpan(value)}>{label}</button>)}</div>
}

export const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(narrow).matches, () => false)

// Who is in each room on each night: every night side by side, or one night at a time, as on a phone.
export function RoomBoard(props: Props) {
  const phone = usePhone()
  return phone || props.nights.some(item => item.night === props.night) ? <OneNight {...props} phone={phone} /> : <AllNights {...props} />
}

function Waiting({ title, waiting, groupOf, picked, onPick, dropZone, dragOf, over }: Props & { title: string }) {
  if (!waiting.length) return null
  return <div className={'room-board-waiting' + (over === '' ? ' is-drop' : '')} {...dropZone('')}>
    <h4>{title} · {waiting.reduce((total, party) => total + party.guests.length, 0)}</h4>
    <div>{waiting.map(party => <button type="button" key={party.key} className={'room-party' + tone(groupOf(party.guests[0])) + (party.guessed ? ' is-guessed' : '')}
      aria-pressed={picked === party.key} onClick={() => onPick(party)} {...dragOf(party.guests)}>
      {party.name}{party.guests.length > 1 && ' (' + party.guests.length + ')'} <span>{nightsText(party)}</span></button>)}</div>
  </div>
}

function AllNights(props: Props) {
  const { nights, groups, stays, nameOf, groupOf, picked, onPick, open, onOpen, details, dropZone, dragOf, over } = props
  const days = nights.map(night => night.night)
  const track = { gridTemplateColumns: 'repeat(' + days.length + ', minmax(0, 1fr))' }
  // Someone who comes later than the rest of their family is named on the bar.
  const late = (party: Party) => party.guests.find(id => (stays.get(id)?.from ?? '') > party.from)
  const bar = (party: Party) => {
    const place = columns(party, days), after = late(party), group = groupOf(party.guests[0])
    return <button type="button" key={party.key} className={'room-party' + tone(group) + (party.guessed ? ' is-guessed' : '') + (place ? '' : ' is-elsewhere')} aria-pressed={picked === party.key}
      style={{ gridColumn: place ? (place[0] + 1) + ' / ' + (place[1] + 1) : '1 / -1', gridRow: party.lane + 1 }} title={party.name + ', ' + nightsText(party)}
      aria-label={party.name + ', ' + people(party.guests.length) + ', ' + nightsText(party) + (party.guessed ? ', dates guessed' : '')} onClick={() => onPick(party)} {...dragOf(party.guests)}>
      {party.name} <span>{!place ? nightsText(party) : party.guests.length > 1 ? party.guests.length + (after ? ', ' + nameOf(after) + ' from ' + dayLabel(stays.get(after)!.from) : '') : ''}</span></button>
  }
  return <div className="room-board">
    <NightButtons nights={nights} night="" all onNight={props.onNight} />
    <Waiting {...props} title="Not in a room yet" />
    <div className="room-board-scroll" role="region" aria-label="Room by room" tabIndex={0}><div className="room-board-sheet" style={{ minWidth: 11 + days.length * 5.5 + 'rem' }}>
      {groups.map(group => <section key={group.key}>
        <h4>{group.name} <small>{group.note}</small></h4>
        <div className="room-board-row room-board-days" aria-hidden="true"><span>Tap a guest to move them</span><div style={track}>{days.map(day => <span key={day}><b>{dayLabel(day)}</b> {weekday(day)}</span>)}</div></div>
        {group.rooms.map(room => <div key={room.id}>
          <div role="group" aria-label={room.name} className={'room-board-row' + (room.extra ? ' needs-mattress' : '') + (over === room.id ? ' is-drop' : '')} {...dropZone(room.id)}>
            <div className="room-board-name"><button type="button" aria-expanded={open === room.id} onClick={() => onOpen(room.id)}>{room.name}</button>{' '}
              <small>{roomKind(room.beds)}, {room.beds} {room.beds === 1 ? 'bed' : 'beds'}</small>
              {room.for && <small className={'room-board-for' + tone(room.for)}>For {forGroup(room.for)}</small>}
              {room.extra > 0 && <small className="room-board-extra">+ {mattresses(room.extra)}</small>}
              {room.checks > 0 && <small className="room-board-check">{room.checks} to check</small>}</div>
            <div className="room-board-track" style={track}>
              <div className="room-board-cells" aria-hidden="true" style={track}>{days.map(day => <i key={day} className={room.booked && !onNight(room.nights, day) ? 'is-away' : undefined} />)}</div>
              {room.parties.map(bar)}
            </div>
          </div>
          {open === room.id && <div className="room-board-details">{details(room.id)}</div>}
        </div>)}
      </section>)}
    </div></div>
    <p className="room-board-key" aria-hidden="true"><span><i className="is-away" />Not booked that night</span><span><i className="is-guessed" />Dates guessed, not given yet</span></p>
  </div>
}

function OneNight(props: Props & { phone: boolean }) {
  const { nights, groups, waiting, stays, groupOf, picked, onPick, open, onOpen, details, only, dropZone, dragOf, over, phone, spans } = props
  const now = nights.find(night => night.night === props.night) ?? nights.reduce((most, night) => night.people > most.people ? night : most)
  const night = now.night, here = (party: Party) => party.guests.filter(id => onNight(stays.get(id) ?? party, night)).length
  const next = nights[nights.indexOf(now) + 1]?.night
  // Someone who changes rooms moves in and out, rather than arriving and leaving.
  const whole = (party: Party) => stays.get(guestOf(party.guests[0])) ?? party
  const note = (party: Party) => [party.from === night && party.to === next ? 'this night only' : party.from === night ? (whole(party).from < night ? 'moves in ' : 'arrives ') + dayLabel(night)
    : party.to === next ? (whole(party).to > party.to ? 'moves on ' : 'leaves ') + dayLabel(party.to) : dayLabel(party.to) && 'until ' + dayLabel(party.to), party.guessed && 'dates guessed'].filter(Boolean).join(', ')
  const shown = groups.map(group => ({ ...group, rooms: group.rooms.filter(room => room.booked ? onNight(room.nights, night) || room.parties.some(here) : !room.parties.length || room.parties.some(here)) })).filter(group => group.rooms.length)
  // Someone whose nights are none of those shown is listed every night, so no one goes unseen.
  const days = nights.map(night => night.night), without = waiting.filter(party => here(party) || !columns(party, days))
  return <div className="room-board">
    <NightButtons nights={nights} night={night} all={!phone} onNight={props.onNight} />
    {spans}
    <h4>{dayLabel(night)}: {now.used} of {now.rooms} {now.rooms === 1 ? 'room' : 'rooms'} in use, {now.people} staying</h4>
    <Waiting {...props} waiting={without} title="No room this night" />
    {shown.map(group => <section key={group.key}>
      <h4>{group.name} <small>{group.rooms.length} {group.rooms.length === 1 ? 'room' : 'rooms'} this night</small></h4>
      <div className="room-board-rooms">{group.rooms.map(room => {
        const parties = room.parties.filter(here), count = parties.reduce((total, party) => total + here(party), 0), extra = Math.max(0, count - room.beds)
        return <div key={room.id}><div role="group" aria-label={room.name} className={'room-board-room' + (extra ? ' needs-mattress' : '') + (over === room.id ? ' is-drop' : '')} {...dropZone(room.id)}>
          <div className="room-board-name"><button type="button" aria-expanded={open === room.id} onClick={() => onOpen(room.id)}>{room.name}</button>
            <small>{roomKind(room.beds)}</small>{room.for && !(only && group.key !== 'borrowed') && <small className={'room-board-for' + tone(room.for)}>For {forGroup(room.for)}</small>}</div>
          <div className="room-board-people">{parties.map(party => <button type="button" key={party.key} className={'room-party' + tone(groupOf(party.guests[0])) + (party.guessed ? ' is-guessed' : '')}
            aria-pressed={picked === party.key} onClick={() => onPick(party)} {...dragOf(party.guests)}>{party.name}{here(party) > 1 && ' (' + here(party) + ')'} <span>{note(party)}</span></button>)}
            {!parties.length && <span className="room-board-free">Free this night, {room.beds} {room.beds === 1 ? 'bed' : 'beds'}</span>}
            <small>{!count ? '' : extra ? count + ' in ' + room.beds + (room.beds === 1 ? ' bed' : ' beds') : count + ' of ' + room.beds + (room.beds === 1 ? ' bed' : ' beds')}
              {extra > 0 && <b className="room-board-extra"> + {mattresses(extra)}</b>}{room.checks > 0 && <span className="room-board-check"> · {room.checks} to check</span>}</small></div>
        </div>{open === room.id && <div className="room-board-details">{details(room.id)}</div>}</div>
      })}</div>
    </section>)}
  </div>
}
