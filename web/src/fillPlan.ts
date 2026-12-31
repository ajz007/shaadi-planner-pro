// Fills booked rooms with guests, night by night. Families stay together,
// others share only with men or with women, and a room is used only on the
// nights it is booked and by the people it is for. Nothing is saved here: the
// organizer sees the result first.
import { familyOf, groupOfGuest, needsRoom } from './roomPlan.ts'
import type { Guess, PlanGuest, Stay } from './roomPlan.ts'

// keep: guests who stay in this room whatever else changes.
export type FillRoom = { id: string; hotel: string; beds: number; for: string; nights: Stay; keep: string[] }
// borrow: the other side's rooms may be used. reuse: new guests check in the
// day others leave. extra: mattresses the planner may add to a room. spare:
// rooms of each side or group left empty. guess: false leaves out guests whose
// dates are guessed.
export type FillRules = { keepSides: boolean; borrow: boolean; reuse: boolean; extra: number; spare?: number; guess?: boolean }
type Stays = Map<string, Stay & { guess?: Guess }>
// A guest's nights if they had a room booked for these nights: only guessed ones change.
export type Refit = (guest: string, room: Stay) => Stay & { guess?: Guess }
// stays: everyone's nights in this plan.
export type Fill = { rooms: Map<string, string[]>; stays: Stays; missed: { guests: string[]; from: string; to: string; for: string }[]
  // Rooms used by the other side, and mattresses, beyond what keeping guests already needs.
  borrowed: number; mattresses: number; used: number; score: number[]
  // Empty rooms that were not to be used.
  held: string[] }
export type Booked = { beds: number; for: string; from: string; to: string }
export type Remedy = { kind: 'spare' | 'borrow' | 'mattress' | 'reuse' | 'book'; fill: Fill; left: number; book: Booked[] }

type Sharing = 'men' | 'women' | 'family'
type Party = { id: string; family: string; people: PlanGuest[]; sharing: Sharing; side: string; share: string; labels: string[]
  // First and last night as positions in the list of days, and how many people are there from each day to the next.
  from: number; to: number; here: number[]; pin: number }
type Room = FillRoom & { from: number; to: number }

const never = 99
const isSide = (group: string) => group === 'bride' || group === 'groom'
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / 86400000
const better = (a: number[], b: number[]) => { const at = a.findIndex((value, index) => value !== b[index]); return at >= 0 && a[at] < b[at] }

// How well a room suits a party by who it is for, best first; `never` when it is for others.
function owner(party: { share: string; side: string }, room: { for: string }, borrow: boolean) {
  if (room.for === party.share && room.for) return 0
  if (isSide(room.for)) return room.for === party.side ? 1 : !isSide(party.side) ? 3 : borrow && (isSide(party.share) || !party.share) ? 4 : never
  return room.for ? never : isSide(party.share) || party.share ? 2 : 0
}
const ownerCost = [0, 40, 60, 200, 600]

function setUp(guests: PlanGuest[], stays: Stays, rooms: FillRoom[]) {
  const kept = new Set(rooms.flatMap(room => room.keep))
  const known = new Map(guests.map(guest => [guest.id, guest]))
  const people = guests.filter(guest => stays.has(guest.id) && (kept.has(guest.id) || needsRoom(guest)))
  const days = [...new Set([...people.map(guest => stays.get(guest.id)!), ...rooms.map(room => room.nights)].flatMap(stay => [stay.from, stay.to]))].sort()
  const at = new Map(days.map((day, index) => [day, index]))
  // Nights from each day to the next; a far-off date typed by mistake doesn't outweigh everyone else.
  const nights = days.slice(1).map((day, index) => Math.min(30, dayNumber(day) - dayNumber(days[index])))
  const named = [...new Set(rooms.map(room => room.for).filter(group => group && !isSide(group)))]
  const stay = (guest: PlanGuest) => { const { from, to } = stays.get(guest.id)!; return { from: at.get(from)!, to: at.get(to)! } }
  const party = (id: string, members: PlanGuest[], pin = -1): Party => {
    const spans = members.map(stay), groups = new Set(members.map(guest => groupOfGuest(guest, named)))
    const sides = new Set(members.map(guest => guest.side.toLowerCase())), side = sides.size === 1 ? [...sides][0] : ''
    return { id, family: familyOf(members[0]), people: members, side, share: groups.size === 1 ? [...groups][0] : isSide(side) ? side : '', pin,
      sharing: members.every(guest => guest.gender === 'male' && !guest.child) ? 'men' : members.every(guest => guest.gender === 'female') ? 'women' : 'family',
      labels: [...new Set(members.flatMap(guest => guest.labels ?? []))], from: Math.min(...spans.map(span => span.from)), to: Math.max(...spans.map(span => span.to)),
      here: nights.map((_, night) => spans.filter(span => span.from <= night && night < span.to).length) }
  }
  const families = new Map<string, PlanGuest[]>()
  for (const guest of people) if (!kept.has(guest.id)) families.set(familyOf(guest), [...(families.get(familyOf(guest)) ?? []), guest])
  // People kept in a room are a party for each family in it.
  const pinned = rooms.flatMap((room, index) => {
    const here = new Map<string, PlanGuest[]>()
    for (const id of room.keep) { const guest = known.get(id); if (guest && stays.has(id)) here.set(familyOf(guest), [...(here.get(familyOf(guest)) ?? []), guest]) }
    return [...here].map(([family, members]) => party(room.id + '/' + family, members, index))
  })
  const placed = rooms.map((room): Room => ({ ...room, from: at.get(room.nights.from)!, to: at.get(room.nights.to)! }))
  return { days, nights, families, pinned, rooms: placed, party, stay }
}
type Setting = ReturnType<typeof setUp>

// Splits a family into parties of at most `size`: people on the same nights
// together, and an adult with every child when there are enough adults.
function split(setting: Setting, family: string, size: number): Party[] {
  const order = (a: PlanGuest, b: PlanGuest) => {
    const first = setting.stay(a), second = setting.stay(b)
    return first.from - second.from || first.to - second.to || a.id.localeCompare(b.id)
  }
  const people = setting.families.get(family)!
  const adults = people.filter(guest => !guest.child).sort(order), children = people.filter(guest => guest.child).sort(order)
  const lead = adults.length ? adults : children.splice(0)
  const count = Math.min(lead.length, Math.ceil(people.length / size))
  const parts: PlanGuest[][] = []
  let start = 0
  for (let index = 0; index < count; index++) {
    const take = Math.ceil((lead.length - start) / (count - index))
    parts.push(lead.slice(start, start + take))
    start += take
  }
  const shared = (part: PlanGuest[], child: PlanGuest) => part.reduce((total, adult) => {
    const first = setting.stay(adult), second = setting.stay(child)
    return total + Math.max(0, Math.min(first.to, second.to) - Math.max(first.from, second.from))
  }, 0) / part.length
  for (const child of children) {
    const open = parts.filter(part => part.length < size)
    ;(open.length ? open : parts).sort((a, b) => (open.length ? shared(b, child) - shared(a, child) : 0) || a.length - b.length)[0].push(child)
  }
  return parts.map((part, index) => setting.party(family + '/' + index, part))
}

const meets = (a: Party, b: Party) => a.from < b.to && b.from < a.to

function solve(setting: Setting, parties: Party[], rules: FillRules, order: number) {
  const { rooms, nights } = setting
  const inRoom: Party[][] = rooms.map(() => []), at = new Map<Party, number>()
  const byFamily = new Map<string, Party[]>()
  for (const party of parties) byFamily.set(party.family, [...(byFamily.get(party.family) ?? []), party])
  const length = (from: number, to: number) => { let total = 0; for (let night = from; night < to; night++) total += nights[night]; return Math.min(30, total) }
  const most = (party: Party, others: Party[]) => {
    let peak = 0
    for (let night = party.from; night < party.to; night++) { let count = party.here[night]; for (const other of others) count += other.here[night]; if (count > peak) peak = count }
    return peak
  }
  // Whether the party could have this room to itself.
  const could = (party: Party, room: Room) => owner(party, room, rules.borrow) < never && room.from <= party.from && party.to <= room.to && most(party, []) <= room.beds + rules.extra
  const together = (a: Party, b: Party) => a.family === b.family || (a.sharing !== 'family' && a.sharing === b.sharing
    && !(rules.keepSides && isSide(a.side) && isSide(b.side) && a.side !== b.side))
  const clashes = (party: Party, others: Party[]) => others.filter(other => meets(party, other) ? !together(party, other) : !rules.reuse)
  const fits = (party: Party, room: Room, others: Party[]) => !clashes(party, others).length && most(party, others) <= room.beds + rules.extra
  const cost = (party: Party, index: number) => {
    const room = rooms[index], others = inRoom[index], near = others.filter(other => meets(party, other)), peak = most(party, others)
    let total = ownerCost[owner(party, room, rules.borrow)] + Math.max(0, room.beds - peak) * 14 + Math.max(0, peak - room.beds) * 90
    // Short stays go in rooms booked for few nights, which keeps the others for long stays.
    total += others.length ? -35 : (length(room.from, room.to) - length(party.from, party.to)) * 3
    if (near.some(other => other.family === party.family)) total -= 60
    if (near.some(other => other.labels.some(label => party.labels.includes(label)))) total -= 25
    if (byFamily.get(party.family)!.some(other => other !== party && at.has(other) && rooms[at.get(other)!].hotel === room.hotel)) total -= 30
    return total
  }
  const put = (party: Party, index: number) => { inRoom[index] = [...inRoom[index], party]; at.set(party, index) }
  const drop = (party: Party) => { const index = at.get(party)!; inRoom[index] = inRoom[index].filter(other => other !== party); at.delete(party) }
  // Each look at a room is counted, so a very large wedding still ends in good time.
  let looks = 0
  const best = (party: Party, not: Set<number>) => {
    let found = -1, least = Infinity
    looks += rooms.length
    rooms.forEach((room, index) => {
      if (not.has(index) || !could(party, room) || !fits(party, room, inRoom[index])) return
      const value = cost(party, index)
      if (value < least) { least = value; found = index }
    })
    return found
  }
  for (const party of parties) if (party.pin >= 0) put(party, party.pin)
  const reach = new Map(parties.map(party => [party, party.pin >= 0 ? 0 : rooms.filter(room => could(party, room)).length]))
  const stay = (party: Party) => length(party.from, party.to), size = (party: Party) => party.people.length
  // The hardest to place go first, measured three ways.
  const orders = [
    (a: Party, b: Party) => reach.get(a)! - reach.get(b)! || size(b) - size(a) || stay(b) - stay(a),
    (a: Party, b: Party) => size(b) * stay(b) - size(a) * stay(a) || reach.get(a)! - reach.get(b)!,
    (a: Party, b: Party) => a.from - b.from || size(b) - size(a) || stay(b) - stay(a),
  ]
  let missed: Party[] = []
  for (const party of parties.filter(party => party.pin < 0).sort((a, b) => orders[order](a, b) || a.id.localeCompare(b.id))) {
    const index = best(party, new Set())
    if (index >= 0) put(party, index)
    else missed.push(party)
  }
  // Make space: those in the way move out if all of them can go elsewhere, up to three moves deep.
  const makeSpace = (party: Party, depth: number, not: Set<number>): boolean => {
    if (looks > 100_000) return false
    const direct = best(party, not)
    if (direct >= 0) { put(party, direct); return true }
    if (!depth) return false
    for (let index = 0; index < rooms.length; index++) {
      looks++
      if (not.has(index) || !could(party, rooms[index])) continue
      const others = inRoom[index], out = clashes(party, others)
      const rest = others.filter(other => !out.includes(other) && meets(party, other) && other.pin < 0).sort((a, b) => size(a) - size(b))
      while (rest.length && !fits(party, rooms[index], others.filter(other => !out.includes(other)))) out.push(rest.shift()!)
      if (!out.length || out.length > 3 || out.some(other => other.pin >= 0) || !fits(party, rooms[index], others.filter(other => !out.includes(other)))) continue
      const rows = [...inRoom], places = new Map(at)
      out.forEach(drop)
      put(party, index)
      const next = new Set([...not, index])
      if (out.every(other => makeSpace(other, depth - 1, next))) return true
      rows.forEach((row, place) => { inRoom[place] = row })
      at.clear()
      places.forEach((place, other) => at.set(other, place))
    }
    return false
  }
  missed = missed.filter(party => !makeSpace(party, 3, new Set()))
  // Tidy: a party alone in a room joins others when a bed is free for them there.
  const alone = rooms.map((_, index) => index).filter(index => inRoom[index].length === 1 && inRoom[index][0].pin < 0)
    .sort((a, b) => size(inRoom[a][0]) - size(inRoom[b][0]) || a - b)
  for (const index of alone) {
    if (inRoom[index].length !== 1) continue
    const party = inRoom[index][0]
    drop(party)
    const choices = rooms.flatMap((room, other) => other !== index && inRoom[other].length && could(party, room) && fits(party, room, inRoom[other]) && most(party, inRoom[other]) <= room.beds
      && owner(party, room, rules.borrow) <= owner(party, rooms[index], rules.borrow) ? [[cost(party, other), other]] : []).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    put(party, choices[0]?.[1] ?? index)
  }
  const nightsMissed = missed.reduce((total, party) => total + party.here.reduce((sum, count, night) => sum + count * nights[night], 0), 0)
  const peak = (list: Party[]) => Math.max(0, ...nights.map((_, night) => list.reduce((count, party) => count + party.here[night], 0)))
  const borrowed = rooms.filter((room, index) => inRoom[index].some(party => party.pin < 0 && owner(party, room, rules.borrow) === 4)).length
  const mattresses = rooms.reduce((total, room, index) => total + Math.max(0, peak(inRoom[index]) - Math.max(room.beds, peak(inRoom[index].filter(party => party.pin >= 0)))), 0)
  const used = inRoom.filter(list => list.length).length
  return { inRoom, missed, borrowed, mattresses, used, score: [nightsMissed, borrowed, mattresses, used] }
}

// Fills the rooms, leaving some of each side's or group's empty when asked. A
// room is held back only where too few would be empty anyway: first those that
// are empty, then those with the fewest people. Rooms people are kept in stay as they are.
export function fillRooms(guests: PlanGuest[], stays: Stays, rooms: FillRoom[], rules: FillRules, refit?: Refit): Fill {
  const kept = new Set(rooms.flatMap(room => room.keep)), spare = rules.spare ?? 0
  const asked = rules.guess === false ? guests.filter(guest => kept.has(guest.id) || !stays.get(guest.id)?.guess) : guests
  let fill = fillAll(asked, stays, rooms, rules, refit)
  const held = new Set<string>()
  for (let round = 0; spare && round < 4; round++) {
    const before = held.size
    for (const group of new Set(rooms.map(room => room.for))) {
      const people = (room: FillRoom) => fill.rooms.get(room.id)?.length ?? 0
      const own = rooms.filter(room => room.for === group && !room.keep.length)
      if (own.filter(room => !people(room)).length >= spare) continue
      own.sort((a, b) => Number(held.has(b.id)) - Number(held.has(a.id)) || people(a) - people(b) || a.beds - b.beds).slice(0, spare).forEach(room => held.add(room.id))
    }
    if (held.size === before) break
    fill = fillAll(asked, stays, rooms.filter(room => !held.has(room.id)), rules, refit)
  }
  return { ...fill, rooms: new Map(rooms.map(room => [room.id, fill.rooms.get(room.id) ?? []])), held: [...held] }
}

// Guests still without one whose dates are guessed are then
// tried on the nights of each kind of booking, as the guess may be what is wrong.
function fillAll(guests: PlanGuest[], stays: Stays, rooms: FillRoom[], rules: FillRules, refit?: Refit): Fill {
  let best = fillOnce(guests, stays, rooms, rules)
  if (!refit) return best
  const kinds = new Map(rooms.map(room => [room.nights.from + '|' + room.nights.to, room.nights]))
  for (const nights of [...kinds.values()].slice(0, 8)) {
    const tried = new Map(best.stays)
    for (const id of best.missed.flatMap(party => party.guests)) {
      const stay = stays.get(id)!, other = stay.guess ? refit(id, nights) : stay
      if (other.from !== stay.from || other.to !== stay.to) tried.set(id, other)
    }
    if (![...tried].some(([id, stay]) => stay !== best.stays.get(id))) continue
    const next = fillOnce(guests, tried, rooms, rules)
    if (waiting(next) >= waiting(best)) continue
    // Those it didn't help go back to their first guess.
    const back = next.missed.flatMap(party => party.guests).filter(id => tried.get(id) !== stays.get(id))
    if (!back.length) { best = next; continue }
    for (const id of back) tried.set(id, stays.get(id)!)
    const settled = fillOnce(guests, tried, rooms, rules)
    if (waiting(settled) < waiting(best)) best = settled
  }
  return best
}

function fillOnce(guests: PlanGuest[], stays: Stays, rooms: FillRoom[], rules: FillRules): Fill {
  const setting = setUp(guests, stays, rooms)
  // A family is first split to fit the largest room it could have.
  const sizes = new Map([...setting.families].map(([family, people]) => {
    const whole = setting.party(family, people)
    const beds = setting.rooms.filter(room => owner(whole, room, rules.borrow) < never && setting.stay(people[0]).from >= room.from && setting.stay(people[0]).to <= room.to).map(room => room.beds)
    return [family, Math.max(1, ...beds)]
  }))
  const attempt = (sizes: Map<string, number>) => {
    const parties = [...setting.pinned, ...[...setting.families.keys()].flatMap(family => split(setting, family, sizes.get(family)!))]
    return [0, 1, 2].map(order => solve(setting, parties, rules, order)).reduce((best, next) => better(next.score, best.score) ? next : best)
  }
  let result = attempt(sizes)
  // Families still without a room are tried in smaller parties, or one larger where a mattress is allowed.
  let tries = guests.length > 300 ? 9 : 0
  for (const family of new Set(result.missed.map(party => party.family))) {
    const people = setting.families.get(family)!.length, size = sizes.get(family)!
    if (people < 2) continue
    for (const other of [Math.ceil(Math.min(people, size) / 2), size - 1, ...(rules.extra ? [size + rules.extra] : [])]) {
      if (other < 1 || other === size || tries >= 12 || !result.missed.some(party => party.family === family)) continue
      tries++
      const next = attempt(new Map([...sizes, [family, other]]))
      if (better(next.score, result.score)) { result = next; sizes.set(family, other) }
    }
  }
  const ids = (parties: Party[]) => parties.flatMap(party => party.people.map(guest => guest.id))
  return { rooms: new Map(rooms.map((room, index) => [room.id, [...new Set([...room.keep, ...ids(result.inRoom[index])])]])), stays,
    missed: result.missed.map(party => ({ guests: ids([party]), from: setting.days[party.from], to: setting.days[party.to], for: party.share })),
    borrowed: result.borrowed, mattresses: result.mattresses, used: result.used, score: result.score, held: [] }
}

const waiting = (fill: Fill) => fill.missed.reduce((total, party) => total + party.guests.length, 0)

// What would settle a shortage. Each choice is tried, and given only when it leaves fewer people without a room.
export function remedies(guests: PlanGuest[], stays: Stays, rooms: FillRoom[], rules: FillRules, now: Fill, refit?: Refit): Remedy[] {
  if (!now.missed.length) return []
  const found: Remedy[] = []
  const attempt = (kind: Remedy['kind'], change: Partial<FillRules>) => {
    const fill = fillRooms(guests, stays, rooms, { ...rules, ...change }, refit)
    if (waiting(fill) < waiting(now)) found.push({ kind, fill, left: waiting(fill), book: [] })
  }
  if (now.held.length) attempt('spare', { spare: 0 })
  if (!rules.borrow) attempt('borrow', { borrow: true })
  if (!rules.reuse) attempt('reuse', { reuse: true })
  if (!rules.extra) attempt('mattress', { extra: 1 })
  // A new room for each party still waiting; those who can share leave some of them unused.
  const more: FillRoom[] = [], open = rooms.filter(room => !now.held.includes(room.id))
  let fill = now
  for (let round = 0; round < 4 && fill.missed.length; round++) {
    for (const party of fill.missed) {
      more.push({ id: 'new:' + more.length, hotel: '', beds: Math.max(2, party.guests.length), for: party.for, nights: { from: party.from, to: party.to }, keep: [] })
    }
    fill = fillRooms(guests, stays, [...open, ...more], { ...rules, spare: 0 }, refit)
  }
  const book = more.filter(room => fill.rooms.get(room.id)!.length).map(room => ({ beds: room.beds, for: room.for, from: room.nights.from, to: room.nights.to }))
  if (waiting(fill) < waiting(now)) found.push({ kind: 'book', fill, left: waiting(fill), book })
  return found
}
