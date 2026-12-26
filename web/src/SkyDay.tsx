import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import { PrintSection } from './PlanActions'
import { ErrorNotice, EmptyNotice, SavedNotice } from './Notices'
import { pickupOpen, pickupRoute } from './PickupCard'
import type { Pickup } from './PickupCard'
import { NowLine } from './ScheduleDay'
import { showDate, startOf } from './ScheduleBoard'
import type { ScheduleEntry } from './ScheduleBoard'
import { dayRange, freeTime, isDark, isDone, minuteOf, overlaps, partOfDay, peopleIn, peopleUnknown, phoneSky, sideBySide, skyColours, timeOf as clock } from './skyPlan'
import { useWorkspaceData } from './WorkspaceData'
import './sky-day.css'

const fullDay = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const hours = (entry: ScheduleEntry) => entry.time + (entry.duration === null ? '' : '–' + clock(minuteOf(entry.time) + entry.duration))
const list = (names: string[]) => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
// The board can't tell whether a call sheet was shared, so it says what happens if one was.
const callSheetNote = (vendor: string) => 'If you shared a call sheet with ' + vendor + ', it will show the change.'
const kind = (entry: ScheduleEntry) => isDone(entry) ? 'is-done' : entry.source === 'Function' ? 'is-function' : entry.source === 'Pickup' ? 'is-pickup' : ''

// The day's pickups, from the Transportation page. One without a date and time has no place in a day.
function pickupEntries(pickups: Pickup[]): ScheduleEntry[] {
  return pickups.filter(pickup => pickup.status !== 'Cancelled' && /^\d{4}-\d\d-\d\d$/.test(pickup.date) && /^\d\d:\d\d$/.test(pickup.time)).map(pickup => ({
    id: 'pickup-' + pickup.id, name: 'Pickup: ' + (pickup.passengers.length ? pickup.passengers[0].name + (pickup.passengers.length > 1 ? ' + ' + (pickup.passengers.length - 1) : '') : pickup.pickupPoint || 'no passengers yet'),
    date: pickup.date, time: pickup.time, place: pickupRoute(pickup), owner: pickup.owner, status: pickup.status, source: 'Pickup', duration: null, required: null,
    note: pickupOpen(pickup) && pickup.driverConfirmed !== 'Yes' ? 'Driver not confirmed' : '',
  }))
}

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1000px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1000px)')
    const change = () => setWide(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return wide
}

function Diya() {
  return <svg viewBox="0 0 34 34" width="30" height="30" aria-hidden="true"><path d="M17 3c5 6 5 11 0 15c-5-4-5-9 0-15z" fill="#ffd25a" /><path d="M17 9c2 3 2 6 0 8c-2-2-2-5 0-8z" fill="#fff6d6" />
    <path d="M3 19h28c-1 7-7 11-14 11S4 26 3 19z" fill="#b4431f" /><path d="M3 19h28l-1 4H4z" fill="#d9632f" /></svg>
}

// Temples along the bottom of the sky, repeated to its width.
function Skyline() {
  const temple = (x: number, width: number, height: number) => <g key={x} transform={`translate(${x} ${90 - height})`}>
    <path fill="currentColor" d={`M0 ${height}V${height * .58}C${width * .12} ${height * .25} ${width * .36} ${height * .1} ${width / 2} 0C${width * .64} ${height * .1} ${width * .88} ${height * .25} ${width} ${height * .58}V${height}Z`} />
    <path stroke="currentColor" strokeWidth="2" d={`M${width / 2} 0v-9`} /><path fill="#f2a71b" d={`M${width / 2} -9l8 3l-8 3z`} />
    <path fill="#f2a71b" d={`M${width * .4} ${height}v-${height * .18}a${width * .1} ${width * .1} 0 0 1 ${width * .2} 0v${height * .18}z`} /></g>
  return <svg className="sky-line" width="100%" height="90" aria-hidden="true"><defs><pattern id="sky-temples" width="300" height="90" patternUnits="userSpaceOnUse">
    {temple(2, 44, 44)}{temple(50, 62, 72)}{temple(118, 38, 38)}{temple(162, 76, 80)}{temple(244, 50, 54)}</pattern></defs><rect width="100%" height="90" fill="url(#sky-temples)" /></svg>
}

// What to change, and nothing else. A length is minutes, or the words it was written in when a change is undone.
export type EntryChange = { time?: string; duration?: number | string | null; status?: string }

type Card = { entry: ScheduleEntry; from: number; to: number; column: number; columns: number }

/** One day of a wedding under its own sky, from morning to night: downwards on a phone, and across, a row for each place, on a computer. */
export function SkyDay({ planned, wedding, now, save, editHref, pickupsHref, personLabel }: {
  planned: ScheduleEntry[]; wedding: { id: string; name: string }
  // The wedding's local time, like 2027-02-14T18:30.
  now: string
  // Saves a function's or an activity's time, length or status, and returns the change that undoes it. Left out where nothing can be changed.
  save?: (id: string, change: EntryChange) => Promise<EntryChange>
  editHref?: (id: string) => string; pickupsHref: string; personLabel: (id: string) => string
}) {
  const { request } = useWorkspaceData()
  const [pickups, setPickups] = useState<Pickup[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    request<Pickup[]>('/weddings/' + wedding.id + '/transportation', undefined, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setPickups(rows) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [request, wedding.id, attempt])

  const wide = useWide()
  const [chosenDay, setDay] = useState('')
  const [chosenPerson, setPerson] = useState('')
  // time is where a card was dropped, waiting to be saved.
  const [open, setOpen] = useState({ id: '', time: '' })
  // Setting the missing lengths goes from one event to the next.
  const [filling, setFilling] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<{ text: string; undo?: () => void }>()
  const latestSave = useRef(save)
  useEffect(() => { latestSave.current = save })
  const show = (id: string, time = '') => { setError(''); setOpen({ id, time }) }
  const dayRow = useRef<HTMLDivElement>(null)

  const entries = [...planned, ...pickupEntries(pickups)]
  // An entry that runs past midnight is on the next day too.
  const daysOf = (entry: ScheduleEntry) => entry.duration !== null && minuteOf(entry.time) + entry.duration > 1440
    ? [entry.date, new Date((startOf(entry.date) + 1440) * 60_000).toISOString().slice(0, 10)] : [entry.date]
  const days = [...new Set(entries.flatMap(daysOf))].sort()
  const today = now.slice(0, 10)
  // Opens on today, or the next day a function or activity is on. A family arriving early doesn't move it.
  const plannedDays = [...new Set((planned.length ? planned : entries).flatMap(daysOf))].sort()
  const date = days.includes(chosenDay) ? chosenDay : plannedDays.find(day => day >= today) ?? plannedDays.at(-1) ?? ''
  useEffect(() => {
    const row = dayRow.current
    const day = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (row && day) row.scrollLeft = day.offsetLeft - (row.clientWidth - day.offsetWidth) / 2
  }, [date])
  const retry = failed && <ErrorNotice onRetry={() => setAttempt(count => count + 1)}>Could not load the pickups, so they are missing here.</ErrorNotice>
  if (!date) return <>{retry}<EmptyNotice>No functions or activities with a scheduled date and time yet.</EmptyNotice></>

  const visible = entries.filter(entry => daysOf(entry).includes(date))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const people = [...new Set(visible.flatMap(entry => peopleIn(entry, personLabel)))].sort()
  const person = people.includes(chosenPerson) ? chosenPerson : ''
  const pairs = overlaps(visible, personLabel)
  const clashes = pairs.filter(pair => pair.shared.length > 0)
  const clashing = new Set(clashes.flatMap(pair => [pair.a.id, pair.b.id]))
  const unmeasured = visible.length > 1 ? visible.filter(entry => entry.duration === null && entry.source !== 'Pickup').length : 0
  const unconfirmed = visible.filter(entry => entry.note).length
  const spans = visible.map(entry => ({ entry, ...partOfDay(entry, date) }))
  const range = dayRange(spans)
  const minuteNow = date === today ? minuteOf(now.slice(11)) : -1
  const shownNow = minuteNow >= range.from && minuteNow <= range.to
  const ticks = Array.from({ length: (range.to - range.from) / 60 + 1 }, (_, index) => range.from + index * 60)
  const current = visible.find(entry => entry.id === open.id)
  const missing = visible.filter(entry => entry.duration === null && entry.source !== 'Pickup')

  async function change(entry: ScheduleEntry, next: EntryChange, undoing = false) {
    if (!latestSave.current) return false
    setBusy(true)
    setError('')
    setSaved(undefined)
    try {
      const before = await latestSave.current(entry.id, next)
      const text = undoing ? entry.name + ' is back as it was.' : next.status !== undefined ? entry.name + (isDone({ ...entry, status: next.status }) ? ' marked done.' : ' marked not done.')
        : next.time !== undefined ? entry.name + ' moved to ' + next.time + '.' : entry.name + ' saved.'
      setSaved({ text, undo: undoing ? undefined : () => void change(entry, before, true) })
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the change.')
      return false
    } finally { setBusy(false) }
  }
  // Only a run-sheet activity is moved in one tap: guests see a function's time.
  const fixes = new Map(!save ? [] : clashes.flatMap(({ a, b }) => {
    const entry = [a, b].filter(item => item.source === 'Run sheet' && item.date === date && item.duration !== null).sort((x, y) => x.duration! - y.duration!)[0]
    const time = entry && freeTime(entry, visible, personLabel, minuteNow)
    return time ? [[a.id + b.id, { entry, time }] as const] : []
  }))

  const card: DrawCard = ({ entry }, style, narrow, drag) => {
    const names = peopleIn(entry, personLabel)
    return <button type="button" key={entry.id} style={{ ...style, ...drag?.style }} {...drag?.handlers} onClick={() => { if (!drag?.moved()) show(entry.id) }}
      className={['sky-card', kind(entry), Number(style.height) < 90 && 'is-short', clashing.has(entry.id) && 'is-clash', person && !names.includes(person) && 'is-faded'].filter(Boolean).join(' ')}>
      <strong>{isDone(entry) && '✓ '}{entry.name}</strong>
      <span>{drag?.time ? 'Move to ' + drag.time : entry.date === date ? hours(entry) : 'Since ' + entry.time + ' the day before'}{entry.note ? ' · ' + entry.note : !narrow && entry.place && ' · ' + entry.place}</span>
      {clashing.has(entry.id) && <span className="focus-sr-only">Clashes with another event</span>}
    </button>
  }
  const heading = 'Sky for ' + fullDay.format(new Date(date + 'T00:00:00Z'))
  const shared = { spans, range, ticks, card, date, minuteNow: shownNow ? minuteNow : -1, heading }

  return <div className="sky-day">
    {retry}
    <section aria-label="Day view">
      <div className="sky-bar">
        <h2>{fullDay.format(new Date(date + 'T00:00:00Z'))}</h2>
        {days.length > 1 && <div className="sky-chips" ref={dayRow} role="group" aria-label="Day">{days.map(day =>
          <button type="button" key={day} aria-pressed={day === date} onClick={() => { setDay(day); setError('') }}>{day === today ? 'Today' : showDate(day)}</button>)}</div>}
        {people.length > 0 && <div className="sky-chips" role="group" aria-label="Follow a person"><span aria-hidden="true">Follow</span>{people.map(name =>
          <button type="button" key={name} aria-pressed={name === person} onClick={() => setPerson(name === person ? '' : name)}>{name}</button>)}</div>}
      </div>
      <NowLine entries={planned} now={now} />
      <div role="status">
        {clashes.length > 0 && <ul className="sky-clashes">{clashes.map(({ a, b, shared }) => <li key={a.id + b.id}>
          <span><strong>{list(shared)}</strong> {shared.length > 1 ? 'are' : 'is'} down for {a.name} and {b.name} at the same time.
            {fixes.get(a.id + b.id)?.entry.vendor && <small>{callSheetNote(fixes.get(a.id + b.id)!.entry.vendor!)}</small>}</span>
          {fixes.has(a.id + b.id) && <button type="button" disabled={busy} onClick={() => { const { entry, time } = fixes.get(a.id + b.id)!; void change(entry, { time }) }}>
            Move {fixes.get(a.id + b.id)!.entry.name} to {fixes.get(a.id + b.id)!.time}</button>}
          <button type="button" className="is-quiet" onClick={() => show(b.id)}>See {b.name}</button></li>)}</ul>}
        <p className="sky-summary">{visible.length} {visible.length === 1 ? 'event' : 'events'}
          {clashes.length === 0 && (pairs.some(({ a, b }) => peopleUnknown(a) || peopleUnknown(b)) ? ' · some at the same time, and it isn’t set who they all need'
            : pairs.length ? ' · some at the same time, but nobody is needed twice' : visible.length > 1 && ' · nothing overlaps')}
          {unmeasured > 0 && ' · ' + unmeasured + ' without a length, so a clash could be missed'}
          {unconfirmed > 0 && ' · ' + unconfirmed + (unconfirmed === 1 ? ' pickup' : ' pickups') + ' without a confirmed driver'}</p>
        {save && missing.length > 0 && <button type="button" className="focus-secondary" onClick={() => { setFilling(true); show(missing[0].id) }}>
          {missing.length === 1 ? 'Set its length' : 'Set the ' + missing.length + ' missing lengths'}</button>}
        {saved && <div className="sky-saved"><SavedNotice>{saved.text}</SavedNotice>
          {saved.undo && <button type="button" className="focus-secondary" disabled={busy} onClick={saved.undo}>Undo</button>}</div>}
        {!current && <ErrorNotice>{error}</ErrorNotice>}
      </div>
      {wide ? <AcrossSky {...shared} followed={person} personLabel={personLabel} drop={save && ((entry, time) => show(entry.id, time))} /> : <DownSky {...shared} />}
      <PrintSection title="Schedule Board" weddingName={wedding.name} filters={showDate(date)}
        columns={['Event', 'Source', 'Start', 'Duration', 'Venue', 'People']}
        records={visible.map(entry => [entry.name, entry.source, entry.date === date ? entry.time : 'Continues after midnight',
          entry.duration === null ? entry.source === 'Pickup' ? '' : 'Unknown' : entry.duration + ' min', entry.place, peopleIn(entry, personLabel).join(', ')])} />
    </section>
    {current && <EventDetails key={current.id + open.time} entry={current} people={peopleIn(current, personLabel)} startAt={open.time} busy={busy} error={error}
      close={() => { setError(''); setOpen({ id: '', time: '' }); setFilling(false) }}
      othersFor={draft => overlaps([draft, ...visible.filter(entry => entry !== current)], personLabel).filter(pair => pair.a === draft).map(pair => ({ entry: pair.b, shared: pair.shared }))}
      save={save && current.source !== 'Pickup' ? async next => {
        if (!await change(current, next)) return
        const following = filling && missing.find(entry => entry !== current)
        if (following) show(following.id)
        else { setOpen({ id: '', time: '' }); setFilling(false) }
      } : undefined}
      edit={current.source === 'Pickup' ? { href: pickupsHref, label: 'Open pickups' } : editHref ? { href: editHref(current.id), label: save ? 'All details' : 'Edit' } : undefined} />}
  </div>
}

type Drag = { style?: CSSProperties; time?: string; moved: () => boolean; handlers: Partial<Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (event: PointerEvent<HTMLElement>) => void>> }
type DrawCard = (card: Card, style: CSSProperties, narrow: boolean, drag?: Drag) => ReactNode
type SkyProps = {
  spans: { entry: ScheduleEntry; from: number; to: number }[]; range: { from: number; to: number }; ticks: number[]
  card: DrawCard; date: string; minuteNow: number; heading: string
}

const leastHeight = 72
const minuteHeight = 1.25

function DownSky({ spans, range, ticks, card, minuteNow, heading }: SkyProps) {
  const plan = phoneSky(spans, range.from, minuteHeight, leastHeight)
  const top = (minute: number) => 14 + plan.top(minute)
  const height = top(range.to) + 100
  const colours = skyColours(range.from, range.to, minute => top(minute) + 'px')
  return <div className="sky sky-down" role="group" aria-label={heading} style={{ height, background: `linear-gradient(${colours})` }}>
    {range.from < 720 && range.to > 760 && <i className="sky-sun" style={{ top: top(720) - 38 }} />}
    {range.to > 1080 && <i className="sky-sun is-low" style={{ top: top(1058) - 48 }} />}
    {range.to > 1200 && <i className="sky-stars" style={{ top: top(1170), bottom: 0 }} />}
    <Skyline />
    <i className="sky-garland" />
    {ticks.map(minute => <span key={minute} className={'sky-hour' + (isDark(minute) ? ' is-night' : '')} style={{ top: top(minute) }} aria-hidden="true">{clock(minute)}</span>)}
    {minuteNow >= 0 && <div className="sky-now" style={{ top: top(minuteNow) }}><Diya /><span>Now {clock(minuteNow)}</span></div>}
    <div className="sky-cards">{plan.cards.map(item => card(item, {
      top: 14 + item.y, height: item.height,
      left: item.column / item.columns * 100 + '%', width: `calc(${100 / item.columns}% - 4px)`,
    }, item.columns > 1))}</div>
  </div>
}

const rowHeight = 78

function AcrossSky({ spans, range, ticks, card, date, minuteNow, heading, followed, personLabel, drop }: SkyProps & {
  followed: string; personLabel: (id: string) => string
  // Where a card was dropped with the mouse. Nothing is saved yet: a function's time is on guests' links too.
  drop?: (entry: ScheduleEntry, time: string) => void
}) {
  const sky = useRef<HTMLDivElement>(null)
  const grab = useRef<{ id: string; x: number; moved: boolean }>(undefined)
  const [dragged, setDragged] = useState<{ id: string; x: number; time: string }>()
  const dragFor = (entry: ScheduleEntry): Drag | undefined => {
    if (!drop || entry.source === 'Pickup' || entry.date !== date) return undefined
    const mine = dragged?.id === entry.id ? dragged : undefined
    return {
      time: mine?.time, style: mine && { transform: `translateX(${mine.x}px)`, zIndex: 2 },
      moved: () => { const moved = !!grab.current?.moved; grab.current = undefined; return moved },
      handlers: {
        onPointerDown: event => {
          grab.current = undefined
          if (event.pointerType === 'touch' || event.button !== 0) return
          grab.current = { id: entry.id, x: event.clientX, moved: false }
          event.currentTarget.setPointerCapture(event.pointerId)
        },
        onPointerMove: event => {
          const from = grab.current
          if (!from || !event.buttons || !sky.current) return
          const x = event.clientX - from.x
          if (!from.moved && Math.abs(x) < 6) return
          from.moved = true
          const minute = minuteOf(entry.time) + x / sky.current.clientWidth * (range.to - range.from)
          setDragged({ id: entry.id, x, time: clock(Math.max(0, Math.min(1425, Math.round(minute / 15) * 15))) })
        },
        onPointerUp: () => {
          if (mine && mine.time !== entry.time) drop(entry, mine.time)
          setDragged(undefined)
        },
        onPointerCancel: () => { grab.current = undefined; setDragged(undefined) },
      },
    }
  }
  const length = range.to - range.from
  // Every hour keeps enough width for a short event's name; a long day scrolls sideways instead of squeezing.
  const width = Math.max(760, length / 60 * 52)
  const left = (minute: number) => (minute - range.from) / length * 100
  // A place's events share its row, and every pickup shares one.
  const laneOf = (entry: ScheduleEntry) => entry.source === 'Pickup' ? 'Pickups' : entry.place || 'Place not set'
  const lanes = [...new Set(spans.map(({ entry }) => laneOf(entry)))]
  // The time a short event's card covers.
  const room = 108 / width * length
  let next = 44
  const rows = lanes.map(name => {
    const cards = sideBySide(spans.filter(({ entry }) => laneOf(entry) === name)
      // A card that begins just before the sky ends moves left, to stay whole.
      .map(span => ({ ...span, from: Math.min(span.from, range.to - room) })), room)
    const tall = Math.max(...cards.map(item => item.column)) + 1
    const row = { name, cards, top: next, height: tall * rowHeight + 8 }
    next += row.height + 10
    return row
  })
  const middle = new Map(rows.flatMap(row => row.cards.map(item => [item.entry.id, row.top + 4 + item.column * rowHeight + rowHeight / 2 - 2] as const)))
  // A garland through everything one person is needed for, in order.
  const stops = followed ? spans.filter(({ entry }) => peopleIn(entry, personLabel).includes(followed)) : []
  const thread = stops.map((stop, index) => {
    const x = left(stop.from) * 10, y = middle.get(stop.entry.id)!, end = left(Math.max(stop.to, stop.from + 15)) * 10
    const before = stops[index - 1]
    if (!before) return `M${x} ${y}L${end} ${y}`
    const fromX = left(Math.max(before.to, before.from + 15)) * 10, half = (fromX + x) / 2
    return `C${half} ${middle.get(before.entry.id)} ${half} ${y} ${x} ${y}L${end} ${y}`
  }).join('')
  const height = next + 90
  return <div className="sky-across" role="group" aria-label={heading}>
    <div className="sky-places" style={{ height }}>{rows.map(row => <h3 key={row.name} style={{ top: row.top, height: row.height }}>{row.name}</h3>)}</div>
    <div className="sky-scroll" tabIndex={0} role="region" aria-label="The day's hours, scroll sideways for later ones">
      <div className={'sky' + (drop ? ' is-movable' : '')} ref={sky} style={{ height, minWidth: width, background: `linear-gradient(90deg, ${skyColours(range.from, range.to, minute => left(minute) + '%')})` }}>
        {range.from < 690 && range.to > 750 && <i className="sky-sun" style={{ left: `calc(${left(720)}% - 38px)`, top: 40 }} />}
        {range.from < 1040 && range.to > 1080 && <i className="sky-sun is-low" style={{ left: `calc(${left(1058)}% - 48px)`, bottom: 20 }} />}
        {range.to > 1200 && <i className="sky-stars" style={{ left: left(Math.max(1170, range.from)) + '%', right: 0, top: 0, bottom: 0 }} />}
        <Skyline />
        {rows.map(row => <i key={row.name} className="sky-lane" style={{ top: row.top, height: row.height }} />)}
        {ticks.slice(0, -1).map(minute => <span key={minute} className={'sky-hour' + (isDark(minute) ? ' is-night' : '')} style={{ left: left(minute) + '%' }} aria-hidden="true">{clock(minute)}</span>)}
        {thread && <svg className="sky-thread" viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" aria-hidden="true"><path d={thread} /><path d={thread} /></svg>}
        {rows.flatMap(row => row.cards.map(item => card({ ...item, entry: { ...item.entry, name: item.entry.name.replace(/^Pickup: /, '') } }, {
          top: row.top + 4 + item.column * rowHeight, height: rowHeight - 4,
          left: left(item.from) + '%', width: `max(104px, calc(${(item.to - item.from) / length * 100}% - 3px))`,
        }, true, dragFor(item.entry))))}
        {minuteNow >= 0 && <div className="sky-now" style={{ left: left(minuteNow) + '%' }}><Diya /><span>Now {clock(minuteNow)}</span></div>}
      </div>
    </div>
  </div>
}

const lengths = [30, 60, 90, 120, 180]

function EventDetails({ entry, people, othersFor, startAt, save, busy, error, edit, close }: {
  entry: ScheduleEntry; people: string[]; startAt: string
  othersFor: (draft: ScheduleEntry) => { entry: ScheduleEntry; shared: string[] }[]
  save?: (change: EntryChange) => Promise<void>; busy: boolean; error: string
  edit?: { href: string; label: string }; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // The name first, so a phone doesn't open its keyboard or clock before anyone asks.
  useEffect(() => { dialog.current?.showModal(); heading.current?.focus() }, [])
  // Only what was edited here. The rest follows the plan, so a change someone else saved meanwhile is shown and kept.
  const [newTime, setTime] = useState(startAt || undefined)
  const [newLength, setLength] = useState<string>()
  const time = newTime ?? entry.time, length = newLength ?? String(entry.duration ?? '')
  const duration = Number(length) || null
  const changed = time !== entry.time || duration !== entry.duration
  const draft = changed && time ? { ...entry, time, duration } : entry
  const step = (minutes: number) => setTime(clock(Math.max(0, Math.min(1425, minuteOf(time || entry.time) + minutes))))
  return <dialog className="sky-details" ref={dialog} aria-labelledby="sky-details-name" onClose={close}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
    <form onSubmit={event => { event.preventDefault(); if (changed) void save?.({ ...(time !== entry.time && { time }), ...(duration !== entry.duration && { duration }) }) }}>
      <h2 id="sky-details-name" ref={heading} tabIndex={-1}>{entry.name}</h2>
      <p><strong>{showDate(entry.date)} · {hours(draft)}</strong>{draft.duration === null && entry.source !== 'Pickup' && ' · length not set'}</p>
      <p>{entry.place || 'Place not set'}</p>
      {people.length > 0 && <p>People: {people.join(', ')}</p>}
      {(entry.status || entry.note) && <p>{[entry.status, entry.note].filter(Boolean).join(' · ')}</p>}
      {othersFor(draft).map(({ entry: other, shared }) => <p key={other.id} className={shared.length ? 'sky-alert' : 'focus-note'}>
        {shared.length ? list(shared) + (shared.length > 1 ? ' are' : ' is') + ' also down for ' : 'Same time as '}{other.name}, {hours(other)}.</p>)}
      {save && <fieldset className="workspace-fields" disabled={busy}>
        <div className="sky-steps"><label className="focus-field">Start time<input type="time" required value={time} onChange={event => setTime(event.target.value)} /></label>
          <button type="button" className="focus-secondary" onClick={() => step(-15)}>−15 min</button>
          <button type="button" className="focus-secondary" onClick={() => step(15)}>+15 min</button></div>
        <div className="sky-steps is-length"><label className="focus-field">Length in minutes<input type="number" inputMode="numeric" min="1" max="1440" placeholder="Not set" value={length} onChange={event => setLength(event.target.value)} /></label>
          {lengths.map(minutes => <button type="button" className="focus-secondary" key={minutes} aria-pressed={duration === minutes} onClick={() => setLength(String(minutes))}>
            {minutes < 60 ? minutes + ' min' : minutes / 60 + ' h'}</button>)}</div>
        {entry.source === 'Function' && time !== entry.time && <p className="focus-note">Guests with this function on their links will see the new time.</p>}
        {changed && entry.vendor && <p className="focus-note">{callSheetNote(entry.vendor)}</p>}
      </fieldset>}
      <ErrorNotice>{error}</ErrorNotice>
      <div className="focus-actions">
        {save && changed && <button disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
        {save && !changed && entry.source === 'Run sheet' && <button type="button" disabled={busy}
          onClick={() => void save({ status: isDone(entry) ? 'Pending' : 'Done' })}>{isDone(entry) ? 'Mark not done' : 'Mark done'}</button>}
        {edit && <a className="focus-secondary" href={edit.href}>{edit.label}</a>}
        <button type="button" className={save ? 'focus-secondary' : undefined} onClick={() => dialog.current?.close()}>{changed ? 'Cancel' : 'Close'}</button>
      </div>
    </form>
  </dialog>
}
