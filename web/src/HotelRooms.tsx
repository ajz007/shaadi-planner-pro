import { useState } from 'react'
import { Icon } from './Icons'
import { groupName } from './roomPlan'

type Kind = { beds: number; for: string; checkIn: string; checkOut: string }
// A line's rooms when the form was opened, so a change made elsewhere meanwhile is noticed.
type Opened = Kind & { count: number }
// One line of a hotel's rooms: how many of a kind, who they are for, and their nights when not the hotel's.
type RoomLine = Kind & { key: number; was?: Opened; count: string; rate: string; ownNights: boolean; naming: boolean }
export type RoomSet = Kind & { count: number; ratePaise: number; was?: Opened }
type BookedRoom = Kind & { ratePaise?: number }

const kinds: Record<number, string> = { 1: 'Single', 2: 'Double', 3: 'Triple', 4: 'Quad' }
export const roomKind = (beds: number) => kinds[beds] ?? beds + '-bed'
const sizes = Array.from({ length: 12 }, (_, index) => index + 1)

// A choice of who rooms are for, with a box to name a new group.
export function GroupChoice({ value, naming, groups, labels, disabled, label = 'For', onChange, onName }: {
  value: string; naming: boolean; groups: string[]; labels: string[]; disabled?: boolean; label?: string
  onChange: (group: string) => void; onName: (naming: boolean) => void
}) {
  return <>
    <label>{label}<select value={naming ? '+' : value} disabled={disabled} onChange={event => {
      onName(event.target.value === '+')
      if (event.target.value !== '+') onChange(event.target.value)
    }}>
      {[...new Set(['', 'bride', 'groom', ...groups, ...(naming ? [] : [value])])].map(group => <option key={group} value={group}>{groupName(group)}</option>)}
      <option value="+">Another group…</option>
    </select></label>
    {naming && <label>Group name<input defaultValue={value === 'bride' || value === 'groom' ? '' : value} required maxLength={40} list="room-group-labels" placeholder="Band & crew" disabled={disabled} autoFocus
      onBlur={event => { const name = event.target.value.trim(); if (name) onChange(name) }} /></label>}
    {naming && <datalist id="room-group-labels">{labels.map(name => <option key={name} value={name} />)}</datalist>}
  </>
}

const emptyLine = (key: number): RoomLine => ({ key, beds: 2, for: '', checkIn: '', checkOut: '', count: '', rate: '', ownNights: false, naming: false })

// The lines a hotel's rooms make: rooms alike in size, group and nights are one line.
export function useRoomLines(rooms: BookedRoom[]) {
  const [lines, setLines] = useState<RoomLine[]>(() => {
    const found = new Map<string, RoomLine>()
    for (const room of rooms) {
      const kind = { beds: room.beds, for: room.for, checkIn: room.checkIn, checkOut: room.checkOut }
      const id = JSON.stringify(kind)
      const line = found.get(id) ?? { ...emptyLine(found.size), ...kind, was: { ...kind, count: 0 }, count: '0', ownNights: Boolean(kind.checkIn || kind.checkOut) }
      found.set(id, { ...line, was: { ...kind, count: Number(line.count) + 1 }, count: String(Number(line.count) + 1), rate: line.rate || (room.ratePaise ? String(room.ratePaise / 100) : '') })
    }
    const order = [...found.values()].sort((a, b) => a.for.localeCompare(b.for) || a.checkIn.localeCompare(b.checkIn) || a.beds - b.beds)
    return order.length ? order : [emptyLine(0)]
  })
  const total = lines.reduce((sum, line) => sum + Math.floor(Number(line.count) || 0), 0)
  // Lines never filled in are left out.
  const sets = (): RoomSet[] => lines.filter(line => line.was || Number(line.count) > 0).map(line => ({
    beds: line.beds, for: line.for, checkIn: line.ownNights ? line.checkIn : '', checkOut: line.ownNights ? line.checkOut : '',
    count: Math.floor(Number(line.count) || 0), ratePaise: Math.round(Number(line.rate || 0) * 100), ...(line.was && { was: line.was }) }))
  return { lines, setLines, total, sets }
}

export function RoomLines({ lines, setLines, groups, labels, hotelNights }: {
  lines: RoomLine[]; setLines: (change: (lines: RoomLine[]) => RoomLine[]) => void; groups: string[]; labels: string[]
  hotelNights: { checkIn: string; checkOut: string }
}) {
  const change = (key: number, more: Partial<RoomLine>) => setLines(current => current.map(line => line.key === key ? { ...line, ...more } : line))
  return <fieldset className="room-lines"><legend>Rooms you have here</legend>
    <p className="focus-note">Each line is rooms that are alike. Use another line for rooms that are for someone else, or booked on other nights.</p>
    {lines.map((line, index) => <div key={line.key} className="room-line" role="group" aria-label={'Rooms, line ' + (index + 1)}>
      <label className="room-line-small">Rooms<input type="number" min={0} max={500} inputMode="numeric" placeholder="0" value={line.count} onChange={event => change(line.key, { count: event.target.value })} /></label>
      <label>Size<select value={line.beds} onChange={event => change(line.key, { beds: Number(event.target.value) })}>
        {sizes.map(beds => <option key={beds} value={beds}>{roomKind(beds)}{beds <= 4 && ' (' + beds + (beds === 1 ? ' bed)' : ' beds)')}</option>)}</select></label>
      <GroupChoice value={line.for} naming={line.naming} groups={groups} labels={labels}
        onChange={group => change(line.key, { for: group })} onName={naming => change(line.key, { naming })} />
      <label className="room-line-small">₹ per night<input type="number" min={0} max={1000000} inputMode="numeric" placeholder="Optional" value={line.rate} onChange={event => change(line.key, { rate: event.target.value })} /></label>
      <label className="room-line-nights"><input type="checkbox" checked={line.ownNights} onChange={event => change(line.key, event.target.checked
        ? { ownNights: true, checkIn: line.checkIn || hotelNights.checkIn, checkOut: line.checkOut || hotelNights.checkOut } : { ownNights: false })} /> Different nights from the hotel’s</label>
      {line.ownNights && <>
        <label className="room-line-half">Check-in<input type="date" required value={line.checkIn} onChange={event => change(line.key, { checkIn: event.target.value })} /></label>
        <label className="room-line-half">Check-out<input type="date" required value={line.checkOut} ref={input => input?.setCustomValidity(line.checkIn && line.checkOut && line.checkOut <= line.checkIn ? 'Check-out is after check-in.' : '')}
          onChange={event => change(line.key, { checkOut: event.target.value })} /></label>
      </>}
    </div>)}
    <button type="button" className="focus-secondary" onClick={() => setLines(current => [...current, emptyLine(Math.max(...current.map(line => line.key)) + 1)])}><Icon name="add" />Add another line</button>
  </fieldset>
}
