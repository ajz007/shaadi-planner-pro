import { useState } from 'react'
import type { HTMLAttributes } from 'react'
import { byFamily } from './boardRows'
import { Icon } from './Icons'
import { nightsText } from './RoomBoard'
import { dayLabel, onNight } from './roomPlan'
import type { Night, PlanGuest, Stay } from './roomPlan'

const weekday = (date: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
type Show = 'none' | 'arriving' | 'all'

// The guests beside the board, by family: everyone, those staying or arriving on a day, or those still without a room.
export function RoomGuests({ guests, stays, nights, day, onDay, roomsOf, ticked, onTick, disabled, dragOf, dropZone, over, only, onEveryone }: {
  guests: PlanGuest[]; stays: Map<string, Stay>; nights: Night[]; day: string; onDay: (day: string) => void
  // A guest's rooms on the day shown or in turn, and the ids to tick for the nights they have none.
  roomsOf: (guest: string) => { text: string; missing: string[] }
  ticked: (guest: string) => boolean; onTick: (guests: string[], ids: string[], on: boolean) => void; disabled: boolean
  dragOf: (ids: string[]) => HTMLAttributes<HTMLElement> & { draggable: boolean }; dropZone: HTMLAttributes<HTMLElement>; over: boolean
  // Whose guests are listed, when not everyone's.
  only?: string; onEveryone: () => void
}) {
  const [chosen, setChosen] = useState<Show>()
  const [find, setFind] = useState('')
  const [open, setOpen] = useState<string[]>([])
  const there = guests.filter(guest => !day || onNight(stays.get(guest.id)!, day))
  const lists = { none: there.filter(guest => roomsOf(guest.id).missing.length), arriving: guests.filter(guest => day && stays.get(guest.id)!.from === day), all: there }
  const wanted = chosen ?? (guests.some(guest => roomsOf(guest.id).missing.length) ? 'none' : 'all'), show = wanted === 'arriving' && !day ? 'all' : wanted
  const words = find.trim().toLowerCase(), listed = lists[show].filter(guest => !words || (guest.name + ' ' + guest.household).toLowerCase().includes(words))
  const filters: [Show, string][] = [['none', 'No room'], ...(day ? [['arriving', 'Arriving'] as [Show, string]] : []), ['all', day ? 'Staying' : 'Everyone']]
  // Among those without a room, only the nights they have none are ticked.
  const idsOf = (people: PlanGuest[]) => people.flatMap(guest => show === 'none' ? roomsOf(guest.id).missing : [guest.id])
  const tick = (people: PlanGuest[], on: boolean) => onTick(people.map(guest => guest.id), idsOf(people), on)
  const when = day ? ' on ' + dayLabel(day) : ''

  function status(people: PlanGuest[]) {
    const rooms = people.map(guest => roomsOf(guest.id)), missing = rooms.filter(room => room.missing.length).length, names = [...new Set(rooms.map(room => room.text).filter(Boolean))]
    return <small className={missing ? 'is-without' : 'is-in'}>{missing && missing < people.length ? missing + ' of ' + people.length + ' without a room' : missing && !names.length ? 'No room'
      : names.slice(0, 2).join(', ') + (names.length > 2 ? ' +' + (names.length - 2) : '')}</small>
  }
  const dates = (people: PlanGuest[]) => {
    const all = [...new Set(people.map(guest => nightsText(stays.get(guest.id)!)))]
    return all.length === 1 ? all[0] : 'different dates'
  }
  const person = (guest: PlanGuest, family = '') => <label key={guest.id} className={'room-person' + (ticked(guest.id) ? ' is-ticked' : '')} {...dragOf(idsOf([guest]))}>
    <input type="checkbox" checked={ticked(guest.id)} disabled={disabled} onChange={event => tick([guest], event.target.checked)} />
    <span>{guest.name} <small>{[family, nightsText(stays.get(guest.id)!)].filter(Boolean).join(' · ')}</small></span>{status([guest])}</label>

  return <section className={'room-people' + (over ? ' is-drop' : '')} aria-label="Guests" {...dropZone}>
    {only !== undefined && <p className="room-people-only">Showing only: <strong>{only}</strong> <button type="button" className="studio-link" onClick={onEveryone}>Show all guests</button></p>}
    {nights.length > 0 && <div className="room-days" role="group" aria-label="Day">
      <button type="button" className="focus-secondary" aria-pressed={!day} onClick={() => onDay('')}>All</button>
      {nights.map(({ night }) => <button type="button" className="focus-secondary" key={night} aria-pressed={night === day} aria-label={dayLabel(night)} onClick={() => onDay(night === day ? '' : night)}>{weekday(night)} {Number(night.slice(8))}</button>)}</div>}
    <div className="room-people-filters">
      <div role="group" aria-label="Guests to show">{filters.map(([value, label]) =>
        <button type="button" key={value} aria-pressed={show === value} onClick={() => setChosen(value)}>{label} {lists[value].length}</button>)}</div>
      <input type="search" value={find} onChange={event => setFind(event.target.value)} placeholder="Find a guest or family" aria-label="Find a guest or family" />
    </div>
    {!listed.length && <p className="focus-note">{words ? 'No one here by that name.' : show === 'arriving' ? 'No one arrives' + when + '.' : !there.length ? 'No one is staying' + when + '.' : 'Everyone staying' + when + ' has a room.'}</p>}
    <div className="room-people-list">{byFamily(listed).map(family => {
      if (!family.key) return family.guests.map(guest => person(guest))
      if (family.guests.length === 1) return person(family.guests[0], family.name)
      const on = family.guests.filter(guest => ticked(guest.id)).length, shown = open.includes(family.key) || (on > 0 && on < family.guests.length) || words !== ''
      return <div key={family.key} className={'room-family' + (on === family.guests.length ? ' is-ticked' : '')}>
        <div><label {...dragOf(idsOf(family.guests))}><input type="checkbox" checked={on === family.guests.length} ref={box => { if (box) box.indeterminate = on > 0 && on < family.guests.length }} disabled={disabled}
          onChange={event => tick(family.guests, event.target.checked)} />
          <span><strong>{family.name}</strong> {family.guests.length} <small>{dates(family.guests)}</small></span>{status(family.guests)}</label>
          <button type="button" className={'room-family-open' + (shown ? ' is-open' : '')} aria-expanded={shown} aria-label={'People in ' + family.name}
            onClick={() => setOpen(shown ? open.filter(key => key !== family.key) : [...open, family.key])}><Icon name="back" /></button></div>
        {shown && family.guests.map(guest => person(guest))}
      </div>
    })}</div>
  </section>
}
