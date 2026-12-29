// Room planning for the accommodation planner: who needs a room, a proposed
// sharing for a given number of beds per room, and warnings for a room's
// mix of guests. Rules only ever warn: organizers may make any combination.

export type Gender = '' | 'male' | 'female'
export type PlanGuest = { id: string; name: string; household: string; side: string; rsvp: string; stayRequired: string
  gender: Gender; child: boolean; labels?: string[]; arrivalDate?: string; departureDate?: string; phone?: string }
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

// Warnings for one room. Nothing here stops a combination.
export function roomWarnings(room: { beds: number; guests: string[] }, byId: Map<string, PlanGuest>, rules: PlanRules): string[] {
  const guests = room.guests.map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest))
  const warnings: string[] = []
  if (guests.length > room.beds) warnings.push(guests.length + ' guests for ' + room.beds + (room.beds === 1 ? ' bed' : ' beds'))
  const first = (guest: PlanGuest) => guest.name.trim().split(/\s+/)[0]
  for (const guest of guests) {
    const others = guests.filter(other => familyOf(other) !== familyOf(guest))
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
  const sides = new Set(guests.map(guest => guest.side.toLowerCase()).filter(side => side === 'bride' || side === 'groom'))
  if (rules.keepSides && sides.size > 1) warnings.push('The bride’s and groom’s sides share this room')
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

// The side using a room: 'bride' or 'groom' when only that side's guests are
// in it, or '' when it is empty, shared by both, or has no side known.
export function sideOf(room: { guests: string[] }, byId: Map<string, PlanGuest>): '' | 'bride' | 'groom' {
  const sides = room.guests.map(id => byId.get(id)?.side.toLowerCase())
  const bride = sides.includes('bride'), groom = sides.includes('groom')
  return bride === groom ? '' : bride ? 'bride' : 'groom'
}

export type SideRooms = { rooms: number; used: number }

// How a hotel's rooms divide between the sides, given how many are the
// bride's; the rest are the groom's. `unclear` counts rooms in use that
// belong to neither count. One side may use more rooms than it has.
export function splitRooms(rooms: { guests: string[] }[], brideRooms: number, byId: Map<string, PlanGuest>) {
  const share = Math.min(brideRooms, rooms.length)
  const used = (side: string) => rooms.filter(room => room.guests.length && sideOf(room, byId) === side).length
  return { bride: { rooms: share, used: used('bride') }, groom: { rooms: rooms.length - share, used: used('groom') }, unclear: used('') }
}
