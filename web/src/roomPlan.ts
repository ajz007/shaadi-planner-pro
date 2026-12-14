// Room planning for the accommodation planner: who needs a room, a proposed
// sharing for a given number of beds per room, and warnings for a room's
// mix of guests. Rules only ever warn: organizers may make any combination.

export type Gender = '' | 'male' | 'female'
export type PlanGuest = { id: string; name: string; household: string; side: string; rsvp: string; stayRequired: string
  gender: Gender; child: boolean; labels?: string[]; arrivalDate?: string; departureDate?: string }
export type PlanRoom = { label: string; beds: number; guests: string[] }
export type PlanRules = { keepSides: boolean }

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
      parts.forEach((part, index) => rooms.push({ label: familyName(family) + (parts.length > 1 ? ' ' + (index + 1) : ''), beds,
        guests: part.map(guest => guest.id) }))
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
    const shared: PlanGuest[][] = []
    for (const family of pool.sort((a, b) => b.length - a.length)) {
      let rest = family
      while (rest.length) {
        const room = shared.find(room => room.length + rest.length <= beds)
        if (room) { room.push(...rest); rest = [] }
        else if (rest.length > beds) { shared.push(rest.slice(0, beds)); rest = rest.slice(beds) }
        else { shared.push([...rest]); rest = [] }
      }
    }
    for (const room of shared) {
      // A room holding one family alone keeps the family's name.
      const one = new Set(room.map(familyOf)).size === 1
      const label = one ? familyName(room) : (group === 'men' ? 'Men’s room ' : 'Women’s room ') + ++counts[group]
      rooms.push({ label: label + (side && !one && sides.size > 1 ? ' · ' + side.replace(/^./, letter => letter.toUpperCase()) : ''), beds,
        guests: room.map(guest => guest.id) })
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
