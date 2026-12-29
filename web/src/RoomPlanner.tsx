import { useEffect, useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { guessGender, needsCheck, needsRoom, planRooms, roomSizes as sizesOf, roomWarnings, splitRooms } from './roomPlan'
import type { Gender, PlanGuest, PlanRules, SideRooms } from './roomPlan'
import './room-planner.css'
import { ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { Icon } from './Icons'

type Status = '' | 'tentative' | 'confirmed'
type Room = { id: string; label: string; beds: number; guests: string[]; hotelId: string; number: string
  status?: Status; managedBy?: string; ratePaise?: number }
const statusLabels: Record<Status, string> = { '': 'Status not set', tentative: 'Tentative', confirmed: 'Confirmed' }
const nextStatus: Record<Status, Status> = { '': 'tentative', tentative: 'confirmed', confirmed: '' }
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100)
// Nights between check-in and check-out, or 0 when either is missing.
const nightsBetween = (checkIn: string, checkOut: string) => checkIn && checkOut
  ? Math.max(0, Math.round((Date.parse(checkOut + 'T00:00:00Z') - Date.parse(checkIn + 'T00:00:00Z')) / 86400000)) : 0
type Hotel = { id: string; name: string; placeId: string; checkIn: string; checkOut: string; showGuests?: boolean
  // How many of its rooms are the bride's side's, when the two sides divide them; the rest are the groom's.
  brideRooms?: number | null }
const sharingChoices = [2, 3, 4]
// Room sizes a hotel is booked in, by beds.
const roomSizes: [number, string][] = [[1, 'Single'], [2, 'Double'], [3, 'Triple'], [4, 'Quad']]
const shiftDay = (date: string, days: number) => {
  const day = new Date(date + 'T00:00:00Z')
  if (Number.isNaN(day.getTime())) return ''
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}
const dayLabel = (date: string) => date ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')) : ''

// The accommodation planner: see how many rooms each way of sharing needs,
// use one, then move guests between rooms by tapping. Rules only warn.
// onRooms reports how many rooms the planner holds, so the page can fold the older room list away.
export function RoomPlanner({ weddingId, weddingDate = '', places = [], onRooms, canEditBudget = false }: {
  weddingId: string; weddingDate?: string; places?: { id: string; name: string }[]; onRooms?: (count: number) => void
  canEditBudget?: boolean
}) {
  const { request, preview } = useWorkspaceData()
  const path = '/weddings/' + weddingId
  const [guests, setGuests] = useState<PlanGuest[]>()
  const [rooms, setRooms] = useState<Room[]>()
  const [hotels, setHotels] = useState<Hotel[]>([])
  const [importable, setImportable] = useState(0)
  // The hotel being added ('new') or edited.
  const [hotelForm, setHotelForm] = useState<string>()
  const [hotelPlace, setHotelPlace] = useState('')
  const [notice, setNotice] = useState('')
  // Nights for the room-nights in the comparison, until a hotel's dates say otherwise.
  const [nights, setNights] = useState<number>()
  const [beds, setBeds] = useState(3)
  const [rules, setRules] = useState<PlanRules>({ keepSides: true, friends: true, fitBeds: true })
  const [planning, setPlanning] = useState(false)
  const [selected, setSelected] = useState<string>()
  // Dragging a guest with a mouse: who is being dragged, and the room it is over ('' for out of rooms, 'new' for a new room).
  const [dragging, setDragging] = useState<string>()
  const [over, setOver] = useState<string>()
  const [renaming, setRenaming] = useState<string>()
  // The room whose details are open to change; the others read as a few lines.
  const [editingRoom, setEditingRoom] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'' | 'free' | 'check'>('')
  const [hotelsOpen, setHotelsOpen] = useState(false)
  // Set when the Accommodation budget already holds a different amount, so changing it takes a second tap.
  const [budgetCheck, setBudgetCheck] = useState<{ from: number; to: number }>()
  const [error, setError] = useState('')

  async function load(signal?: AbortSignal) {
    const [list, saved] = await Promise.all([request<PlanGuest[]>(path + '/guests', undefined, signal),
      request<{ rooms: Room[]; hotels?: Hotel[]; importable?: number }>(path + '/rooms', undefined, signal)])
    if (signal?.aborted) return
    setGuests(list)
    setRooms(saved.rooms)
    onRooms?.(saved.rooms.length)
    setHotels(saved.hotels ?? [])
    setImportable(saved.importable ?? 0)
    if (!saved.rooms.length) setPlanning(true)
  }

  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).catch(failure => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [path, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(task: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    setNotice('')
    try { await task(); await load() }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.') }
    finally { setBusy(false) }
  }

  const byId = useMemo(() => new Map((guests ?? []).map(guest => [guest.id, guest])), [guests])
  const staying = useMemo(() => (guests ?? []).filter(needsRoom), [guests])
  const plans = useMemo(() => new Map(sharingChoices.map(size => [size, planRooms(guests ?? [], size, rules)])), [guests, rules])
  const checks = useMemo(() => needsCheck(guests ?? [], beds), [guests, beds])
  if (!guests || !rooms) return <section className="focus-card room-planner"><h2>Room planner</h2>
    {error ? <ErrorNotice onRetry={retry}>{error}</ErrorNotice> : <LoadingNotice>Loading guests and rooms…</LoadingNotice>}</section>

  const placed = new Set(rooms.flatMap(room => room.guests))
  const unplaced = staying.filter(guest => !placed.has(guest.id))
  const freeBeds = rooms.reduce((total, room) => total + Math.max(0, room.beds - room.guests.length), 0)
  const roomOf = (guest: string) => rooms.find(room => room.guests.includes(guest))
  const firstName = (id: string) => byId.get(id)?.name.trim().split(/\s+/)[0] ?? 'Guest'

  function choosePlan(size: number) {
    const booked = rooms!.filter(room => room.hotelId).length
    const unsettled = needsCheck(guests ?? [], size).length
    const questions = [
      unsettled ? unsettled + (unsettled === 1 ? ' guest is' : ' guests are') + ' not marked as a man, woman or child yet, so this plan keeps them with their own family.' : '',
      rooms!.length ? 'Use this plan in place of your current rooms? Names and moves you made are lost.'
        + (booked ? ' Your ' + booked + ' booked hotel rooms stay, empty: fit the new plan into them afterwards.' : '') : 'Use this plan anyway?',
    ]
    if ((unsettled || rooms!.length) && !window.confirm(questions.filter(Boolean).join('\n\n'))) return
    void run(async () => {
      await request(path + '/rooms/plan', { rooms: plans.get(size) })
      setBeds(size)
      setPlanning(false)
    })
  }

  const move = (guest: string, room: string, onlyFree = false) => request(path + '/rooms/move', { guest, room, beds, ...(onlyFree && { onlyFree }) })

  // Tapping a guest picks them up; tapping a room puts them there; tapping
  // another guest swaps the two.
  function tapGuest(id: string) {
    if (preview || busy) return
    if (!selected || selected === id) { setSelected(selected === id ? undefined : id); return }
    setSelected(undefined)
    swap(selected, id)
  }

  function swap(first: string, second: string) {
    const from = roomOf(first)?.id ?? '', to = roomOf(second)?.id ?? ''
    if (first === second || from === to) return
    void run(async () => { await move(first, to); await move(second, from) })
  }

  // Drag and drop does the same as tapping, for a mouse: drop a guest on a
  // room to move them there, or on another guest to swap the two. Phones
  // and tablets keep tapping, which browsers do not turn into drags.
  function endDrag() { setDragging(undefined); setOver(undefined) }
  const dropZone = (room: string) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!dragging || (roomOf(dragging)?.id ?? '') === room) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (over !== room) setOver(room)
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(current => current === room ? undefined : current)
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      const guest = dragging
      endDrag()
      if (guest && (roomOf(guest)?.id ?? '') !== room) void run(() => move(guest, room))
    },
  })

  function moveTo(room: string, onlyFree = false) {
    if (!selected) return
    const guest = selected
    setSelected(undefined)
    void run(async () => {
      try { await move(guest, room, onlyFree) }
      // Someone else may have taken the last bed: show the rooms as they are now, with the reason.
      catch (failure) { if (onlyFree) await load(); throw failure }
    })
  }

  function saveProfile(guest: PlanGuest, gender: Gender, child = false) {
    void run(() => request(path + '/rooms/profiles', { guests: [{ id: guest.id, gender, child }] }))
  }

  function applySuggestions() {
    const profiles = checks.flatMap(guest => { const guess = guessGender(guest); return guess ? [{ id: guest.id, ...guess }] : [] })
    if (profiles.length) void run(() => request(path + '/rooms/profiles', { guests: profiles }))
  }

  const chip = (id: string, withDate = false) => {
    const guest = byId.get(id)
    const label = guest ? guest.name : 'Removed guest'
    return <button key={id} type="button" className="room-guest" aria-pressed={selected === id} disabled={busy || preview}
      draggable={!busy && !preview} onClick={() => tapGuest(id)}
      // The drop areas appear a moment later: changing the page during dragstart can cancel the drag in Chrome.
      onDragStart={event => { event.dataTransfer.setData('text/plain', id); event.dataTransfer.effectAllowed = 'move'; setTimeout(() => { setSelected(undefined); setDragging(id) }) }}
      onDragEnd={endDrag}
      onDragOver={event => { if (dragging && dragging !== id) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'; setOver(undefined) } }}
      onDrop={event => { if (!dragging) return; event.preventDefault(); event.stopPropagation(); const guest = dragging; endDrag(); swap(guest, id) }}>
      <span>{label}</span>{guest?.gender && <small>{guest.gender === 'male' ? (guest.child ? 'boy' : 'man') : guest.child ? 'girl' : 'woman'}</small>}
      {withDate && <small>{guest?.arrivalDate ? 'from ' + dayLabel(guest.arrivalDate) : 'no arrival date'}</small>}
    </button>
  }

  const suggested = checks.filter(guest => guessGender(guest))
  const saveRoom = (room: Room, change: { label?: string; beds?: number; number?: string; hotel?: string; status?: Status; managedBy?: string }) =>
    void run(() => request(path + '/rooms/' + room.id, { label: room.label, beds: room.beds, ...change }))
  const planned = rooms.filter(room => !room.hotelId)
  const emptyBooked = rooms.filter(room => room.hotelId && !room.guests.length).length
  const canFit = planned.some(room => room.guests.length) && emptyBooked > 0
  const editingHotel = hotels.find(hotel => hotel.id === hotelForm)
  const hotelNights = hotels.map(hotel => nightsBetween(hotel.checkIn, hotel.checkOut)).find(count => count > 0)
  const planNights = nights ?? hotelNights ?? 2

  // A room's dates: from its first guest's arrival to its last guest's
  // departure, with the hotel's dates for guests who haven't given theirs.
  function roomDates(room: Room, hotel: Hotel) {
    const people = room.guests.map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest))
    const ins = people.map(guest => guest.arrivalDate || hotel.checkIn).filter(Boolean).sort()
    const outs = people.map(guest => guest.departureDate || hotel.checkOut).filter(Boolean).sort()
    const checkIn = ins[0] ?? hotel.checkIn, checkOut = outs.at(-1) ?? hotel.checkOut
    return { checkIn, checkOut, nights: nightsBetween(checkIn, checkOut) }
  }

  // Each room is charged for its own nights: guests arriving late or leaving early change them.
  function hotelCost(hotel: Hotel) {
    const stay = nightsBetween(hotel.checkIn, hotel.checkOut)
    return rooms!.filter(room => room.hotelId === hotel.id).reduce((total, room) => total + (room.ratePaise ?? 0)
      * (room.guests.length ? roomDates(room, hotel).nights : stay), 0)
  }
  const hotelsCost = (hotels ?? []).reduce((total, hotel) => total + hotelCost(hotel), 0)

  // Puts the hotels' estimate in Budget vs Actual as the Accommodation category.
  // An amount already there is replaced only after the organizer agrees.
  async function sendToBudget(confirmed: boolean) {
    const total = hotelsCost
    setBusy(true); setError(''); setNotice('')
    try {
      const finance = await request<{ budgets: { id: string; category: string; budget: number; revision: number }[] }>(
        '/weddings/' + weddingId + '/finance')
      const current = finance.budgets.find(row => row.category.trim().toLowerCase() === 'accommodation')
      if (current && current.budget === total) { setBudgetCheck(undefined); setNotice('Your Accommodation budget is already ' + rupees(total) + '.'); return }
      if (current && current.budget > 0 && !confirmed) { setBudgetCheck({ from: current.budget, to: total }); return }
      await request('/weddings/' + weddingId + '/finance/budgets/' + (current?.id || 'new'), {
        category: current?.category ?? 'Accommodation', budget: (total / 100).toFixed(2), revision: current?.revision ?? 0,
      })
      setBudgetCheck(undefined)
      setNotice('Accommodation budget set to ' + rupees(total) + '. You can change it in Budget vs Actual.')
    } catch (failure) {
      setBudgetCheck(undefined)
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.')
    } finally { setBusy(false) }
  }

  // The list to send a hotel: one line per room, with who is in it.
  function roomingList(hotel: Hotel) {
    const header = ['Room no.', 'Room', 'Beds', 'Guests', 'Family', 'Mobile', 'Check-in', 'Check-out', 'Nights', 'Status', 'Handled by']
    const lines = rooms!.filter(room => room.hotelId === hotel.id && room.guests.length)
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || a.label.localeCompare(b.label))
      .map(room => {
        const people = room.guests.map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest))
        const dates = roomDates(room, hotel)
        return [room.number, room.label, String(room.beds), people.map(guest => guest.name).join(', '),
          [...new Set(people.map(guest => guest.household).filter(Boolean))].join(', '),
          // One number to reach the room: the first guest in it who has one.
          people.find(guest => guest.phone?.trim())?.phone?.trim() ?? '', dates.checkIn, dates.checkOut,
          dates.nights ? String(dates.nights) : '', room.status ? statusLabels[room.status] : '', room.managedBy ?? '']
      })
    return { header, lines }
  }

  function downloadList(hotel: Hotel) {
    const { header, lines } = roomingList(hotel)
    // Quoted when needed; a cell starting like a formula is kept as text, so Excel never runs it.
    const cell = (text: string) => {
      const value = /^[=+\-@]/.test(text) ? "'" + text : text
      return /[",\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value
    }
    // The byte-order mark makes Excel read Hindi and other names correctly.
    const csv = '\ufeff' + [header, ...lines].map(line => line.map(cell).join(',')).join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = 'Rooming list ' + hotel.name.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim() + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  function printList(hotel: Hotel) {
    const { header, lines } = roomingList(hotel)
    const page = window.open('', '_blank')
    if (!page) { setError('Your browser blocked the print window. Allow pop-ups for this site, or download the list instead.'); return }
    const escape = (value: string) => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!)
    page.document.write('<!doctype html><html lang="en"><meta charset="utf-8"><title>Rooming list · ' + escape(hotel.name) + '</title>'
      + '<style>body{font:14px system-ui,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px;text-align:left;vertical-align:top}th{background:#eee}</style>'
      + '<h1>' + escape(hotel.name) + '</h1><p>Rooming list · ' + lines.length + ' rooms · ' + lines.reduce((total, line) => total + line[3].split(', ').filter(Boolean).length, 0) + ' guests</p>'
      + '<table><thead><tr>' + header.map(cell => '<th>' + escape(cell) + '</th>').join('') + '</tr></thead><tbody>'
      + lines.map(line => '<tr>' + line.map(cell => '<td>' + escape(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table>')
    page.document.close()
    page.focus()
    page.print()
  }

  function openHotel(hotel?: Hotel) {
    setHotelPlace(hotel?.placeId ?? '')
    setHotelForm(hotel?.id ?? 'new')
  }

  // Any size the hotel already has shows in its form, along with the usual ones.
  const hotelRooms = rooms.filter(room => editingHotel && room.hotelId === editingHotel.id)
  const countOf = (beds: number) => hotelRooms.filter(room => room.beds === beds).length
  const formSizes: [number, string][] = [...roomSizes, ...[...new Set(hotelRooms.map(room => room.beds))]
    .filter(beds => !roomSizes.some(([size]) => size === beds)).sort((a, b) => a - b).map((beds): [number, string] => [beds, beds + '-bed'])]

  function saveHotel(form: HTMLFormElement) {
    const data = new FormData(form)
    // A new hotel adds rooms; editing one sets how many it has in all, sending only the sizes that changed.
    const add: Record<string, number> = {}
    const counts: Record<string, number> = {}
    let change = 0
    const rates: Record<string, number> = {}
    for (const [beds] of formSizes) {
      const count = Math.floor(Number(data.get('rooms-' + beds) || 0))
      if (editingHotel && count !== countOf(beds)) { counts[String(beds)] = count; change += count - countOf(beds) }
      else if (!editingHotel && count > 0) add[String(beds)] = count
      const rate = String(data.get('rate-' + beds) ?? '').trim()
      if (rate !== '' && Number(rate) >= 0) rates[String(beds)] = Math.round(Number(rate) * 100)
      // A rate cleared while editing goes back to unknown.
      else if (rate === '' && hotelRooms.some(room => room.beds === beds && room.ratePaise)) rates[String(beds)] = 0
    }
    // The number may be given for either side; it is kept as the bride's.
    const total = formSizes.reduce((sum, [beds]) => sum + Math.floor(Number(data.get('rooms-' + beds) || 0)), 0)
    const sideInput = form.elements.namedItem('sideRooms') as HTMLInputElement
    const sideRooms = sideInput.value.trim() === '' ? -1 : Math.floor(Number(sideInput.value))
    if (sideRooms > total) {
      sideInput.setCustomValidity('This hotel has ' + total + (total === 1 ? ' room' : ' rooms') + ' in all.')
      sideInput.reportValidity()
      return
    }
    const brideRooms = sideRooms >= 0 && data.get('sideOwner') === 'groom' ? total - sideRooms : sideRooms
    if (change < 0 && !window.confirm('Take ' + -change + (change === -1 ? ' room' : ' rooms') + ' away from ' + editingHotel!.name
      + '? Only empty rooms can go.')) return
    const place = places.find(item => item.id === hotelPlace)
    const body = { id: editingHotel?.id ?? '', placeId: hotelPlace, name: place?.name ?? String(data.get('name') ?? '').trim(),
      checkIn: String(data.get('checkIn') ?? ''), checkOut: String(data.get('checkOut') ?? ''),
      ...(editingHotel ? { rooms: counts } : { add }), rates, showGuests: data.has('showGuests'), brideRooms }
    void run(async () => { await request(path + '/rooms/hotel', body); setHotelForm(undefined) })
  }

  function fit() {
    void run(async () => {
      const result = await request<{ fitted: number; left: number[] }>(path + '/rooms/fit', {})
      const sizes = new Map<number, number>()
      for (const guests of result.left) sizes.set(guests, (sizes.get(guests) ?? 0) + 1)
      const still = [...sizes].sort((a, b) => b[0] - a[0]).map(([guests, count]) => count + ' for ' + guests).join(', ')
      setNotice(result.fitted + (result.fitted === 1 ? ' room' : ' rooms') + ' fitted into your hotels.'
        + (still ? ' Still to book: rooms ' + still + '.' + (split.length ? ' Neither side was given more rooms than its share.' : '') : ' Everyone planned has a booked room.'))
    })
  }

  // Hotels whose rooms the two sides divide, and what each side has and uses in them.
  const inHotels = rooms.length - planned.length
  const split = hotels.filter(hotel => hotel.brideRooms != null).map(hotel => {
    const booked = rooms.filter(room => room.hotelId === hotel.id)
    return { id: hotel.id, total: booked.length, ...splitRooms(booked, hotel.brideRooms!, byId) }
  })
  const sum = (count: (hotel: typeof split[number]) => number) => split.reduce((total, hotel) => total + count(hotel), 0)
  const sideTotals = (['bride', 'groom'] as const).map(side => ({ side, rooms: sum(hotel => hotel[side].rooms), used: sum(hotel => hotel[side].used) }))
  const unclear = sum(hotel => hotel.unclear), unsplit = inHotels - sum(hotel => hotel.total)
  const sideUse = ({ rooms, used }: SideRooms) => used + ' in use, ' + (used > rooms ? used - rooms + ' too many' : rooms - used + ' free')

  const warningsOf = new Map(rooms.map(room => [room.id, roomWarnings(room, byId, rules)]))
  const spare = (room: Room) => Math.max(0, room.beds - room.guests.length)
  const toCheck = rooms.filter(room => warningsOf.get(room.id)!.length)
  const inView = (room: Room) => view === 'free' ? spare(room) > 0 : view !== 'check' || warningsOf.get(room.id)!.length > 0
  const views = ([['', 'All rooms', rooms.length], ['free', 'With free beds', rooms.filter(spare).length], ['check', 'To check', toCheck.length]] as const)
    .filter(([value, , count]) => !value || count > 0 || value === view)
  const firstCheckIn = [...staying.map(guest => guest.arrivalDate ?? ''), ...hotels.map(hotel => hotel.checkIn)].filter(Boolean).sort()[0] ?? ''
  const undated = staying.filter(guest => !guest.arrivalDate).length

  // Takes everyone out of a room, or removes it with everyone out. Asks first only
  // when someone in it still needs a stay, as they go back to the waiting list.
  function emptyRoom(room: Room, remove = false) {
    const waiting = room.guests.map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest && needsRoom(guest)))
    const back = waiting.length === 1 ? '1 guest needs' : waiting.length + ' guests need'
    if (waiting.length && !window.confirm((remove ? 'Remove ' : 'Clear ') + room.label + '? ' + back + ' a room again.')) return
    void run(async () => {
      await request(path + '/rooms/' + room.id, remove ? { remove: true } : { clear: true })
      setEditingRoom(undefined)
      if (room.guests.length) setNotice(room.label + (remove ? ' is removed.' : ' is cleared, and the room is free.') + (waiting.length ? ' ' + back + ' a room again.' : ''))
    })
  }

  const roomCard = (room: Room) => {
    const warnings = warningsOf.get(room.id)!, editing = editingRoom === room.id
    const hotel = hotels.find(hotel => hotel.id === room.hotelId)
    const dates = roomDates(room, hotel ?? { id: '', name: '', placeId: '', checkIn: '', checkOut: '' })
    return <article key={room.id} className={'room-card' + (warnings.length ? ' has-warning' : '') + (over === room.id ? ' is-drop' : '')}
      {...dropZone(room.id)}>
      <div className="room-card-head">
        {renaming === room.id ? <form onSubmit={event => {
          event.preventDefault()
          const label = String(new FormData(event.currentTarget).get('label') ?? '').trim()
          setRenaming(undefined)
          if (label && label !== room.label) saveRoom(room, { label })
        }}><input name="label" defaultValue={room.label} maxLength={60} aria-label="Room name" autoFocus
          onBlur={event => event.currentTarget.form?.requestSubmit()} /></form>
          : <h3><button type="button" className="room-name" disabled={preview} onClick={() => setRenaming(room.id)}>{room.label}</button></h3>}
        <span className="room-beds" role="img" aria-label={room.guests.length + ' of ' + room.beds + ' beds taken'}>{room.guests.length}/{room.beds}</span>
      </div>
      {(dates.checkIn || dates.checkOut) && <p className="room-dates">{dayLabel(dates.checkIn) || '?'} – {dayLabel(dates.checkOut) || '?'}
        {spare(room) > 0 && ' · ' + spare(room) + (spare(room) === 1 ? ' free bed' : ' free beds')}</p>}
      {(room.number || room.managedBy) && <p className="room-dates">{[room.number && 'Room no. ' + room.number, room.managedBy && 'Handled by ' + room.managedBy].filter(Boolean).join(' · ')}</p>}
      <div className="room-booking">
        {room.hotelId && <button type="button" className={'room-status is-' + (room.status || 'unset')} disabled={busy || preview}
          aria-label={statusLabels[room.status ?? ''] + '. Tap to change.'} onClick={() => saveRoom(room, { status: nextStatus[room.status ?? ''] })}>
          {statusLabels[room.status ?? '']}</button>}
        <button type="button" className="focus-secondary room-edit" aria-expanded={editing} aria-label={(editing ? 'Done editing ' : 'Edit ') + room.label}
          onClick={() => setEditingRoom(editing ? undefined : room.id)}><Icon name={editing ? 'check' : 'edit'} />{editing ? 'Done' : 'Edit'}</button>
      </div>
      {editing && <div className="room-booking">
        <span className="room-beds">Beds
          <button type="button" aria-label={'One bed fewer in ' + room.label} disabled={busy || preview || room.beds <= 1}
            onClick={() => saveRoom(room, { beds: room.beds - 1 })}>−</button>
          {room.beds}
          <button type="button" aria-label={'One more bed in ' + room.label} disabled={busy || preview || room.beds >= 12}
            onClick={() => saveRoom(room, { beds: room.beds + 1 })}>+</button>
        </span>
        {room.hotelId && <label>Room no.<input key={room.number} defaultValue={room.number} maxLength={20} disabled={busy || preview}
          inputMode="text" onBlur={event => { const value = event.currentTarget.value.trim(); if (value !== room.number) saveRoom(room, { number: value }) }} /></label>}
        {hotels.length > 0 && <label>Hotel<select value={room.hotelId} disabled={busy || preview}
          onChange={event => saveRoom(room, { hotel: event.target.value })}>
          <option value="">Not booked yet</option>{hotels.map(hotel => <option key={hotel.id} value={hotel.id}>{hotel.name}</option>)}
        </select></label>}
        {room.hotelId && <label>Handled by<input key={room.managedBy} defaultValue={room.managedBy ?? ''} maxLength={120} disabled={busy || preview}
          placeholder="Who’s on it" onBlur={event => { const value = event.currentTarget.value.trim(); if (value !== (room.managedBy ?? '')) saveRoom(room, { managedBy: value }) }} /></label>}
        {room.guests.length > 0 && !selected && <button type="button" className="focus-secondary" disabled={busy || preview}
          aria-label={'Clear ' + room.label} onClick={() => emptyRoom(room)}>Clear room</button>}
        {(!room.guests.length || !room.hotelId) && !selected && <button type="button" className="focus-secondary" disabled={busy || preview}
          aria-label={'Remove ' + room.label} onClick={() => emptyRoom(room, true)}>Remove room</button>}
      </div>}
      <div className="room-guests">{room.guests.map(id => chip(id))}</div>
      {warnings.length > 0 && <ul className="room-warnings">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      {selected && !room.guests.includes(selected) && <div className="room-card-actions">
        <button type="button" onClick={() => moveTo(room.id)}>Move {firstName(selected)} here</button>
      </div>}
    </article>
  }

  return <section className="focus-card room-planner" aria-labelledby="room-planner-title">
    <div className="room-planner-head">
      <h2 id="room-planner-title">Room planner</h2>
      {rooms.length > 0 && <button type="button" className="focus-secondary" onClick={() => setPlanning(value => !value)}>
        {planning ? 'Close plans' : 'Compare sharing plans'}</button>}
    </div>
    <dl className="room-planner-summary">
      <div><dt>Need a room</dt><dd>{unplaced.length} <small>of {staying.length} staying</small></dd></div>
      <div><dt>Free beds</dt><dd>{freeBeds} <small>in {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}{inHotels > 0 && planned.length > 0
        && ': ' + inHotels + ' in hotels, ' + planned.length + ' not booked yet'}</small></dd></div>
      <div><dt>First check-in</dt><dd>{dayLabel(firstCheckIn) || 'Not set'} {undated > 0 && <small>{undated} without an arrival date</small>}</dd></div>
      {split.length > 0 && sideTotals.map(({ side, ...count }) => <div key={side}><dt>{side === 'bride' ? 'Bride’s' : 'Groom’s'} side rooms</dt>
        <dd>{count.rooms} <small>of {inHotels} booked</small><small>{sideUse(count)}</small></dd></div>)}
    </dl>
    {split.length > 0 && (unclear > 0 || unsplit > 0) && <p className="focus-note">{[
      unclear > 0 && unclear + (unclear === 1 ? ' room in use isn’t' : ' rooms in use aren’t') + ' counted for either side: the guests are from both sides, or have no single side in the Guest List.',
      unsplit > 0 && unsplit + (unsplit === 1 ? ' booked room is' : ' booked rooms are') + ' in a hotel not divided between the sides.',
    ].filter(Boolean).join(' ')}</p>}
    {!staying.length && <p className="focus-note">Mark guests with “Stay required: Yes” in the Guest List, and they appear here.</p>}
    {preview && <p className="focus-note">This is a sample: the planner is read-only.</p>}

    <SavedNotice>{notice}</SavedNotice>
    <ErrorNotice>{error}</ErrorNotice>
    {selected && <form className="room-moving" onSubmit={event => {
      event.preventDefault()
      moveTo(String(new FormData(event.currentTarget).get('room')), true)
    }}><span role="status">Moving <strong>{byId.get(selected)?.name}</strong>. Choose a room, or tap another guest to swap.</span>
      <select key={selected} name="room" required aria-label={'Room for ' + (byId.get(selected)?.name ?? 'this guest')} defaultValue="" disabled={busy}>
        <option value="" disabled>Choose a room</option>
        {[...hotels.map(hotel => ({ name: hotel.name, list: rooms.filter(room => room.hotelId === hotel.id) })), { name: 'Not booked yet', list: planned }]
          .map(({ name, list }) => ({ name, list: list.filter(room => spare(room) > 0 && !room.guests.includes(selected)) })).filter(({ list }) => list.length)
          .map(({ name, list }) => <optgroup key={name} label={name}>{list.map(room =>
            <option key={room.id} value={room.id}>{room.label} · {spare(room)} free</option>)}</optgroup>)}
        <option value="new">A new room</option>
      </select>
      <button disabled={busy}>Move</button>
      <button type="button" className="studio-link" onClick={() => setSelected(undefined)}>Cancel</button></form>}
    {rooms.length > 0 && (unplaced.length > 0 || selected || dragging) && <div className={'room-card room-unplaced' + (over === '' ? ' is-drop' : '')} {...dropZone('')}>
      <h3>Not in a room yet · {unplaced.length}</h3>
      <div className="room-guests">{unplaced.map(guest => chip(guest.id, true))}</div>
      {selected && roomOf(selected) && <button type="button" className="focus-secondary" onClick={() => moveTo('')}>Take out of the room</button>}
    </div>}

    {checks.length > 0 && <details className="room-check" key={String(planning)} open={planning}>
      <summary>{planning ? 'Settle before you use a plan: ' : ''}{checks.length} {checks.length === 1 ? 'guest' : 'guests'} to mark as man, woman or child</summary>
      <p>Who can share a room with another family depends on it: men with men, and women and girls with women. Until then they stay with their own family.</p>
      {suggested.length > 0 && <button type="button" className="focus-secondary" disabled={busy || preview} onClick={applySuggestions}>
        Use {suggested.length} suggestion{suggested.length === 1 ? '' : 's'} from names</button>}
      <ul>{checks.map(guest => {
        const guess = guessGender(guest)
        return <li key={guest.id}><span>{guest.name}{guess && <small> · looks like a {guess.gender === 'male' ? (guess.child ? 'boy' : 'man') : 'woman'}</small>}</span>
          <span className="room-check-choices">
            <button type="button" disabled={busy || preview} onClick={() => saveProfile(guest, 'male')}>Man</button>
            <button type="button" disabled={busy || preview} onClick={() => saveProfile(guest, 'female')}>Woman or girl</button>
            <button type="button" disabled={busy || preview} onClick={() => saveProfile(guest, 'male', true)}>Boy under 16</button>
          </span></li>
      })}</ul>
    </details>}

    {planning && staying.length > 0 && <div className="room-plans">
      <h3>How many rooms?</h3>
      {toCheck.length > 0 && <p className="room-plan-flag">Your current rooms have {toCheck.length} to check, such as too many guests or a mix of families.
        {' '}<button type="button" className="studio-link" onClick={() => { setPlanning(false); setView('check') }}>See them first</button></p>}
      <p className="focus-note">Families stay together. Men from different families can share, and so can women and girls. Every rule only
        suggests: you can move anyone afterwards.</p>
      <label className="inv-editor-toggle"><input type="checkbox" checked={rules.keepSides}
        onChange={event => setRules(current => ({ ...current, keepSides: event.target.checked }))} /> Keep the bride’s and groom’s sides in separate rooms</label>
      <label className="inv-editor-toggle"><input type="checkbox" checked={rules.friends ?? false}
        onChange={event => setRules(current => ({ ...current, friends: event.target.checked }))} /> Put friends together: guests sharing a Guest List label
        (like “College friends”) share men’s and women’s rooms first</label>
      <label className="inv-editor-toggle"><input type="checkbox" checked={rules.fitBeds ?? false}
        onChange={event => setRules(current => ({ ...current, fitBeds: event.target.checked }))} /> Size each room for the people in it (doubles for
        couples, rather than every room the same)</label>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Rooms needed for each way of sharing"><table className="room-plan-table">
        <thead><tr><th scope="col">Sharing</th><th scope="col">Rooms</th><th scope="col">To book</th><th scope="col">Room-nights</th><th scope="col">Choose</th></tr></thead>
        <tbody>{sharingChoices.map(size => <tr key={size}>
          <th scope="row">Up to {size} per room</th>
          <td><strong>{plans.get(size)!.length}</strong></td>
          <td className="room-plan-sizes">{sizesOf(plans.get(size)!).map(([beds, count]) => count + ' '
            + (roomSizes.find(([size]) => size === beds)?.[1] ?? beds + '-bed')).join(' · ')}</td>
          <td>{plans.get(size)!.length * planNights}</td>
          <td><button type="button" disabled={busy || preview} onClick={() => choosePlan(size)}>Use this plan</button></td>
        </tr>)}</tbody>
      </table></div>
      <p className="room-nights">Room-nights for <span className="room-beds">
        <button type="button" aria-label="One night fewer" disabled={planNights <= 1} onClick={() => setNights(planNights - 1)}>−</button>
        {planNights} {planNights === 1 ? 'night' : 'nights'}
        <button type="button" aria-label="One more night" disabled={planNights >= 14} onClick={() => setNights(planNights + 1)}>+</button></span></p>
      <p className="focus-note">Using a plan saves its rooms here. You can add the hotels and room numbers later.</p>
    </div>}

    {(rooms.length > 0 || importable > 0 || hotels.length > 0) && <details className="room-hotels" open={hotelsOpen || !!hotelForm || !hotels.length || importable > 0 || canFit}
      onToggle={event => { if (event.target === event.currentTarget) setHotelsOpen(event.currentTarget.open) }}>
      <summary>Hotels and bookings{hotels.length > 0 && <small> · {hotels.length} {hotels.length === 1 ? 'hotel' : 'hotels'}, {rooms.filter(room => room.hotelId && room.status === 'confirmed').length} of {rooms.filter(room => room.hotelId).length} rooms confirmed</small>}</summary>
      <div className="room-planner-head">
        {!hotelForm && <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => openHotel()}><Icon name="add" />Add hotel</button>}</div>
      {!hotels.length && !hotelForm && <p className="focus-note">Booked rooms somewhere? Add the hotel with how many rooms of each size,
        then fit your plan into them.</p>}
      {hotels.length > 0 && <p className="focus-note">For hotels you choose to show, guests see rooms marked <strong>Confirmed</strong> on their RSVP
        link: the hotel, room number, dates and map, with only their own household’s names. Rooms take their dates from their guests’ arrival
        and departure, or the hotel’s dates.</p>}
      <ul className="room-hotel-list">{hotels.map(hotel => {
        const booked = rooms.filter(room => room.hotelId === hotel.id)
        const stay = nightsBetween(hotel.checkIn, hotel.checkOut)
        const cost = hotelCost(hotel)
        const unpriced = booked.filter(room => !room.ratePaise).length
        return <li key={hotel.id}><span><strong>{hotel.name}</strong>
          {(hotel.checkIn || hotel.checkOut) && <small> · {dayLabel(hotel.checkIn) || '?'} – {dayLabel(hotel.checkOut) || '?'}{stay > 0 && ' · ' + stay + (stay === 1 ? ' night' : ' nights')}</small>}
          <small> · {booked.length} booked, {booked.filter(room => room.status === 'confirmed').length} confirmed, {booked.filter(room => !room.guests.length).length} empty</small>
          {split.filter(item => item.id === hotel.id).map(item => <small key="sides"> · bride’s side has {item.bride.rooms} and uses {item.bride.used},
            groom’s side has {item.groom.rooms} and uses {item.groom.used}</small>)}
          {cost > 0 && <small> · about {rupees(cost)}{unpriced > 0 && ' (' + unpriced + ' rooms without a rate)'}</small>}
          <small> · {hotel.showGuests ? 'shown to guests' : 'hidden from guests'}</small></span>
          <span className="room-hotel-actions">
            {booked.some(room => room.guests.length) && <>
              <button type="button" className="studio-link" onClick={() => printList(hotel)}>Print rooming list</button>
              <button type="button" className="studio-link" onClick={() => downloadList(hotel)}>Download for Excel</button></>}
            <button type="button" className="studio-link" disabled={busy || preview} onClick={() => openHotel(hotel)}>Edit hotel and rooms</button>
          </span></li>
      })}</ul>
      {canEditBudget && hotelsCost > 0 && !hotelForm && <div className="room-budget">
        {budgetCheck
          ? <><p>Your Accommodation budget is {rupees(budgetCheck.from)}. Change it to {rupees(budgetCheck.to)}?</p>
            <button type="button" className="focus-secondary" disabled={busy} onClick={() => void sendToBudget(true)}>Change to {rupees(budgetCheck.to)}</button>
            <button type="button" className="studio-link" disabled={busy} onClick={() => setBudgetCheck(undefined)}>Keep {rupees(budgetCheck.from)}</button></>
          : <button type="button" className="studio-link" disabled={busy || preview} onClick={() => void sendToBudget(false)}>
            Use {rupees(hotelsCost)} as the Accommodation budget</button>}
      </div>}
      {hotelForm && <form key={hotelForm} className="room-hotel-form" onSubmit={event => { event.preventDefault(); saveHotel(event.currentTarget) }}>
        <h4>{editingHotel ? editingHotel.name : 'Add a hotel'}</h4>
        <div className="focus-form-grid">
          {places.length > 0 && <label className="focus-field">Saved place<select value={hotelPlace} onChange={event => setHotelPlace(event.target.value)}>
            <option value="">Type a name instead</option>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
          </select></label>}
          {!hotelPlace && <label className="focus-field">Hotel name<input name="name" required maxLength={120} defaultValue={editingHotel?.name ?? ''} /></label>}
          <label className="focus-field">Check-in<input name="checkIn" type="date" defaultValue={editingHotel ? editingHotel.checkIn : shiftDay(weddingDate, -1)} /></label>
          <label className="focus-field">Check-out<input name="checkOut" type="date" defaultValue={editingHotel ? editingHotel.checkOut : shiftDay(weddingDate, 1)} /></label>
        </div>
        <label className="focus-field focus-check"><span><input type="checkbox" name="showGuests" defaultChecked={editingHotel?.showGuests ?? false} />
          Show confirmed rooms here to guests on their RSVP links</span></label>
        <fieldset className="room-sizes"><legend>Rooms booked</legend>
          {editingHotel && <p className="focus-note">These are the rooms you have now. To make 5 doubles into triples, take 5 off Double and add 5 to Triple:
            the rooms keep their guests and numbers.</p>}
          {formSizes.map(([beds, name]) => {
            const current = hotelRooms.find(room => room.beds === beds && room.ratePaise)?.ratePaise
            return <div key={beds} className="room-size">
              <label>{name} <small>({beds} {beds === 1 ? 'bed' : 'beds'})</small>
                <input name={'rooms-' + beds} type="number" min={0} max={500} inputMode="numeric" placeholder="0" defaultValue={countOf(beds) || ''} aria-label={name + ' rooms'} /></label>
              <label><small>₹ per night</small>
                <input name={'rate-' + beds} type="number" min={0} max={1000000} inputMode="numeric" placeholder="Optional"
                  defaultValue={current ? current / 100 : ''} aria-label={name + ' rate per night in rupees'} /></label>
            </div>
          })}
        </fieldset>
        <fieldset className="room-sizes"><legend>Divided between the two sides? (optional)</legend>
          <p className="focus-note">Enter how many of these rooms one side has; the rest count for the other side. Leave it blank if you don’t divide them.</p>
          <label>Rooms<input name="sideRooms" type="number" min={0} max={500} inputMode="numeric" placeholder="Not divided"
            defaultValue={editingHotel?.brideRooms != null ? Math.min(editingHotel.brideRooms, hotelRooms.length) : ''}
            onInput={event => event.currentTarget.setCustomValidity('')} /></label>
          <label>For<select name="sideOwner" defaultValue="bride"><option value="bride">Bride’s side</option><option value="groom">Groom’s side</option></select></label>
        </fieldset>
        <div className="focus-actions">
          <button disabled={busy}><Icon name="check" />{editingHotel ? 'Save hotel' : 'Add hotel'}</button>
          <button type="button" className="focus-secondary" onClick={() => setHotelForm(undefined)}>Cancel</button>
          {editingHotel && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
            if (window.confirm('Remove ' + editingHotel.name + '? Its empty rooms go; rooms with guests stay as not booked yet.'))
              void run(async () => { await request(path + '/rooms/hotel', { id: editingHotel.id, remove: true }); setHotelForm(undefined) })
          }}>Remove hotel</button>}
        </div>
      </form>}
      {canFit && <button type="button" disabled={busy || preview} onClick={fit}>Fit plan into hotels</button>}
      {importable > 0 && <p className="room-import"><span>Your room list below has <strong>{importable}</strong>
        {importable === 1 ? ' room' : ' rooms'} not in the planner yet.</span>
        <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => void run(async () => {
          const result = await request<{ rooms: number }>(path + '/rooms/import-list', {})
          setNotice(result.rooms + (result.rooms === 1 ? ' room' : ' rooms') + ' brought in, with their hotels, numbers and guests.')
        })}>Bring them in</button></p>}
    </details>}

    {rooms.length > 0 && <>
      <div className="guest-summary" role="group" aria-label="Rooms to show">{views.map(([value, label, count]) =>
        <button type="button" className="focus-secondary" key={value} aria-pressed={view === value} onClick={() => setView(value)}><strong>{count}</strong> {label}</button>)}</div>
      {!rooms.some(inView) && <p className="focus-note">{view === 'check' ? 'Nothing left to check.' : 'No free beds left.'}</p>}
      {hotels.map(hotel => {
        const booked = rooms.filter(room => room.hotelId === hotel.id)
        const free = booked.reduce((total, room) => total + spare(room), 0)
        return booked.some(inView) && <div key={hotel.id} className="room-group">
          <h3>{hotel.name} <small>{(hotel.checkIn || hotel.checkOut) && (dayLabel(hotel.checkIn) || '?') + ' – ' + (dayLabel(hotel.checkOut) || '?') + ' · '}
            {booked.length} {booked.length === 1 ? 'room' : 'rooms'} · {free} free {free === 1 ? 'bed' : 'beds'}</small></h3>
          <div className="room-grid">{booked.filter(inView).map(roomCard)}</div>
        </div>
      })}
      {planned.some(inView) && <div className="room-group">
        {hotels.length > 0 && <h3>Not booked yet <small>{planned.length} rooms</small></h3>}
        <div className="room-grid">{planned.filter(inView).map(roomCard)}</div>
      </div>}
      {selected && <button type="button" className="focus-secondary" onClick={() => moveTo('new')}>Move {firstName(selected)} to a new room</button>}
      {dragging && <div className={'room-new-drop' + (over === 'new' ? ' is-drop' : '')} {...dropZone('new')}>Drop here for a new room</div>}
      <p className="focus-note">Tap a guest, then choose a room at the top or “Move here” on a room. Tap two guests to swap them. With a mouse you can also drag guests. Tap a room’s name to rename it.
        Families come from the Household column in the Guest List.</p>
    </>}
  </section>
}
