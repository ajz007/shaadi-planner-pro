// The night-by-night board: who is drawn in a room, from which night to which.
import { crowding, familyOf, onNight } from './roomPlan.ts'
import type { Guess, PlanGuest, Stay } from './roomPlan.ts'
import { guestOf } from './roomTurns.ts'

type Stays = Map<string, Stay & { guess: Guess }>
const always = { from: '0000-01-01', to: '9999-12-31', guess: 'booking' as Guess }

// People of one family whose nights run on from each other, drawn as one bar.
// Someone here for a part of their stay is only with others on exactly those
// nights, so a bar never covers a night they are elsewhere. Two bars on the
// same nights are in different lanes.
export type Party = { key: string; name: string; guests: string[]; from: string; to: string; guessed: boolean; lane: number }

function partyName(people: (PlanGuest | undefined)[]) {
  const household = people[0]?.household.trim() ?? ''
  if (people.length === 1 || !household) return people[0]?.name.trim() ?? 'Removed guest'
  return familyName(household)
}
const familyName = (household: string) => /family/i.test(household) ? household : household + ' family'

// Guests by family, in order of family name. Those without a household come last, together.
export function byFamily(guests: PlanGuest[]): { key: string; name: string; guests: PlanGuest[] }[] {
  const families = new Map<string, { key: string; name: string; guests: PlanGuest[] }>()
  for (const guest of guests) {
    const household = guest.household.trim(), key = household.toLowerCase()
    if (!families.has(key)) families.set(key, { key, name: household ? familyName(household) : 'No family name', guests: [] })
    families.get(key)!.guests.push(guest)
  }
  return [...families.values()].sort((a, b) => Number(!a.key) - Number(!b.key) || a.name.localeCompare(b.name))
    .map(family => family.key ? family : { ...family, guests: [...family.guests].sort((a, b) => a.name.localeCompare(b.name)) })
}

export function partiesOf(guests: string[], byId: Map<string, PlanGuest>, stays: Stays): Party[] {
  const parties: (Party & { family: string })[] = []
  const known = guests.map(id => ({ id, ...(stays.get(id) ?? always) })).sort((a, b) => a.from.localeCompare(b.from))
  for (const { id, from, to, guess } of known) {
    const guest = byId.get(id), family = guest ? familyOf({ ...guest, id: guestOf(id) }) : 'guest:' + id
    const part = id !== guestOf(id)
    const same = parties.find(party => party.family === family && (part || party.guests[0] !== guestOf(party.guests[0]) ? party.from === from && party.to === to : from <= party.to))
    if (!same) { parties.push({ key: id, name: '', guests: [id], from, to, guessed: Boolean(guess), lane: 0, family }); continue }
    same.guests.push(id)
    if (to > same.to) same.to = to
    if (guess) same.guessed = true
  }
  const lanes: string[] = []
  return parties.map(({ family: _, ...party }) => {
    const free = lanes.findIndex(until => until <= party.from), lane = free < 0 ? lanes.length : free
    lanes[lane] = party.to
    return { ...party, lane, name: partyName(party.guests.map(id => byId.get(id))) }
  })
}

// The columns a bar covers, as [first, after the last]; undefined when none of its nights are shown.
export function columns(stay: Stay, nights: string[]): [number, number] | undefined {
  const start = nights.findIndex(night => onNight(stay, night)), count = nights.filter(night => onNight(stay, night)).length
  return count ? [start, start + count] : undefined
}

// Whether a room has no part in a day: it isn't booked then, or isn't booked
// at all yet and only used on other days. One with anyone in it that day always has.
export const isOff = (room: { booked: boolean; nights: Stay; parties: Stay[] }, day: string) =>
  !room.parties.some(party => onNight(party, day)) && (room.booked ? !onNight(room.nights, day) : room.parties.length > 0)

// The days shown on which someone is in a booked room that isn't booked for them.
export const unbookedDays = (room: { booked: boolean; nights: Stay; parties: Stay[] }, days: string[]) =>
  room.booked ? days.filter(day => !onNight(room.nights, day) && room.parties.some(party => onNight(party, day))) : []

// How a room would be with more guests in it: the beds free on every one of
// their nights, and the extra mattresses it would then need.
export function roomWith(there: Stay[], coming: Stay[], beds: number): { free: number; extra: number } {
  const from = coming.map(stay => stay.from).sort()[0], to = coming.map(stay => stay.to).sort().at(-1)!
  const during = there.map(stay => ({ from: stay.from > from ? stay.from : from, to: stay.to < to ? stay.to : to })).filter(stay => stay.from < stay.to)
  return { free: Math.max(0, beds - crowding(during, beds).most), extra: crowding([...during, ...coming], beds).extra }
}
