import { entryStart as start, showDate, startOf } from './ScheduleBoard'
import type { ScheduleEntry } from './ScheduleBoard'
import { isDone } from './skyPlan'

const end = (entry: ScheduleEntry) => start(entry) + (entry.duration ?? 0)
const clockAt = (minutes: number) => new Date(minutes * 60_000).toISOString().slice(11, 16)
const hours = (entry: ScheduleEntry) => entry.time + (entry.duration === null ? '' : '–' + clockAt(end(entry)))

function away(entry: ScheduleEntry, now: number, today: string) {
  const days = (startOf(entry.date) - startOf(today)) / 1440
  if (days > 1) return 'in ' + days + ' days'
  const minutes = start(entry) - now
  if (days === 1 && minutes >= 720) return 'tomorrow'
  if (minutes < 60) return 'in ' + minutes + ' min'
  return 'in ' + Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '')
}

// now is the wedding's local time, like 2027-02-14T18:30.
export function nowAndNext(entries: ScheduleEntry[], now: string) {
  const minute = startOf(now.slice(0, 10)) + Number(now.slice(11, 13)) * 60 + Number(now.slice(14, 16))
  const open = entries.filter(entry => !isDone(entry)).sort((a, b) => start(a) - start(b))
  const current = open.filter(entry => start(entry) <= minute && end(entry) > minute)
  // Without a length nobody knows when it ends, so it stays in view for a few hours after it starts.
  const started = open.filter(entry => entry.duration === null && start(entry) < minute && start(entry) > minute - 180)
  const upcoming = open.filter(entry => start(entry) > minute || (start(entry) === minute && entry.duration === null))
  return { minute, current, started, next: upcoming.filter(entry => start(entry) === start(upcoming[0])) }
}

// The same, in a line for each: the Schedule Board gives the room to the day itself.
export function NowLine({ entries, now }: { entries: ScheduleEntry[]; now: string }) {
  const today = now.slice(0, 10)
  const { minute, current, started, next } = nowAndNext(entries, now)
  const names = (items: ScheduleEntry[]) => items.map(entry => entry.name).join(', ')
  return <div className="sky-next" role="group" aria-label="Now and next">
    {current.length > 0 && <p>On now: <strong>{names(current)}</strong></p>}
    {started.length > 0 && <p>Started, end time not set: <strong>{names(started)}</strong></p>}
    {next.length > 0 && <p>Next, {away(next[0], minute, today)}: <strong>{names(next)}</strong></p>}
    {!current.length && !started.length && !next.length && <p>Nothing more is scheduled.</p>}
  </div>
}

export function NowAndNext({ entries, now }: { entries: ScheduleEntry[]; now: string }) {
  const today = now.slice(0, 10)
  const { minute, current, started, next } = nowAndNext(entries, now)
  const highlight = (entry: ScheduleEntry, label: string) => <div className="schedule-next-event" key={entry.id}>
    <p>{label}</p>
    <h2>{entry.name}</h2>
    <p><strong>{entry.date === today ? 'Today' : showDate(entry.date)} · {hours(entry)}</strong></p>
    <p>{entry.place || 'Venue not set'}</p>
  </div>

  return <section className="focus-card schedule-next" aria-label="Now and next">
    {current.map(entry => highlight(entry, 'On now'))}
    {started.map(entry => highlight(entry, 'Started · end time not set'))}
    {next.map(entry => highlight(entry, 'Next · ' + away(entry, minute, today)))}
    {!current.length && !started.length && !next.length && <p>Nothing more is scheduled.</p>}
  </section>
}
