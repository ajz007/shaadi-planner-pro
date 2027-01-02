// Giving rooms to the guests ticked beside the board: an empty one for each
// family, rooms by the organizer's rules, or the ways on when none is empty.
import { crowding, familyOf, meet } from './roomPlan.ts'
import type { Guess, PlanGuest, Stay } from './roomPlan.ts'
import { fillRooms } from './fillPlan.ts'
import type { FillRules } from './fillPlan.ts'
import { changeTurns, guestOf } from './roomTurns.ts'
import type { Turn } from './roomTurns.ts'

// Someone on some nights: id is the guest's, or that of the part of their stay that was ticked.
export type Seat = { id: string; nights: Stay }
export type Group = { key: string; seats: Seat[]; for: string }
// A room with who stays in it while the ticked guests are out of it on the nights they are to move.
export type OpenRoom = { id: string; beds: number; for: string; booked: boolean; nights: Stay; there: Seat[] }
export type Move = { guest: string; nights: Stay; room: string }
// A guest's nights if they had a room booked for these: only guessed ones change.
type Refit = (seat: Seat, room: Stay) => Stay

// What is left of a stay without these nights.
function without(stay: Stay, nights: Stay): Stay[] {
  return meet(stay, nights) ? [{ from: stay.from, to: nights.from }, { from: nights.to, to: stay.to }].filter(part => part.from < part.to) : [stay]
}

// The rooms as they are once the seats are taken out of them.
export function openRooms(rooms: (Omit<OpenRoom, 'there'> & { guests: string[] })[], seats: Seat[], stays: Map<string, Stay>): OpenRoom[] {
  return rooms.map(({ guests, ...room }) => ({ ...room, there: guests.flatMap(id => {
    const stay = stays.get(id)
    if (!stay) return []
    const left = seats.filter(seat => guestOf(seat.id) === guestOf(id)).reduce((parts, seat) => parts.flatMap(part => without(part, seat.nights)), [stay])
    return left.map(nights => ({ id: nights === stay ? id : guestOf(id) + '|' + nights.from, nights }))
  }) }))
}

// The ticked guests by family, largest first; someone without a family is on their own.
export function groupSeats(seats: Seat[], guests: Map<string, PlanGuest>, groupOf: (guest: string) => string): Group[] {
  const groups = new Map<string, Group>()
  for (const seat of seats) {
    const guest = guests.get(guestOf(seat.id)), side = groupOf(guestOf(seat.id)), key = (guest ? familyOf(guest) : seat.id) + '|' + side
    if (!groups.has(key)) groups.set(key, { key, seats: [], for: side })
    groups.get(key)!.seats.push(seat)
  }
  return [...groups.values()].sort((a, b) => b.seats.length - a.seats.length)
}

const covers = (room: OpenRoom, stays: Stay[]) => !room.booked || stays.every(stay => room.nights.from <= stay.from && stay.to <= room.nights.to)
// Rooms for this group first, then those for anyone, then planned ones; undefined when kept for others.
const rank = (room: OpenRoom, group: string) => room.booked ? room.for === group ? 0 : room.for ? undefined : 1 : 2

function emptyFor(seats: Seat[], side: string, rooms: OpenRoom[], refit: Refit): { room: OpenRoom; seats: Seat[] }[] | undefined {
  const open = rooms.flatMap(room => {
    const stays = seats.map(seat => refit(seat, room.nights)), order = rank(room, side)
    return order !== undefined && covers(room, stays) && !room.there.some(seat => stays.some(stay => meet(seat.nights, stay)))
      ? [{ room, order, stays, people: crowding(stays, room.beds).most }] : []
  })
  const fits = open.filter(({ room, people }) => people <= room.beds).sort((a, b) => a.order - b.order || a.room.beds - b.room.beds)[0]
  const largest = [...open].sort((a, b) => b.room.beds - a.room.beds || a.order - b.order)[0]
  const use = fits ?? (largest && largest.people <= largest.room.beds + 1 ? largest : undefined)
  const sat = ({ room, stays }: typeof largest, some = seats) => ({ room, seats: some.map(seat => ({ ...seat, nights: stays[seats.indexOf(seat)] })) })
  if (use) return [sat(use)]
  if (!largest) return undefined
  // A family larger than any room takes more than one.
  const rest = emptyFor(seats.slice(largest.room.beds), side, rooms.filter(room => room !== largest.room), refit)
  return rest && [sat(largest, seats.slice(0, largest.room.beds)), ...rest]
}

// An empty room for each family, for all the nights asked. left: those no empty room suits.
export function assignEmpty(groups: Group[], rooms: OpenRoom[], refit: Refit = seat => seat.nights): { moves: (Move & { id: string })[]; left: Group[] } {
  let open = rooms
  const moves: (Move & { id: string })[] = [], left: Group[] = []
  for (const group of groups) {
    const found = emptyFor(group.seats, group.for, open, refit)
    if (!found) { left.push(group); continue }
    for (const { room, seats } of found) {
      moves.push(...seats.map(seat => ({ id: seat.id, guest: guestOf(seat.id), nights: group.seats.find(({ id }) => id === seat.id)!.nights, room: room.id })))
      open = open.map(item => item.id === room.id ? { ...item, there: [...item.there, ...seats] } : item)
    }
  }
  return { moves, left }
}

// What can be done when no empty room suits a family, the least trouble first.
export type WayOn = { kind: 'share' | 'mattress' | 'swap' | 'other'; room: string; with: string[]; extra: number }
export function waysOn(group: Group, rooms: OpenRoom[], familyKey: (guest: string) => string): WayOn[] {
  const stays = group.seats.map(seat => seat.nights)
  const all = rooms.filter(room => covers(room, stays)).map(room => {
    const there = room.there.filter(seat => stays.some(stay => meet(seat.nights, stay)))
    return { room, there, own: rank(room, group.for) !== undefined, alone: crowding(stays, room.beds).extra, extra: crowding([...room.there.map(seat => seat.nights), ...stays], room.beds).extra }
  })
  const way = (kind: WayOn['kind'], found?: typeof all[number]): WayOn[] => found ? [{ kind, room: found.room.id, with: found.there.map(seat => seat.id), extra: kind === 'mattress' ? found.extra : 0 }] : []
  const taken = all.filter(item => item.own && item.there.length)
  const least = (a: typeof all[number], b: typeof all[number]) => a.extra - b.extra || a.there.length - b.there.length
  return [...way('share', taken.filter(item => !item.extra).sort(least)[0]), ...way('mattress', taken.filter(item => item.extra).sort(least)[0]),
    ...way('swap', taken.filter(item => !item.alone && new Set(item.there.map(seat => familyKey(guestOf(seat.id)))).size === 1).sort((a, b) => a.there.length - b.there.length)[0]),
    ...way('other', all.filter(item => !item.own && !item.there.length && !item.alone).sort((a, b) => a.room.beds - b.room.beds)[0])]
}

// Rooms for the ticked guests by the rules for filling rooms; everyone else stays where they are.
// Someone who has a room keeps it when the rules find them no other.
export function assignByRules(seats: Seat[], openFor: (seats: Seat[]) => OpenRoom[], roomOf: (id: string) => string, guests: Map<string, PlanGuest>, rules: FillRules, refit?: Refit): { moves: (Move & { id: string })[]; left: string[] } {
  let moving = seats
  for (;;) {
    const rooms = openFor(moving).filter(room => room.booked), people = [...rooms.flatMap(room => room.there), ...moving]
    const stays = new Map(people.map(seat => [seat.id, { ...seat.nights, guess: '' as Guess }]))
    for (const seat of moving) if (refit && rooms.length && rooms.some(room => { const stay = refit(seat, room.nights); return stay.from !== seat.nights.from || stay.to !== seat.nights.to })) stays.get(seat.id)!.guess = 'booking'
    const byId = new Map(moving.map(seat => [seat.id, seat]))
    const fill = fillRooms(people.map(seat => ({ ...guests.get(guestOf(seat.id))!, id: seat.id })), stays, rooms.map(room => ({ id: room.id, hotel: '', beds: room.beds, for: room.for, nights: room.nights, keep: room.there.map(seat => seat.id) })),
      { ...rules, guess: true }, refit && ((id, room) => { const seat = byId.get(id); return seat ? { ...refit(seat, room), guess: 'booking' } : stays.get(id)! }))
    const missed = new Set(fill.missed.flatMap(party => party.guests)), keep = moving.filter(seat => missed.has(seat.id) && roomOf(seat.id))
    if (keep.length) { moving = moving.filter(seat => !keep.includes(seat)); continue }
    return { left: moving.filter(seat => missed.has(seat.id)).map(seat => seat.id), moves: rooms.flatMap(room => (fill.rooms.get(room.id) ?? []).flatMap(id => {
      const seat = byId.get(id)
      return seat && roomOf(id) !== room.id ? [{ id, guest: guestOf(id), nights: seat.nights, room: room.id }] : []
    })) }
  }
}

// What to save for these moves: whole rooms where a guest has one for their stay, so a room
// someone else has just used is refused, and turns for those who change rooms.
export function savedMoves(moves: Move[], rooms: { id: string; guests: string[] }[], turning: (guest: string) => boolean, turnsOf: (guest: string) => Turn[], stayOf: (guest: string) => Stay) {
  const whole = (move: Move) => { const stay = stayOf(move.guest); return !turning(move.guest) && move.nights.from <= stay.from && stay.to <= move.nights.to }
  const simple = new Map(moves.filter(whole).map(move => [move.guest, move.room])), changing = [...new Set(moves.filter(move => !whole(move)).map(move => move.guest))]
  return {
    rooms: rooms.filter(room => [...simple.values()].includes(room.id) || room.guests.some(id => simple.has(id))).map(room => ({ id: room.id, was: room.guests,
      guests: [...room.guests.filter(id => !simple.has(id)), ...[...simple].filter(([, to]) => to === room.id).map(([id]) => id)] }))
      .filter(room => room.was.length !== room.guests.length || room.was.some(id => !room.guests.includes(id))),
    turns: changing.map(guest => ({ guest, was: turnsOf(guest), now: moves.filter(move => move.guest === guest).reduce((turns, move) => changeTurns(stayOf(guest), turns, move.nights, move.room), turnsOf(guest)) })),
  }
}
