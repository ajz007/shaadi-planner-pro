import { dayLabel, groupName } from './roomPlan'
import type { Night } from './roomPlan'

const weekday = (date: string) => new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
const count = (number: number, one: string, many: string) => number + ' ' + (number === 1 ? one : many)
// More rooms than this are drawn as a bar rather than a square each.
const mostSquares = 30

// Rooms and people for each night, for everyone or for one group.
export function RoomNights({ nights, groups, group, onGroup, title, note, onGuests }: {
  nights: Night[]; groups: { group: string; rooms: number }[]; group: string | undefined; onGroup: (group: string | undefined) => void; title: string; note: string
  // Shows who is staying on a night.
  onGuests?: (night: string) => void
}) {
  if (!nights.length) return null
  return <section className="room-nights-view" aria-labelledby="room-nights-title">
    {groups.length > 0 && <div className="guest-summary" role="group" aria-label="Rooms for">
      <button type="button" className="focus-secondary" aria-pressed={group === undefined} onClick={() => onGroup(undefined)}>Everyone</button>
      {groups.map(item => <button type="button" className="focus-secondary" key={item.group} aria-pressed={group === item.group}
        onClick={() => onGroup(item.group)}><strong>{item.rooms}</strong> {groupName(item.group)}</button>)}</div>}
    <h3 id="room-nights-title">{title}</h3>
    <ul className="room-nights-list">{nights.map(night => {
      const free = night.rooms - night.used
      return <li key={night.night} className={night.without || night.toBook ? 'is-short' : undefined}>
        <strong>{dayLabel(night.night)}</strong> <small>{weekday(night.night)} night</small>
        {night.rooms + night.toBook > mostSquares
          ? <span className="room-nights-bar" aria-hidden="true"><span style={{ width: (night.rooms ? night.used / night.rooms * 100 : 0) + '%' }} /></span>
          : <span className="room-nights-squares" aria-hidden="true">{Array.from({ length: night.rooms + night.toBook }, (_, index) =>
            <i key={index} className={index < night.used ? 'is-used' : index < night.rooms ? undefined : 'is-missing'} />)}</span>}
        <b>{!night.rooms ? 'No rooms' : free ? free + ' free of ' + night.rooms : night.rooms === 1 ? '1 room, in use' : 'All ' + night.rooms + ' in use'}</b>
        {night.people > 0 && onGuests ? <button type="button" className="focus-secondary" aria-label={'See the ' + count(night.people, 'person', 'people') + ' staying on ' + dayLabel(night.night)} onClick={() => onGuests(night.night)}>{count(night.people, 'person', 'people')} staying</button>
          : <span>{count(night.people, 'person', 'people')} staying</span>}
        {night.without > 0 && <span className="is-problem">{night.without} without a room</span>}
        {night.toBook > 0 && <span className="is-problem">{count(night.toBook, 'room', 'rooms')} to book</span>}
        {night.mattresses > 0 && <span className="is-mattress">{count(night.mattresses, 'extra mattress', 'extra mattresses')}</span>}
      </li>
    })}</ul>
    {note && <p className="focus-note">{note}</p>}
  </section>
}
