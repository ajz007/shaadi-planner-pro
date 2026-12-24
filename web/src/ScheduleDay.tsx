import type { ReactNode } from 'react'
import { entryStart as start, showDate, startOf } from './ScheduleBoard'
import type { ScheduleEntry } from './ScheduleBoard'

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

// Everyone an entry is known to need: its required people, and whoever looks after it.
function peopleIn(entry: ScheduleEntry, personLabel: (id: string) => string) {
  return new Set([...(entry.required ?? []).map(personLabel), entry.owner].filter(Boolean))
}

// Whether two entries are on at the same time. One without a duration counts from the moment it starts.
function overlap(a: ScheduleEntry, b: ScheduleEntry) {
  return start(a) < Math.max(end(b), start(b) + 1) && start(b) < Math.max(end(a), start(a) + 1)
}

const isDone = (entry: ScheduleEntry) => entry.status.toLowerCase() === 'done'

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

// What is on now and next, then one day's events in order, each with its own overlap alerts.
// now is the wedding's local time, like 2027-02-14T18:30.
export function ScheduleDay({ entries, visible, days, date, now, chooseDay, editHref, personLabel, print }: {
  entries: ScheduleEntry[]; visible: ScheduleEntry[]; days: string[]; date: string; now: string
  chooseDay: (date: string) => void; editHref?: (id: string) => string; personLabel: (id: string) => string
  // The day's printout. It stays outside the folded board, which a browser leaves out when printing.
  print: ReactNode
}) {
  const today = now.slice(0, 10)
  const { current } = nowAndNext(entries, now)
  const position = days.indexOf(date)
  const clashes = new Map(visible.map(entry => [entry.id, visible.filter(other => other !== entry && !isDone(entry) && !isDone(other) && overlap(entry, other))]))
  const overlapping = visible.filter(entry => clashes.get(entry.id)!.length).length
  const unmeasured = visible.length > 1 ? visible.filter(entry => entry.duration === null).length : 0

  return <>
    <NowAndNext entries={entries} now={now} />
    <section className="focus-card" aria-label="Day view">
      <div className="schedule-days">
        <button type="button" className="focus-secondary" aria-label="Previous day" disabled={position <= 0} onClick={() => chooseDay(days[position - 1])}>‹</button>
        <label><span className="focus-sr-only">Day</span><select value={date} onChange={event => chooseDay(event.target.value)}>
          {days.map(day => <option key={day} value={day}>{day === today ? 'Today · ' : ''}{showDate(day)}</option>)}</select></label>
        <button type="button" className="focus-secondary" aria-label="Next day" disabled={position >= days.length - 1} onClick={() => chooseDay(days[position + 1])}>›</button>
      </div>
      <p className={overlapping ? 'schedule-alert' : 'focus-note'} role="status">{visible.length} {visible.length === 1 ? 'event' : 'events'}
        {overlapping ? ' · ' + overlapping + ' overlapping' : ' · no overlaps found'}
        {unmeasured > 0 && ' · ' + unmeasured + ' without a length, so an overlap could be missed'}</p>
      <ol className="schedule-day">{visible.map(entry => {
        const people = peopleIn(entry, personLabel)
        const required = (entry.required ?? []).map(personLabel)
        return <li key={entry.id} className={current.includes(entry) ? 'is-now' : undefined}>
          <div className="schedule-time"><strong>{entry.date === date ? entry.time : '00:00'}</strong>
            <small>{entry.duration === null ? 'length not set' : 'to ' + clockAt(end(entry))}</small></div>
          <div>
            <h3>{entry.name}{isDone(entry) && <small> · Done</small>}</h3>
            <p>{entry.place || 'Venue not set'}</p>
            {entry.date !== date && <p>Started {showDate(entry.date)} at {entry.time}</p>}
            {(entry.owner || required.length > 0) && <p>{[entry.owner && 'Owner: ' + entry.owner, required.length > 0 && 'Needed: ' + required.join(', ')].filter(Boolean).join(' · ')}</p>}
            {clashes.get(entry.id)!.map(other => {
              const shared = [...peopleIn(other, personLabel)].filter(person => people.has(person))
              return <p className="schedule-alert" key={other.id}>{shared.length > 0 ? <><strong>{shared.join(', ')}</strong> also down for </> : 'Same time as '}
                {other.name}, {hours(other)}</p>
            })}
          </div>
          {editHref && <a href={editHref(entry.id)} aria-label={'Edit ' + entry.name}>Edit</a>}
        </li>
      })}</ol>
      {print}
    </section>
  </>
}
