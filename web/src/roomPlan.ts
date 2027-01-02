// Room planning for the accommodation planner: who needs a room, a proposed
// sharing for a given number of beds per room, and warnings for a room's
// mix of guests. Rules only ever warn: organizers may make any combination.

export type Gender = '' | 'male' | 'female'
export type PlanGuest = { id: string; name: string; household: string; side: string; rsvp: string; stayRequired: string
  gender: Gender; child: boolean; labels?: string[]; arrivalDate?: string; arrivalTime?: string; departureDate?: string; phone?: string }
export type PlanRoom = { label: string; beds: number; guests: string[] }
// keepSides: the bride's and groom's sides don't share. friends: guests who
// share a Guest List label share men's and women's rooms first. fitBeds: each
// room is booked for the people in it, so a 3-per-room plan has doubles for
// couples, rather than every room having the same beds.
export type PlanRules = { keepSides: boolean; friends?: boolean; fitBeds?: boolean }

// Guests who need a room: those who asked for a stay and haven't declined.
export function needsRoom(guest: PlanGuest) {
  return guest.stayRequired.toLowerCase() === 'yes' && guest.rsvp.toLowerCase() !== 'declined'
}

// The household a guest belongs to; a guest with none is their own family.
export const familyOf = (guest: PlanGuest) => guest.household.trim().toLowerCase() || 'guest:' + guest.id

// Who can share with other families: grown men (and boys of 16 and over)
// with other men; women and girls with other women and girls. Boys under 16,
// and anyone whose gender isn't known yet, stay with their own family.
type Group = 'men' | 'women' | 'family'
function groupOf(guests: PlanGuest[]): Group {
  if (guests.every(guest => guest.gender === 'male' && !guest.child)) return 'men'
  if (guests.every(guest => guest.gender === 'female')) return 'women'
  return 'family'
}

function familyName(guests: PlanGuest[]) {
  const household = guests[0].household.trim()
  if (household) return /family$/i.test(household) ? household : household + ' family'
  return guests[0].name.trim()
}

// Splits people into rooms of at most `beds`, as evenly as possible: 7 into
// 3s gives 3, 2, 2 rather than 3, 3, 1.
function splitEvenly<T>(people: T[], beds: number): T[][] {
  const rooms = Math.ceil(people.length / beds)
  const parts: T[][] = []
  let start = 0
  for (let index = 0; index < rooms; index++) {
    const size = Math.ceil((people.length - start) / (rooms - index))
    parts.push(people.slice(start, start + size))
    start += size
  }
  return parts
}

// A proposed sharing: families keep to themselves (split evenly when larger
// than a room); families of only men, or only women and girls, share with
// others of the same kind, packed largest first. With keepSides, the bride's
// and groom's sides don't share.
export function planRooms(guests: PlanGuest[], beds: number, rules: PlanRules): PlanRoom[] {
  const families = new Map<string, PlanGuest[]>()
  for (const guest of guests.filter(needsRoom)) {
    const key = familyOf(guest)
    families.set(key, [...(families.get(key) ?? []), guest])
  }
  const rooms: PlanRoom[] = []
  const pools = new Map<string, PlanGuest[][]>()
  const sorted = [...families.values()].sort((a, b) => a[0].side.localeCompare(b[0].side) || b.length - a.length
    || familyName(a).localeCompare(familyName(b)))
  for (const family of sorted) {
    const group = groupOf(family)
    // A family that fills its rooms exactly has nothing to share.
    if (group === 'family' || family.length % beds === 0) {
      const parts = splitEvenly(family, beds)
      parts.forEach((part, index) => rooms.push({ label: familyName(family) + (parts.length > 1 ? ' ' + (index + 1) : ''),
        beds: rules.fitBeds ? part.length : beds, guests: part.map(guest => guest.id) }))
      continue
    }
    const key = group + (rules.keepSides ? ':' + family[0].side.toLowerCase() : '')
    pools.set(key, [...(pools.get(key) ?? []), family])
  }
  // Men's and women's rooms: first fit, largest family first, keeping each
  // family together when it fits and splitting it only when it can't.
  const counts = { men: 0, women: 0 }
  // Name the side on shared rooms only when both sides have them.
  const sides = new Set([...pools.keys()].map(key => key.split(':')[1] ?? ''))
  for (const [key, pool] of pools) {
    const group = key.split(':')[0] as 'men' | 'women'
    const side = key.split(':')[1]
    // With friends, families sharing a label are packed next to each other;
    // that arrangement is kept only when it needs no more rooms than packing
    // by size alone, so putting friends together never costs a room.
    const bySize = packShared(pool, beds, false)
    const shared = rules.friends ? [packShared(pool, beds, true), bySize].sort((a, b) => a.length - b.length)[0] : bySize
    for (const room of shared) {
      // A room holding one family alone keeps the family's name.
      const one = new Set(room.map(familyOf)).size === 1
      const label = one ? familyName(room) : (group === 'men' ? 'Men’s room ' : 'Women’s room ') + ++counts[group]
      rooms.push({ label: label + (side && !one && sides.size > 1 ? ' · ' + side.replace(/^./, letter => letter.toUpperCase()) : ''),
        beds: rules.fitBeds ? room.length : beds, guests: room.map(guest => guest.id) })
    }
  }
  return rooms
}

// Warnings for one room. Nothing here stops a combination. People share a
// room only when their nights meet. More people than beds is not a warning:
// the planner shows the extra mattresses instead.
export function roomWarnings(room: { guests: string[] }, byId: Map<string, PlanGuest>, rules: PlanRules, stays: Map<string, Stay>, booked?: Booking): string[] {
  const guests = room.guests.map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest))
  const warnings: string[] = []
  const first = (guest: PlanGuest) => guest.name.trim().split(/\s+/)[0]
  const together = (a: PlanGuest, b: PlanGuest) => meet(stays.get(a.id) ?? always, stays.get(b.id) ?? always)
  for (const guest of guests) {
    if (booked?.checkIn && ((guest.arrivalDate && guest.arrivalDate < booked.checkIn) || (guest.departureDate && guest.departureDate <= booked.checkIn))) {
      warnings.push(first(guest) + ' stays before this room is booked, from ' + dayLabel(booked.checkIn))
    }
    if (booked?.checkOut && ((guest.departureDate && guest.departureDate > booked.checkOut) || (guest.arrivalDate && guest.arrivalDate >= booked.checkOut))) {
      warnings.push(first(guest) + ' stays after this room’s check-out on ' + dayLabel(booked.checkOut))
    }
    // Dates taken from the rest of the family can fall outside the booking too.
    const stay = stays.get(guest.id)
    if (stay && !guest.arrivalDate && booked?.checkIn && stay.from !== always.from && stay.from < booked.checkIn) {
      warnings.push(first(guest) + ' may arrive on ' + dayLabel(stay.from) + ' with their family, but this room is booked from ' + dayLabel(booked.checkIn))
    }
    if (stay && !guest.departureDate && booked?.checkOut && stay.to !== always.to && stay.to > booked.checkOut) {
      warnings.push(first(guest) + ' may leave on ' + dayLabel(stay.to) + ' with their family, but this room is booked until ' + dayLabel(booked.checkOut))
    }
    const others = guests.filter(other => familyOf(other) !== familyOf(guest) && together(guest, other))
    if (!others.length) continue
    if (guest.gender === 'female' && others.some(other => other.gender === 'male')) {
      warnings.push(first(guest) + ' shares with men from another family')
    } else if (guest.gender === 'male' && guest.child) {
      warnings.push(first(guest) + ' is under 16 and shares with another family')
    } else if (!guest.gender) {
      warnings.push('Check ' + first(guest) + ': man or woman? They share with another family')
    }
  }
  if (guests.length && guests.every(guest => guest.child)) warnings.push('Only children in this room')
  const side = (guest: PlanGuest) => guest.side.toLowerCase()
  if (rules.keepSides && guests.some(guest => side(guest) === 'bride' && guests.some(other => side(other) === 'groom' && together(guest, other)))) {
    warnings.push('The bride’s and groom’s sides share this room')
  }
  for (const guest of guests) if (!needsRoom(guest)) warnings.push(first(guest) + ' no longer needs a stay')
  return [...new Set(warnings)]
}

const maleWords = /\b(shri|sri|mr|master|uncle|mama|chacha|chachaji|tau|tauji|nana|nanaji|dada|dadaji|bhaiya|bhai|brother|son|nephew|grandfather|grandpa|jija|jijaji|fufa|fufaji|mausa|mausaji|papa|father|husband|groom)\b\.?/i
const femaleWords = /\b(smt|shrimati|mrs|ms|miss|kumari|km|sushri|aunty|auntie|aunt|mami|chachi|tai|taiji|nani|dadi|didi|sister|daughter|niece|grandmother|grandma|bua|buaji|mausi|bhabhi|maa|mother|wife|bride)\b\.?/i

// A suggestion only, from honorifics and relationship words in the name or
// labels ("Smt. Sunita Sharma", "Ramesh Mama"). The organizer confirms it.
export function guessGender(guest: PlanGuest): { gender: Gender; child: boolean } | undefined {
  const text = [guest.name, ...(guest.labels ?? [])].join(' ')
  const male = maleWords.test(text), female = femaleWords.test(text)
  if (male === female) return undefined
  // "Master" is a boy; "Kumari" can be any unmarried girl or woman, and girls share as women anyway.
  return { gender: male ? 'male' : 'female', child: /\bmaster\b/i.test(text) }
}

// Guests whose gender matters for this plan: unknown, and in a room with
// another family, or in a family small enough to share.
export function needsCheck(guests: PlanGuest[], beds: number): PlanGuest[] {
  const sizes = new Map<string, number>()
  for (const guest of guests.filter(needsRoom)) sizes.set(familyOf(guest), (sizes.get(familyOf(guest)) ?? 0) + 1)
  return guests.filter(guest => needsRoom(guest) && !guest.gender && (sizes.get(familyOf(guest)) ?? 0) % beds !== 0)
}

// Packs families that may share (all men, or all women and girls) into rooms
// of `beds`: first fit, keeping a family together when it fits. With
// friends, a family goes first to a room with someone sharing one of its
// Guest List labels, and families are taken by label, then largest first;
// otherwise largest first.
function packShared(pool: PlanGuest[][], beds: number, friends: boolean): PlanGuest[][] {
  const labelsOf = (people: PlanGuest[]) => new Set(people.flatMap(guest => guest.labels ?? []))
  const firstLabel = (family: PlanGuest[]) => [...labelsOf(family)].sort()[0] ?? '\uffff'
  const order = friends
    ? (a: PlanGuest[], b: PlanGuest[]) => firstLabel(a).localeCompare(firstLabel(b)) || b.length - a.length
    : (a: PlanGuest[], b: PlanGuest[]) => b.length - a.length
  const shared: PlanGuest[][] = []
  for (const family of [...pool].sort(order)) {
    let rest = family
    while (rest.length) {
      const fits = (room: PlanGuest[]) => room.length + rest.length <= beds
      const mine = labelsOf(rest)
      const room = (friends && mine.size ? shared.find(room => fits(room) && [...labelsOf(room)].some(label => mine.has(label))) : undefined)
        ?? shared.find(fits)
      if (room) { room.push(...rest); rest = [] }
      else if (rest.length > beds) { shared.push(rest.slice(0, beds)); rest = rest.slice(beds) }
      else { shared.push([...rest]); rest = [] }
    }
  }
  return shared
}

// How many rooms of each size a plan needs, largest first: [[3, 8], [2, 5]].
export function roomSizes(rooms: { beds: number }[]): [number, number][] {
  const sizes = new Map<number, number>()
  for (const room of rooms) sizes.set(room.beds, (sizes.get(room.beds) ?? 0) + 1)
  return [...sizes].sort((a, b) => b[0] - a[0])
}

// Dates are text like 2027-02-14, which sorts by day. A stay runs from its
// first night to the day of leaving. With nothing known, it covers every night.
export type Stay = { from: string; to: string }
export type Booking = { checkIn: string; checkOut: string }
const always: Stay = { from: '0000-01-01', to: '9999-12-31' }
export const shiftDay = (date: string, days: number) => {
  const day = new Date(date + 'T00:00:00Z')
  if (Number.isNaN(day.getTime())) return ''
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}
export const dayLabel = (date: string) => date && date !== always.from && date !== always.to
  ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')) : ''

// Someone who arrives before 6 am sleeps there at the end of the night before,
// which the hotel counts as that night. With hold, their stay starts then.
export const arrivesEarly = (guest: PlanGuest) => Boolean(guest.arrivalDate && guest.arrivalTime && guest.arrivalTime < '06:00')
export const holdEarly = (guest: PlanGuest): PlanGuest => arrivesEarly(guest) ? { ...guest, arrivalDate: shiftDay(guest.arrivalDate!, -1) } : guest

// Where a guest's nights come from when they didn't give both dates.
export type Guess = '' | 'family' | 'functions' | 'booking'

// The nights a guest stays: their own dates, then the one most of their family
// gave, then the functions they are invited to while rooms are booked, then
// the booking's. Arriving and leaving on one day counts as a night. guess says
// which of these stood in for a missing date.
export function guestStay(guest: PlanGuest, family: PlanGuest[], booking: Booking, functions: string[] = []): Stay & { guess: Guess } {
  const usual = (dates: (string | undefined)[], fits: (date: string) => boolean) => {
    const known = dates.filter((date): date is string => Boolean(date && fits(date))).sort()
    return known.sort((a, b) => known.filter(date => date === b).length - known.filter(date => date === a).length)[0]
  }
  const attending = booking.checkIn && booking.checkOut ? functions.filter(date => booking.checkIn <= date && date <= booking.checkOut).sort() : []
  const choose = (...choices: [string | undefined, Guess][]) => choices.find(([date]) => date) as [string, Guess]
  let [from, fromGuess] = choose([guest.arrivalDate, ''], [usual(family.map(person => person.arrivalDate), date => !guest.departureDate || date < guest.departureDate), 'family'],
    [attending.find(date => date < (guest.departureDate || booking.checkOut)), 'functions'], [booking.checkIn, 'booking'], [always.from, 'booking'])
  const lastEvening = attending.length ? shiftDay(attending[attending.length - 1], 1) : ''
  const afterEvents = lastEvening > booking.checkOut ? booking.checkOut : lastEvening
  let [to, toGuess] = choose([guest.departureDate, ''], [usual(family.map(person => person.departureDate), date => date > from), 'family'],
    [afterEvents > from ? afterEvents : '', 'functions'], [booking.checkOut, 'booking'], [always.to, 'booking'])
  if (to <= from) {
    if (guest.arrivalDate || !guest.departureDate) to = shiftDay(from, 1)
    else from = shiftDay(to, -1)
  }
  return { from, to, guess: fromGuess || toGuess }
}
export function stayOf(guest: PlanGuest, family: PlanGuest[], booking: Booking, functions?: string[]): Stay {
  const { from, to } = guestStay(guest, family, booking, functions)
  return { from, to }
}

// The dates that stand in for a guest who gave none: those most rooms for
// their group are booked for, or most rooms of all when the group has none.
export function usualNights(group: string, all: { for: string; nights: Booking }[]): Booking {
  // Rooms without dates say nothing about when guests come.
  const rooms = all.filter(room => room.nights.checkIn || room.nights.checkOut)
  const own = rooms.filter(room => room.for === group), open = rooms.filter(room => !room.for)
  const counts = new Map<string, number>()
  for (const { nights } of own.length ? own : open.length ? open : rooms) {
    const key = nights.checkIn + '|' + nights.checkOut
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const [checkIn = '', checkOut = ''] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0].split('|') ?? []
  return { checkIn, checkOut }
}
// The same for a guest already in a room: the part of those nights the room is booked for.
export function nightsWithin(usual: Booking, room: Booking): Booking {
  const checkIn = usual.checkIn > room.checkIn ? usual.checkIn : room.checkIn
  const checkOut = usual.checkOut && (!room.checkOut || usual.checkOut < room.checkOut) ? usual.checkOut : room.checkOut
  return checkIn && checkOut && checkOut <= checkIn ? room : { checkIn, checkOut }
}

export const meet = (a: Stay, b: Stay) => a.from < b.to && b.from < a.to
export const onNight = (stay: Stay, night: string) => stay.from <= night && night < stay.to

// The most people in a room on any one night, and the extra mattresses needed
// when that is more than its beds, from the first such night to the last.
export function crowding(stays: Stay[], beds: number): { most: number; extra: number; from: string; to: string } {
  const days = [...new Set(stays.flatMap(stay => [stay.from, stay.to]))].sort()
  const counts = days.map(day => stays.filter(stay => onNight(stay, day)).length)
  const most = Math.max(0, ...counts)
  const over = counts.flatMap((count, index) => count > beds ? [index] : [])
  return { most, extra: Math.max(0, most - beds), from: over.length ? days[over[0]] : '', to: over.length ? days[over[over.length - 1] + 1] : '' }
}

// The guests of a room in the order they use it: those there on the same nights
// together, then those who come after a checkout. Unknown dates are left blank.
export function inTurn(guests: string[], stays: Map<string, Stay>): { guests: string[]; checkIn: string; checkOut: string }[] {
  const turns: { guests: string[]; from: string; to: string }[] = []
  const known = guests.map(id => ({ id, ...(stays.get(id) ?? always) })).sort((a, b) => a.from.localeCompare(b.from))
  for (const { id, from, to } of known) {
    const last = turns[turns.length - 1]
    if (last && from < last.to) { last.guests.push(id); if (to > last.to) last.to = to }
    else turns.push({ guests: [id], from, to })
  }
  // Kept in the room's own order, as everywhere else.
  return turns.map(turn => ({ guests: guests.filter(id => turn.guests.includes(id)), checkIn: turn.from === always.from ? '' : turn.from, checkOut: turn.to === always.to ? '' : turn.to }))
}

// Who a room can be for: '' is anyone, 'bride' and 'groom' the sides, and any
// other text a group the organizers named.
export const groupName = (group: string) => group === '' ? 'Anyone' : group === 'bride' ? 'Bride’s side' : group === 'groom' ? 'Groom’s side' : group
// The same inside a sentence, after "for".
export const forGroup = (group: string) => group === '' ? 'anyone' : group === 'bride' || group === 'groom' ? 'the ' + group + '’s side' : group
// The group a guest belongs to: a named one when they have its label in the Guest List, else their side.
export function groupOfGuest(guest: PlanGuest, named: string[]) {
  const labels = (guest.labels ?? []).map(label => label.toLowerCase())
  const side = guest.side.toLowerCase()
  return named.find(group => labels.includes(group.toLowerCase())) ?? (side === 'bride' || side === 'groom' ? side : '')
}

export type NightRoom = { for: string; booked: boolean; nights: Stay; stays: Stay[]; beds: number }
export type Night = { night: string; rooms: number; used: number; toBook: number; people: number; without: number; mattresses: number }

// What each night looks like: booked rooms and how many are in use, rooms in
// use that aren't booked yet, people staying and those without a room, and
// extra mattresses. A wrong year in one guest's date doesn't add nights: they
// stay within ten days of the bookings.
export function nightTable(rooms: NightRoom[], people: { stay: Stay; placed: boolean }[]): Night[] {
  const booked = rooms.filter(room => room.booked).flatMap(room => [room.nights.from, room.nights.to]).filter(day => day !== always.from && day !== always.to).sort()
  if (!booked.length) return []
  const first = shiftDay(booked[0], -10), last = shiftDay(booked[booked.length - 1], 10)
  const nights: Night[] = []
  for (let night = first; night <= last && nights.length < 60; night = shiftDay(night, 1)) {
    const here = rooms.filter(room => room.booked && onNight(room.nights, night))
    const count = (room: NightRoom) => room.stays.filter(stay => onNight(stay, night)).length
    const staying = people.filter(person => onNight(person.stay, night))
    nights.push({ night, rooms: here.length, used: here.filter(count).length, toBook: rooms.filter(room => !room.booked && count(room)).length,
      people: staying.length, without: staying.filter(person => !person.placed).length,
      mattresses: rooms.reduce((total, room) => total + Math.max(0, count(room) - room.beds), 0) })
  }
  const matters = nights.map(night => night.people > 0 || (night.rooms > 0 && night.night >= booked[0] && night.night < booked[booked.length - 1]))
  return nights.slice(Math.max(0, matters.indexOf(true)), matters.lastIndexOf(true) + 1)
}

// Every guest's nights: `free` before they have a room, and `now` within the
// nights of the booked room they are in. Both guess missing dates the same way.
// refit gives a guest's nights if they had a room booked for these nights.
export function allStays(guests: PlanGuest[], rooms: { for: string; booked: boolean; nights: Booking; guests: string[] }[], functions: Record<string, string[]>) {
  const booked = rooms.filter(room => room.booked)
  const named = [...new Set(booked.map(room => room.for).filter(group => group && group !== 'bride' && group !== 'groom'))]
  const families = new Map<string, PlanGuest[]>()
  for (const guest of guests.filter(needsRoom)) families.set(familyOf(guest), [...(families.get(familyOf(guest)) ?? []), guest])
  const roomOf = new Map(booked.flatMap(room => room.guests.map(guest => [guest, room.nights] as const)))
  const usual = new Map<string, Booking>()
  const free = new Map<string, Stay & { guess: Guess }>(), now = new Map<string, Stay & { guess: Guess }>()
  for (const guest of guests) {
    const group = groupOfGuest(guest, named), family = families.get(familyOf(guest)) ?? [], room = roomOf.get(guest.id)
    if (!usual.has(group)) usual.set(group, usualNights(group, booked))
    const nights = usual.get(group)!, stay = guestStay(guest, family, nights, functions[guest.id])
    free.set(guest.id, stay)
    now.set(guest.id, room ? guestStay(guest, family, nightsWithin(nights, room), functions[guest.id]) : stay)
  }
  const byId = new Map(guests.map(guest => [guest.id, guest]))
  const refit = (id: string, room: Stay) => {
    const guest = byId.get(id)!, nights = { checkIn: room.from === always.from ? '' : room.from, checkOut: room.to === always.to ? '' : room.to }
    return guestStay(guest, families.get(familyOf(guest)) ?? [], nightsWithin(usual.get(groupOfGuest(guest, named))!, nights), functions[id])
  }
  return { free, now, refit }
}
