import type { ScheduleEntry } from './ScheduleBoard'

// The Schedule Board's day as minutes from midnight. Kept apart from the screen so it can be tested.

const dayMinutes = 1440
const midnight = (date: string) => Date.parse(date + 'T00:00:00Z') / 60_000
export const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** A length as people write it, in minutes: "90", "90 min", "1 hour", "1.5 hours" or "1h 30m". Null when it isn't exact, like "about an hour". */
export function minutesIn(text = '') {
  const parts = /^(?:(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?))?\s*(?:(\d+)\s*(?:m|mins?|minutes?)?)?$/i.exec(text.trim())
  return parts && Math.round(Number(parts[1] ?? 0) * 60 + Number(parts[2] ?? 0)) || null
}

/** An entry's part of one day. One that began the day before starts at midnight, and one that runs late stops there. */
export function partOfDay(entry: ScheduleEntry, date: string) {
  const start = midnight(entry.date) + minuteOf(entry.time) - midnight(date)
  return { from: Math.max(0, start), to: Math.min(dayMinutes, start + (entry.duration ?? 0)) }
}

export const isDone = (entry: ScheduleEntry) => ['done', 'completed'].includes(entry.status.trim().toLowerCase())

/** Everyone an entry is known to need: its required people, and whoever looks after it. */
export const peopleIn = (entry: ScheduleEntry, personLabel: (id: string) => string) =>
  [...new Set([...(entry.required ?? []).map(personLabel), entry.owner].filter(Boolean))]

/** Pairs that are on at the same time, with the people both need. One without a length counts from the moment it starts. */
export function overlaps(entries: ScheduleEntry[], personLabel: (id: string) => string) {
  const start = (entry: ScheduleEntry) => midnight(entry.date) + minuteOf(entry.time)
  const end = (entry: ScheduleEntry) => start(entry) + Math.max(entry.duration ?? 0, 1)
  const open = entries.filter(entry => !isDone(entry))
  return open.flatMap((a, index) => open.slice(index + 1).flatMap(b => {
    if (start(a) >= end(b) || start(b) >= end(a)) return []
    const people = peopleIn(b, personLabel)
    return [{ a, b, shared: peopleIn(a, personLabel).filter(person => people.includes(person)) }]
  }))
}

/** Whole hours around what is on, so the sky starts and ends close to the first and last event. */
export function dayRange(spans: { from: number; to: number }[]) {
  const first = Math.min(...spans.map(span => span.from))
  const last = Math.max(...spans.map(span => span.to))
  const from = Math.max(0, Math.floor((first - 30) / 60) * 60)
  return { from, to: Math.min(dayMinutes, Math.max(from + 360, Math.ceil((last + 90) / 60) * 60)) }
}

/** Places cards that would cover each other side by side. room is the least time a card takes up on screen. */
export function sideBySide<T extends { from: number; to: number }>(spans: T[], room: number) {
  const placed: (T & { column: number; columns: number; group: number })[] = []
  let group: typeof placed = []
  let groupEnd = -Infinity
  let groups = -1
  for (const span of [...spans].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (span.from >= groupEnd) { group = []; groupEnd = -Infinity; groups++ }
    let column = 0
    while (group.some(other => other.column === column && Math.max(other.to, other.from + room) > span.from)) column++
    const card = { ...span, column, columns: 1, group: groups }
    group.push(card)
    placed.push(card)
    groupEnd = Math.max(groupEnd, span.to, span.from + room)
    const columns = Math.max(...group.map(other => other.column)) + 1
    for (const other of group) other.columns = columns
  }
  return placed
}

/**
 * A phone has the width for two cards side by side. Three or more at once go one below another instead,
 * and the hours they cover get taller to fit them. Everything on the sky is placed with top, so it all still lines up.
 */
export function phoneSky<T extends { from: number; to: number }>(spans: T[], from: number, perMinute: number, least: number) {
  const step = least + 3
  const cards = sideBySide(spans, step / perMinute)
  const crowds = [...new Set(cards.filter(card => card.columns > 2).map(card => card.group))].map(group => {
    const members = cards.filter(card => card.group === group)
    const start = members[0].from
    const end = Math.max(...members.map(card => Math.max(card.to, card.from + step / perMinute)))
    return { group, start, end, extra: Math.max(0, members.length * step - (end - start) * perMinute) }
  })
  const top = (minute: number) => (minute - from) * perMinute
    + crowds.reduce((sum, crowd) => sum + crowd.extra * Math.min(1, Math.max(0, (minute - crowd.start) / (crowd.end - crowd.start))), 0)
  return { top, cards: cards.map(card => {
    const crowd = crowds.find(crowd => crowd.group === card.group)
    if (crowd) return { ...card, column: 0, columns: 1, y: top(crowd.start) + cards.filter(other => other.group === card.group).indexOf(card) * step, height: least }
    return { ...card, y: top(card.from), height: Math.max(least, (card.to - card.from) * perMinute - 3) }
  }) }
}

/** Whether it is still open who an entry needs, so a clash can't be ruled out. */
export const peopleUnknown = (entry: ScheduleEntry) => entry.required === null && (entry.source === 'Function' || !entry.owner)

// The sky's colour through a clear day: about 06:30 sunrise and 17:50 sunset.
const sky: [number, string][] = [[0, '#110e2e'], [300, '#1b1742'], [360, '#4a3672'], [395, '#d9808a'], [440, '#f7bb95'], [540, '#cfe6ec'],
  [720, '#8fcbe8'], [930, '#a8d5e6'], [1020, '#f9d28c'], [1072, '#f08a5b'], [1115, '#93507c'], [1170, '#3a2a63'], [1290, '#1b1742'], [1440, '#110e2e']]
export const skyColours = (from: number, to: number, position: (minute: number) => string) =>
  sky.filter(([minute], index) => (sky[index + 1]?.[0] ?? minute) >= from && (sky[index - 1]?.[0] ?? minute) <= to)
    .map(([minute, colour]) => colour + ' ' + position(minute)).join(', ')
export const isDark = (minute: number) => minute < 385 || minute > 1095

export const timeOf = (minute: number) => String(Math.floor(minute / 60) % 24).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')

/** The nearest start that day, in quarter hours, that needs nobody twice and doesn't share its place. Empty when there is none, or the length isn't known. */
export function freeTime(entry: ScheduleEntry, entries: ScheduleEntry[], personLabel: (id: string) => string, earliest = 0) {
  const { duration } = entry
  if (duration === null) return ''
  const others = entries.filter(other => other.id !== entry.id && (peopleIn(other, personLabel).some(person => peopleIn(entry, personLabel).includes(person))
    || (entry.place && other.place === entry.place)))
  const wanted = minuteOf(entry.time)
  const starts = Array.from({ length: 96 }, (_, index) => index * 15)
    .filter(start => start >= Math.max(earliest, 360) && start + duration <= dayMinutes)
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b)
  const free = starts.find(start => {
    const moved = { ...entry, time: timeOf(start) }
    return others.every(other => !overlaps([moved, other], personLabel).length)
  })
  return free === undefined ? '' : timeOf(free)
}
