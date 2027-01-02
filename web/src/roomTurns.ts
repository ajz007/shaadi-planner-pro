// Guests who change rooms during their stay. Everything that shows or counts
// rooms sees each part of such a stay as a guest of its own, whose id has the
// part's first night after a bar; everyone else is under their own id.
import type { Guess, PlanGuest, Stay } from './roomPlan.ts'

// The room a guest has from a night on, until the next turn. The first has no
// night: it is where their stay starts. room '' is no room.
export type Turn = { from: string; room: string }
// A part of a stay in one room.
export type Part = Stay & { room: string }
type Stays = Map<string, Stay & { guess: Guess }>

export const guestOf = (id: string) => id.split('|')[0]

// The rooms of a stay in order: turns before it starts or after it ends are left out.
export function partsOf(stay: Stay, turns: Turn[]): Part[] {
  const parts: Part[] = []
  turns.forEach((turn, index) => {
    const next = turns[index + 1]?.from
    const from = turn.from > stay.from ? turn.from : stay.from, to = next && next < stay.to ? next : stay.to
    if (from >= to) return
    const last = parts.at(-1)
    if (last?.room === turn.room) last.to = to
    else parts.push({ from, to, room: turn.room })
  })
  return parts
}

// The turns to save when a guest gets a room for some of their nights. Their
// last room goes on if they stay longer, and their first if they come earlier.
export function changeTurns(stay: Stay, turns: Turn[], nights: Stay, room: string): Turn[] {
  const at = (night: string) => turns.filter(turn => turn.from <= night).at(-1)?.room ?? ''
  const next: Turn[] = [], days = [stay.from, ...turns.slice(1).map(turn => turn.from), nights.from, nights.to].filter(day => stay.from <= day && day < stay.to)
  for (const from of [...new Set(days)].sort()) {
    const here = nights.from <= from && from < nights.to ? room : at(from)
    if (next.at(-1)?.room !== here) next.push({ from: next.length ? from : '', room: here })
  }
  return next
}

// The nights a move is for: all of a stay, or one night, or from a night on.
export type Span = 'all' | 'only' | 'on'
export function spanOf(stay: Stay, span: Span, night: string): Stay | undefined {
  if (span === 'all' || !night) return stay
  const from = night > stay.from ? night : stay.from
  if (span === 'only') return stay.from <= night && night < stay.to ? { from: night, to: nextDay(night) < stay.to ? nextDay(night) : stay.to } : undefined
  return from < stay.to ? { from, to: stay.to } : undefined
}
const nextDay = (night: string) => new Date(Date.parse(night + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)

// The rooms with everyone in them by part of their stay, and who those parts are.
export function roomParts<Room extends { id: string; guests: string[] }>(rooms: Room[], turns: Record<string, Turn[]>, guests: PlanGuest[], stays: Stays) {
  const first = new Map(rooms.flatMap(room => room.guests.map(id => [id, room.id] as const)))
  const byId = new Map(guests.map(guest => [guest.id, guest])), all = new Map(stays)
  // Those with turns: what is saved, and the ids of their parts with their rooms.
  const turning = new Map<string, Turn[]>(), ids = new Map<string, { id: string; part: Part }[]>()
  for (const guest of guests) {
    const later = turns[guest.id], stay = stays.get(guest.id)
    if (!later?.length || !stay) continue
    const saved = [{ from: '', room: first.get(guest.id) ?? '' }, ...later], parts = partsOf(stay, saved)
    turning.set(guest.id, saved)
    ids.set(guest.id, parts.map((part, index) => {
      if (parts.length === 1) return { id: guest.id, part }
      const id = guest.id + '|' + part.from
      byId.set(id, { ...guest, id, arrivalDate: index ? part.from : guest.arrivalDate, departureDate: index < parts.length - 1 ? part.to : guest.departureDate })
      all.set(id, { from: part.from, to: part.to, guess: stay.guess })
      return { id, part }
    }))
  }
  const shown = rooms.map(room => ({ ...room, guests: [...room.guests.filter(id => !turning.has(id)),
    ...[...ids.values()].flat().filter(({ part }) => part.room === room.id).map(({ id }) => id)].sort() }))
  // A guest's own id, or those of the parts of their stay.
  const idsOf = (guest: string) => ids.get(guest)?.map(({ id }) => id) ?? [guest]
  const partsFor = (guest: string): Part[] => ids.get(guest)?.map(({ part }) => part) ?? [{ ...(stays.get(guest) ?? { from: '0000-01-01', to: '9999-12-31' }), room: first.get(guest) ?? '' }]
  const turnsOf = (guest: string): Turn[] => turning.get(guest) ?? [{ from: '', room: first.get(guest) ?? '' }]
  return { rooms: shown, byId, stays: all, turning, idsOf, partsFor, turnsOf }
}
