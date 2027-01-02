import { useEffect, useMemo, useState } from 'react'
import type { DragEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { allStays, arrivesEarly, crowding, familyOf, dayLabel, meet, onNight, forGroup, groupName, groupOfGuest, guessGender, holdEarly, inTurn, needsCheck, needsRoom, nightTable, planRooms, roomSizes as sizesOf, roomWarnings, shiftDay } from './roomPlan'
import type { Gender, Guess, PlanGuest, PlanRules, Stay } from './roomPlan'
import { GroupChoice, RoomLines, roomKind, useRoomLines } from './HotelRooms'
import { RoomNights } from './RoomNights'
import { RoomFill } from './RoomFill'
import type { FillRules } from './fillPlan'
import { RoomBoard, nightsText, useOneAtATime, usePhone } from './RoomBoard'
import type { BoardRoom } from './RoomBoard'
import { RoomGuests } from './RoomGuests'
import { partiesOf, roomWith } from './boardRows'
import { assignByRules, assignEmpty, groupSeats, openRooms, savedMoves, waysOn } from './roomAssign'
import type { Move, Seat, WayOn } from './roomAssign'
import { changeTurns, guestOf, roomParts, spanOf } from './roomTurns'
import type { Span, Turn } from './roomTurns'
import './room-planner.css'
import { ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { Icon } from './Icons'

type Status = '' | 'tentative' | 'confirmed'
type Room = { id: string; label: string; beds: number; guests: string[]; hotelId: string; number: string
  status?: Status; managedBy?: string; ratePaise?: number
  // Who it is for ('' is anyone), and its nights when they aren't the hotel's.
  for: string; checkIn: string; checkOut: string }
const statusLabels: Record<Status, string> = { '': 'Status not set', tentative: 'Tentative', confirmed: 'Confirmed' }
const nextStatus: Record<Status, Status> = { '': 'tentative', tentative: 'confirmed', confirmed: '' }
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100)
// Nights between check-in and check-out, or 0 when either is missing.
const nightsBetween = (checkIn: string, checkOut: string) => checkIn && checkOut
  ? Math.max(0, Math.round((Date.parse(checkOut + 'T00:00:00Z') - Date.parse(checkIn + 'T00:00:00Z')) / 86400000)) : 0
type Hotel = { id: string; name: string; placeId: string; checkIn: string; checkOut: string; showGuests?: boolean }
const sharingChoices = [2, 3, 4]
// A guest's rooms as saved: where they start, and each later room.
const turnsIn = (rooms: { id: string; guests: string[] }[], turns: Record<string, Turn[]>, guest: string): Turn[] => [{ from: '', room: rooms.find(room => room.guests.includes(guest))?.id ?? '' }, ...(turns[guest] ?? [])]
const usualRules: FillRules = { keepSides: true, borrow: false, reuse: true, extra: 0, spare: 0, guess: true }
// "3:30 am", for the hours before 6.
const earlyTime = (time: string) => (Number(time.slice(0, 2)) || 12) + time.slice(2) + ' am'
// A room as it is called everywhere it is chosen or listed: its number, when it has one, and its name.
const roomTitle = (room: Room) => room.number && room.number !== room.label ? room.number + ' · ' + room.label : room.label
// The accommodation planner: see how many rooms each way of sharing needs,
// use one, then move guests between rooms by tapping. Rules only warn.
// onRooms reports how many rooms the planner holds, so the page can fold the older room list away.
export function RoomPlanner({ weddingId, weddingDate = '', places = [], onRooms, canEditBudget = false }: {
  weddingId: string; weddingDate?: string; places?: { id: string; name: string }[]; onRooms?: (count: number) => void
  canEditBudget?: boolean
}) {
  const { request, preview } = useWorkspaceData()
  const path = '/weddings/' + weddingId
  const [list, setList] = useState<PlanGuest[]>()
  // How this wedding's organizers like rooms filled, and whether early arrivals have the night before.
  const [saved, setSaved] = useState<FillRules & { holdEarly?: boolean }>(usualRules)
  const guests = useMemo(() => saved.holdEarly ? list?.map(holdEarly) : list, [list, saved.holdEarly])
  // The rooms as saved, and the later rooms of guests who change rooms during their stay.
  const [savedRooms, setRooms] = useState<Room[]>()
  const [turns, setTurns] = useState<Record<string, Turn[]>>({})
  const [hotels, setHotels] = useState<Hotel[]>([])
  const [importable, setImportable] = useState(0)
  // The group whose rooms are shown; undefined shows everyone's.
  const [group, setGroup] = useState<string>()
  const [namingGroup, setNamingGroup] = useState(false)
  // The hotel being added ('new') or edited.
  const [hotelForm, setHotelForm] = useState<string>()
  const [notice, setNotice] = useState('')
  // Nights for the room-nights in the comparison, until a hotel's dates say otherwise.
  const [nights, setNights] = useState<number>()
  const [beds, setBeds] = useState(3)
  const [rules, setRules] = useState<PlanRules>({ keepSides: true, friends: true, fitBeds: true })
  const [planning, setPlanning] = useState(false)
  const [filling, setFilling] = useState(false)
  // The dates of the functions each guest is invited to, which stand in for missing dates.
  const [functions, setFunctions] = useState<Record<string, string[]>>({})
  const [selected, setSelected] = useState<string>()
  // The guests ticked in the list or on the board, by their own id or that of a part of their stay.
  const [ticks, setTicks] = useState<string[]>([])
  // Set when no empty room was left for those still ticked.
  const [stuck, setStuck] = useState(false)
  const [target, setTarget] = useState('')
  // How to put back the last change: each guest's rooms now, and before it.
  const [undo, setUndo] = useState<{ guest: string; was: Turn[]; now: Turn[] }[]>()
  const [cards, setCards] = useState(false)
  // Hotels, sharing plans and the rest, and which list a phone shows.
  const [more, setMore] = useState(false)
  const [side, setSide] = useState<'guests' | 'rooms'>('guests')
  // The day picked out; '' for none.
  const [night, setNight] = useState('')
  // Which nights a move is for, while a day is picked.
  const [span, setSpan] = useState<Span>('all')
  const phone = usePhone(), oneAtATime = useOneAtATime()
  // Dragging guests with a mouse: who is being dragged, and the room it is over ('' for out of rooms, 'new' for a new room).
  const [dragging, setDragging] = useState<string[]>()
  const [over, setOver] = useState<string>()
  const [renaming, setRenaming] = useState<string>()
  // The room whose details are open to change; the others read as a few lines.
  const [editingRoom, setEditingRoom] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'' | 'free' | 'mattress' | 'check'>('')
  // Set when the Accommodation budget already holds a different amount, so changing it takes a second tap.
  const [budgetCheck, setBudgetCheck] = useState<{ from: number; to: number }>()
  const [error, setError] = useState('')
  // Whether the last change came from the board, which says so at the bottom of the screen: the top may be out of sight.
  const [fromBoard, setFromBoard] = useState(false)

  async function load(signal?: AbortSignal) {
    const [people, saved] = await Promise.all([request<PlanGuest[]>(path + '/guests', undefined, signal),
      request<{ rooms: Room[]; turns?: Record<string, Turn[]>; hotels?: Hotel[]; importable?: number; functions?: Record<string, string[]>; rules?: FillRules & { holdEarly?: boolean } }>(path + '/rooms', undefined, signal)])
    if (signal?.aborted) return
    setList(people)
    setSaved(saved.rules ?? usualRules)
    // The sample and older saved pages have no groups or nights on their rooms.
    setRooms(saved.rooms.map(room => ({ ...room, for: room.for ?? '', checkIn: room.checkIn ?? '', checkOut: room.checkOut ?? '' })))
    setTurns(saved.turns ?? {})
    onRooms?.(saved.rooms.length)
    setHotels(saved.hotels ?? [])
    setFunctions(saved.functions ?? {})
    setImportable(saved.importable ?? 0)
    if (!saved.rooms.length) { setPlanning(true); setMore(true) }
    return saved
  }

  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(saved => { if (saved?.importable) setMore(true) }).catch(failure => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [path, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  // touched: whose rooms the change is about, so that it can be put back.
  async function run(task: () => Promise<unknown>, board = false, touched: string[] = []) {
    setBusy(true)
    setFromBoard(board)
    setError('')
    setNotice('')
    setUndo(undefined)
    const before = new Map(touched.map(guest => [guest, turnsIn(savedRooms ?? [], turns, guest)]))
    try {
      await task()
      const saved = await load()
      if (saved) setUndo([...before].map(([guest, now]) => ({ guest, was: turnsIn(saved.rooms, saved.turns ?? {}, guest), now })).filter(({ was, now }) => JSON.stringify(was) !== JSON.stringify(now)))
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.') }
    finally { setBusy(false) }
  }

  const staying = useMemo(() => (guests ?? []).filter(needsRoom), [guests])
  const plans = useMemo(() => new Map(sharingChoices.map(size => [size, planRooms(guests ?? [], size, rules)])), [guests, rules])
  // Filling rooms shares by the free beds each night, so there everyone's answer matters.
  const checks = useMemo(() => filling ? staying.filter(guest => !guest.gender) : needsCheck(guests ?? [], beds), [guests, staying, beds, filling])
  // A room's nights: its own, or the hotel's.
  const bookingOf = (room: Room) => {
    const hotel = hotels.find(hotel => hotel.id === room.hotelId)
    return { checkIn: room.checkIn || hotel?.checkIn || '', checkOut: room.checkOut || hotel?.checkOut || '' }
  }
  // Someone who changes rooms isn't held to the nights of the first one.
  const own = useMemo(() => allStays(guests ?? [], (savedRooms ?? []).map(room => ({ for: room.for, booked: Boolean(room.hotelId), nights: bookingOf(room), guests: room.guests.filter(id => !turns[id]) })), functions),
    [guests, savedRooms, turns, hotels, functions]) // eslint-disable-line react-hooks/exhaustive-deps
  // From here on, each part of a stay with more than one room counts as a guest of its own.
  const parts = useMemo(() => roomParts(savedRooms ?? [], turns, guests ?? [], own.now), [savedRooms, turns, guests, own])
  const { rooms, byId, stays, turning, idsOf, partsFor, turnsOf } = parts
  const toFill = useMemo(() => ({ guests: (guests ?? []).flatMap(guest => parts.idsOf(guest.id).map(id => parts.byId.get(id)!)), free: new Map([...own.free, ...[...parts.stays].filter(([id]) => parts.turning.has(guestOf(id)))]),
    refit: (id: string, room: Stay) => parts.turning.has(guestOf(id)) ? parts.stays.get(id)! : own.refit(id, room) }), [guests, parts, own]) // eslint-disable-line react-hooks/exhaustive-deps
  const fillable = useMemo(() => rooms.filter(room => room.hotelId).map(room => {
    const { checkIn, checkOut } = bookingOf(room)
    return { id: room.id, hotel: room.hotelId, hotelName: hotels.find(hotel => hotel.id === room.hotelId)?.name ?? '', label: room.label, number: room.number, beds: room.beds, for: room.for,
      confirmed: room.status === 'confirmed', nights: { from: checkIn || '0000-01-01', to: checkOut || '9999-12-31' }, keep: room.guests, fixed: room.guests.filter(id => turning.has(guestOf(id))) }
  }), [rooms, turning, hotels]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!guests || !savedRooms) return <section className="focus-card room-planner"><h2>Room planner</h2>
    {error ? <ErrorNotice onRetry={retry}>{error}</ErrorNotice> : <LoadingNotice>Loading guests and rooms…</LoadingNotice>}</section>

  const placed = new Set(rooms.flatMap(room => room.guests))
  const unplaced = staying.flatMap(guest => idsOf(guest.id)).filter(id => !placed.has(id)).map(id => byId.get(id)!)
  const count = (ids: string[]) => new Set(ids.map(guestOf)).size
  const staysIn = (room: Room, more?: string) => [...room.guests, ...(more ? [more] : [])].flatMap(id => stays.get(id) ?? [])
  const crowd = new Map(rooms.map(room => [room.id, crowding(staysIn(room), room.beds)]))
  const spare = (room: Room) => Math.max(0, room.beds - crowd.get(room.id)!.most)
  const freeBeds = rooms.reduce((total, room) => total + spare(room), 0)
  const roomOf = (guest: string) => rooms.find(room => room.guests.includes(guest))
  const firstName = (id: string) => byId.get(id)?.name.trim().split(/\s+/)[0] ?? 'Guest'

  function choosePlan(size: number) {
    const booked = rooms.filter(room => room.hotelId).length
    const unsettled = needsCheck(guests ?? [], size).length
    const questions = [
      unsettled ? unsettled + (unsettled === 1 ? ' guest is' : ' guests are') + ' not marked as a man, woman or child yet, so this plan keeps them with their own family.' : '',
      rooms.length ? 'Use this plan in place of your current rooms? Names and moves you made are lost.'
        + (booked ? ' Your ' + booked + ' booked hotel rooms stay, empty: fit the new plan into them afterwards.' : '') : 'Use this plan anyway?',
    ]
    if ((unsettled || rooms.length) && !window.confirm(questions.filter(Boolean).join('\n\n'))) return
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
    if (!cards) { pick([id]); return }
    if (!selected || selected === id) { setSelected(selected === id ? undefined : id); return }
    setSelected(undefined)
    swap(selected, id)
  }

  // One guest to a room, for the nights shown for them.
  const place = (guest: string, room: string) => turning.has(guestOf(guest)) ? send([guest], room) : move(guest, room)

  function swap(first: string, second: string) {
    const from = roomOf(first)?.id ?? '', to = roomOf(second)?.id ?? ''
    if (guestOf(first) === guestOf(second) || from === to) return
    void run(async () => { await place(first, to); await place(second, from) })
  }

  // Drag and drop does the same as tapping, for a mouse: drop a guest on a
  // room to move them there, or on another guest to swap the two. Phones
  // and tablets keep tapping, which browsers do not turn into drags.
  function endDrag() { setDragging(undefined); setOver(undefined) }
  const dropZone = (room: string) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!dragging || isIn(dragging, room)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (over !== room) setOver(room)
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(current => current === room ? undefined : current)
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      const people = dragging
      endDrag()
      if (people && !isIn(people, room)) moveTogether(people, room)
    },
  })

  function moveTo(room: string, onlyFree = false) {
    if (!selected) return
    const guest = selected
    setSelected(undefined)
    if (turning.has(guestOf(guest))) { moveTogether([guest], room); return }
    void run(async () => {
      try { await move(guest, room, onlyFree) }
      // Someone else may have taken the last bed or moved them: show the rooms as they are now, with the reason.
      catch (failure) { await load(); throw failure }
    })
  }

  // The nights of a move: those chosen while a day is picked, and otherwise
  // the part of the stay that was picked. Those not there then don't move.
  function nightsOf(people: string[]) {
    return people.flatMap(id => {
      const nights = nightShown && span !== 'all' ? spanOf(stays.get(guestOf(id))!, span, nightShown) : stays.get(id)
      return nights ? [{ guest: guestOf(id), nights }] : []
    })
  }
  const isIn = (people: string[], room: string) => nightsOf(people).every(({ guest, nights }) => partsFor(guest).every(part => !meet(part, nights) || part.room === room))

  // Saves moves in one step: everyone's, or no one's when someone else changed their rooms meanwhile.
  const save = (moves: Move[], beds = 2) => request(path + '/rooms/fill', { ...savedMoves(moves, savedRooms!, guest => turning.has(guest), turnsOf, guest => stays.get(guest)!), beds })
  async function send(people: string[], room: string) {
    const moving = nightsOf(people), guests = [...new Set(moving.map(({ guest }) => guest))], beds = Math.min(12, guests.length)
    if (room !== 'new') { await save(moving.map(move => ({ ...move, room })), beds); return }
    await request(path + '/rooms/fill', { rooms: [], beds, turns: guests.map(guest => ({ guest, was: turnsOf(guest),
      now: moving.filter(move => move.guest === guest).reduce((turns, { nights }) => changeTurns(stays.get(guest)!, turns, nights, room), turnsOf(guest)) })) })
  }
  // The same refusal reads differently for a move than for a plan.
  async function orReload(task: () => Promise<unknown>) {
    try { await task() } catch (failure) {
      await load()
      throw failure instanceof Error && /^Some guests were moved/.test(failure.message) ? new Error('Someone else has just changed these rooms, so no one was moved. Look at them as they are now and try again.') : failure
    }
  }

  // Which nights a move was for, when it wasn't the whole stay.
  function during(people: string[]) {
    const moving = nightsOf(people)
    if (moving.every(({ guest, nights }) => nights.from === stays.get(guest)!.from && nights.to === stays.get(guest)!.to)) return ''
    return nightShown && span !== 'all' ? span === 'only' ? ' for the night of ' + dayLabel(nightShown) : ' from ' + dayLabel(nightShown) + ' on' : ' for ' + nightsText(moving[0].nights)
  }

  // Moves guests together, for the nights chosen.
  function moveTogether(people: string[], room: string) {
    const moving = nightsOf(people).map(({ guest }) => guest), total = count(moving), when = during(people)
    if (!total) { setFromBoard(true); setUndo(undefined); setNotice('No one was moved: they don’t stay that night.'); return }
    void run(async () => {
      await orReload(() => send(people, room))
      const name = room === 'new' ? 'a new room' : rooms.find(item => item.id === room)
      untick()
      setNotice((total === 1 ? byId.get(moving[0])?.name ?? 'Guest' : total + ' guests') + (room ? ' moved to ' + (typeof name === 'object' ? roomTitle(name) : name) : ' taken out of the room') + when + '.')
    }, true, moving)
  }

  // Those ticked who are still there: a part of a stay goes once it is joined to another.
  const picked = ticks.filter(id => byId.has(id) && stays.has(id))
  const isTicked = (guest: string) => picked.some(id => guestOf(id) === guest)
  function untick(left: string[] = []) { setTicks(left); setStuck(false); setTarget(''); setSpan('all') }
  // A message with nothing to undo goes once something else is picked.
  const quiet = () => { if (fromBoard && !canUndo) { setNotice(''); setError('') } }
  function tick(people: string[], ids: string[], on: boolean) {
    setTicks([...picked.filter(id => !people.includes(guestOf(id))), ...(on ? ids : [])]); setStuck(false); quiet()
  }
  // Tapping guests on the board ticks those nights of theirs; tapping them again unticks them.
  function pick(ids: string[]) {
    if (preview || busy) return
    const all = ids.every(id => picked.includes(id) || picked.includes(guestOf(id)))
    setTicks(all ? picked.filter(id => !ids.includes(id) && !ids.map(guestOf).includes(id)) : [...picked.filter(id => !ids.includes(id)), ...ids]); setStuck(false); quiet()
  }

  const seatsOf = (ids: string[]): Seat[] => ids.flatMap(id => { const [move] = nightsOf([id]); return move ? [{ id, nights: move.nights }] : [] })
  const openFor = (seats: Seat[]) => openRooms(rooms.map(room => {
    const { checkIn, checkOut } = bookingOf(room)
    return { id: room.id, beds: room.beds, for: room.for, booked: Boolean(room.hotelId), nights: { from: checkIn || '0000-01-01', to: checkOut || '9999-12-31' }, guests: room.guests }
  }), seats, stays)
  // Guessed dates follow the room's, when a guest gets one for their whole stay.
  const refit = (seat: Seat, room: Stay) => { const stay = stays.get(seat.id)!; return !turning.has(guestOf(seat.id)) && own.free.get(guestOf(seat.id))?.guess && seat.nights.from === stay.from && seat.nights.to === stay.to ? own.refit(seat.id, room) : seat.nights }
  const groupsFor = (seats: Seat[]) => groupSeats(seats, byId, guestGroup)

  // An empty room for each family ticked, or rooms by the rules for filling rooms. Those left over stay ticked.
  function assign(byRules: boolean) {
    const seats = seatsOf(picked)
    const { moves, left } = byRules ? assignByRules(seats, openFor, id => seats.length ? roomNow(id) : '', byId, saved, refit)
      : (result => ({ moves: result.moves, left: result.left.flatMap(group => group.seats.map(seat => seat.id)) }))(assignEmpty(groupsFor(seats), openFor(seats), refit))
    if (!moves.length) {
      setError(''); setUndo(undefined); setFromBoard(true); setStuck(left.length > 0)
      setNotice(left.length ? '' : seats.length ? 'They already have the rooms your rules would give them.' : 'No one was moved: they don’t stay that night.')
      return
    }
    void run(async () => {
      await orReload(() => save(moves))
      const where = [...new Set(moves.map(move => move.room))], here = (room: string) => moves.filter(move => move.room === room)
      const names = (room: string) => here(room).length === 1 ? byId.get(here(room)[0].guest)!.name : here(room).length + ' guests'
      // An empty room too small for the family is still theirs, with what it needs.
      const needs = byRules ? 0 : where.reduce((total, room) => total + Math.max(0, here(room).length - rooms.find(item => item.id === room)!.beds), 0)
      untick(left); setStuck(left.length > 0)
      setNotice((where.length > 3 ? count(moves.map(move => move.guest)) + ' guests have a room now.' : where.map(room => names(room) + ' in ' + roomName(room)).join(', ') + '.') + (needs ? ' Needs ' + mattressText(needs) + '.' : ''))
    }, true, moves.map(move => move.guest))
  }
  const roomNow = (id: string) => { const nights = nightsOf([id])[0]?.nights; return nights ? partsFor(guestOf(id)).find(part => part.room && meet(part, nights))?.room ?? '' : '' }

  function putBack() {
    const turns = undo!
    void run(async () => { await orReload(() => request(path + '/rooms/fill', { rooms: [], turns })); untick(); setNotice('Put back as it was.') }, true)
  }
  // Only while nothing else has changed: a planned room goes when it is left empty, and can't come back.
  const canUndo = Boolean(undo?.length && undo.every(({ guest, was, now }) => JSON.stringify(was) === JSON.stringify(turnsIn(savedRooms!, turns, guest)) && now.every(turn => !turn.room || rooms.some(room => room.id === turn.room))))

  const dragOf = (people: string[]) => ({
    draggable: !busy && !preview,
    // The drop areas appear a moment later: changing the page during dragstart can cancel the drag in Chrome.
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.setData('text/plain', people.join(' ')); event.dataTransfer.effectAllowed = 'move'
      setTimeout(() => { setSelected(undefined); setDragging(people) })
    },
    onDragEnd: endDrag,
  })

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
    return <button key={id} type="button" className="room-guest" aria-pressed={cards ? selected === id : picked.includes(id)} disabled={busy || preview}
      {...dragOf([id])} onClick={() => tapGuest(id)}
      onDragOver={event => { if (dragging?.length === 1 && dragging[0] !== id) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'; setOver(undefined) } }}
      onDrop={event => { if (dragging?.length !== 1) return; event.preventDefault(); event.stopPropagation(); const [guest] = dragging; endDrag(); swap(guest, id) }}>
      <span>{label}</span>{guest?.gender && <small>{guest.gender === 'male' ? (guest.child ? 'boy' : 'man') : guest.child ? 'girl' : 'woman'}</small>}
      {id !== guestOf(id) ? <small>{nightsText(stays.get(id)!)}</small> : withDate && <small>{guest?.arrivalDate ? 'from ' + dayLabel(guest.arrivalDate) : 'no arrival date'}</small>}
    </button>
  }

  const suggested = checks.filter(guest => guessGender(guest))
  const saveRoom = (room: Room, change: { label?: string; beds?: number; number?: string; hotel?: string; status?: Status; managedBy?: string; for?: string; checkIn?: string; checkOut?: string }) =>
    void run(() => request(path + '/rooms/' + room.id, { label: room.label, beds: room.beds, ...change }), !cards)
  const planned = rooms.filter(room => !room.hotelId)
  const emptyBooked = rooms.filter(room => room.hotelId && !room.guests.length).length
  const canFit = planned.some(room => room.guests.length) && emptyBooked > 0
  const hotelNights = hotels.map(hotel => nightsBetween(hotel.checkIn, hotel.checkOut)).find(count => count > 0)
  const planNights = nights ?? hotelNights ?? 2

  // A room's dates: from its first guest's arrival to its last guest's
  // departure, with the room's booked dates for guests who haven't given theirs.
  function roomDates(room: Room) {
    const hotel = bookingOf(room)
    const people = room.guests.map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest))
    const ins = people.map(guest => guest.arrivalDate || hotel.checkIn).filter(Boolean).sort()
    const outs = people.map(guest => guest.departureDate || hotel.checkOut).filter(Boolean).sort()
    const checkIn = ins[0] ?? hotel.checkIn, checkOut = outs.at(-1) ?? hotel.checkOut
    return { checkIn, checkOut, nights: nightsBetween(checkIn, checkOut) }
  }

  // Each room is charged for its own nights: guests arriving late or leaving early change them.
  function hotelCost(hotel: Hotel) {
    return rooms.filter(room => room.hotelId === hotel.id).reduce((total, room) => total + (room.ratePaise ?? 0) * roomDates(room).nights, 0)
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
    const header = ['Room no.', 'Room', 'Beds', 'Guests', 'Family', 'Mobile', 'Check-in', 'Check-out', 'Nights', 'Extra mattresses', 'Status', 'Handled by']
    const lines = rooms.filter(room => room.hotelId === hotel.id && room.guests.length)
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || a.label.localeCompare(b.label))
      // A room used again after a checkout has a line for each group of guests.
      .flatMap(room => {
        const turns = inTurn(room.guests, stays)
        return turns.map(({ guests, checkIn, checkOut }) => ({ room, guests, dates: turns.length > 1 ? { checkIn, checkOut, nights: nightsBetween(checkIn, checkOut) } : roomDates(room) }))
      })
      .map(({ room, guests, dates }) => {
        const people = [...new Set(guests.map(guestOf))].map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest))
        const { extra } = crowding(guests.flatMap(id => stays.get(id) ?? []), room.beds)
        return [room.number, room.label, String(room.beds), people.map(guest => guest.name).join(', '),
          [...new Set(people.map(guest => guest.household).filter(Boolean))].join(', '),
          // One number to reach the room: the first guest in it who has one.
          people.find(guest => guest.phone?.trim())?.phone?.trim() ?? '', dates.checkIn, dates.checkOut,
          dates.nights ? String(dates.nights) : '', String(extra || ''), room.status ? statusLabels[room.status] : '', room.managedBy ?? '']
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
      + '<h1>' + escape(hotel.name) + '</h1><p>Rooming list · ' + rooms.filter(room => room.hotelId === hotel.id && room.guests.length).length + ' rooms · ' + new Set(rooms.filter(room => room.hotelId === hotel.id).flatMap(room => room.guests.map(guestOf))).size + ' guests</p>'
      + '<table><thead><tr>' + header.map(cell => '<th>' + escape(cell) + '</th>').join('') + '</tr></thead><tbody>'
      + lines.map(line => '<tr>' + line.map(cell => '<td>' + escape(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table>')
    page.document.close()
    page.focus()
    page.print()
  }

  function fit() {
    void run(async () => {
      const result = await request<{ fitted: number; left: number[]; nights: number }>(path + '/rooms/fit', {})
      const sizes = new Map<number, number>()
      for (const guests of result.left) sizes.set(guests, (sizes.get(guests) ?? 0) + 1)
      const still = [...sizes].sort((a, b) => b[0] - a[0]).map(([guests, count]) => count + ' for ' + guests).join(', ')
      setNotice(result.fitted + (result.fitted === 1 ? ' room' : ' rooms') + ' fitted into your hotels.'
        + (still ? ' Still to book: rooms ' + still + '.' + (result.nights ? ' ' + result.nights + (result.nights === 1 ? ' of them has' : ' of them have') + ' a room that isn’t booked on all their nights.' : '')
        + (groups.length ? ' Rooms for one side or group were kept for them.' : '') : ' Everyone planned has a booked room.'))
    })
  }

  // Who rooms are for, when they aren't all for anyone, and what each night looks like for the group shown.
  const inHotels = rooms.length - planned.length
  const booked = rooms.filter(room => room.hotelId)
  const groups = booked.some(room => room.for) ? [...new Set(booked.map(room => room.for))].sort((a, b) => Number(!a) - Number(!b)
    || Number(!['bride', 'groom'].includes(a)) - Number(!['bride', 'groom'].includes(b)) || a.localeCompare(b)) : []
  const named = groups.filter(name => name && name !== 'bride' && name !== 'groom')
  const shownGroup = group !== undefined && groups.includes(group) ? group : undefined
  const guestGroup = (id: string) => { const guest = byId.get(id); return guest ? groupOfGuest(guest, named) : '' }
  // A room not booked yet is for the group of the people in it, when they are all of one.
  const roomGroup = (room: Room) => room.hotelId ? room.for : new Set(room.guests.map(guestGroup)).size === 1 ? guestGroup(room.guests[0]) : ''
  const inGroup = (room: Room) => shownGroup === undefined || roomGroup(room) === shownGroup
  const nightRooms = rooms.filter(inGroup).map(room => {
    const { checkIn, checkOut } = bookingOf(room)
    return { for: roomGroup(room), booked: Boolean(room.hotelId), beds: room.beds, stays: staysIn(room), nights: { from: checkIn || '0000-01-01', to: checkOut || '9999-12-31' } }
  })
  const table = nightTable(nightRooms, staying.filter(guest => shownGroup === undefined || guestGroup(guest.id) === shownGroup)
    .flatMap(guest => idsOf(guest.id)).map(id => ({ stay: stays.get(id)!, placed: placed.has(id) })))
  const lent = booked.filter(room => room.for && inGroup(room) && room.guests.some(id => guestGroup(id) !== room.for)).length
  const guessed = staying.filter(guest => (!guest.arrivalDate || !guest.departureDate) && (shownGroup === undefined || guestGroup(guest.id) === shownGroup)).length
  const crowded = rooms.filter(room => crowd.get(room.id)!.extra > 0)
  const mattresses = crowded.reduce((total, room) => total + crowd.get(room.id)!.extra, 0)
  const mattressText = (extra: number) => extra + (extra === 1 ? ' extra mattress' : ' extra mattresses')
  const mattressNights = (room: Room) => { const { from, to } = crowd.get(room.id)!; return dayLabel(from) && dayLabel(to) ? dayLabel(from) + ' – ' + dayLabel(to) : '' }

  const warningsOf = new Map(rooms.map(room => [room.id, roomWarnings(room, byId, rules, stays, room.hotelId ? bookingOf(room) : undefined)]))
  const toCheck = rooms.filter(room => warningsOf.get(room.id)!.length)
  const inView = (room: Room) => inGroup(room) && (view === 'free' ? spare(room) > 0 : view === 'mattress' ? crowd.get(room.id)!.extra > 0
    : view !== 'check' || warningsOf.get(room.id)!.length > 0)
  const views = ([['', 'All rooms', rooms.filter(inGroup).length], ['free', 'With free beds', rooms.filter(room => inGroup(room) && spare(room)).length],
    ['mattress', 'Extra mattress', crowded.filter(inGroup).length], ['check', 'To check', toCheck.filter(inGroup).length]] as const)
    .filter(([value, , count]) => !value || count > 0 || value === view)
  const early = (list ?? []).filter(guest => needsRoom(guest) && arrivesEarly(guest))

  // How a room looks for these guests on their own nights. Every room is offered: a full one says what it needs.
  function roomFor(room: Room, people: string[]) {
    const moving = nightsOf(people), coming = moving.map(({ nights }) => nights)
    if (!coming.length) return { text: 'no one to move that night', order: 0 }
    const { free, extra } = roomWith(room.guests.filter(id => !moving.some(({ guest }) => guest === guestOf(id))).flatMap(id => stays.get(id) ?? []), coming, room.beds)
    const nights = bookingOf(room), away = Boolean(room.hotelId) && coming.some(stay => (nights.checkIn && stay.from < nights.checkIn) || (nights.checkOut && stay.to > nights.checkOut))
    const others = room.for && people.some(id => guestGroup(id) !== room.for)
    return { text: [[free > 0 ? free + ' free' : 'full', extra > 0 && 'needs ' + mattressText(extra)].filter(Boolean).join(', '), others && 'for ' + forGroup(room.for), away && 'not booked all their nights'].filter(Boolean).join(', '),
      order: (extra ? 1 : 0) + (others ? 2 : 0) + (away ? 4 : 0) }
  }
  const roomChoices = (people: string[]) => <>
    <option value="" disabled>Choose a room</option>
    {[...hotels.map(hotel => ({ name: hotel.name, list: rooms.filter(room => room.hotelId === hotel.id) })), { name: 'Not booked yet', list: planned }]
      .map(({ name, list }) => ({ name, list: list.filter(room => !isIn(people, room.id)).map(room => ({ room, ...roomFor(room, people) })).sort((a, b) => a.order - b.order) })).filter(({ list }) => list.length)
      .map(({ name, list }) => <optgroup key={name} label={name}>{list.map(({ room, text }) =>
        <option key={room.id} value={room.id}>{roomTitle(room)} · {text}</option>)}</optgroup>)}
    <option value="new">A new room</option>
  </>

  const nightChosen = table.some(item => item.night === night) ? night : ''
  const nightShown = cards ? '' : nightChosen
  // A guest's rooms on the day shown, or in turn, and the parts of their stay without one.
  function roomsOf(guest: string) {
    const shown = partsFor(guest).map((part, index) => ({ ...part, id: idsOf(guest)[index] ?? guest })).filter(part => !nightShown || onNight(part, nightShown))
    const short = (id: string) => { const room = rooms.find(room => room.id === id); return room ? room.number || room.label : 'no room' }
    return { text: shown.some(part => part.room) ? shown.map((part, index) => short(part.room) + (index ? ' from ' + dayLabel(part.from) : '')).join(', ') : '', missing: shown.filter(part => !part.room).map(part => part.id) }
  }
  const boardRoom = (room: Room): BoardRoom => {
    const { checkIn, checkOut } = bookingOf(room)
    return { id: room.id, label: room.label, number: room.number, name: roomTitle(room), beds: room.beds, for: roomGroup(room), booked: Boolean(room.hotelId), nights: { from: checkIn || '0000-01-01', to: checkOut || '9999-12-31' },
      parties: partiesOf(room.guests, byId, stays), extra: crowd.get(room.id)!.extra, checks: warningsOf.get(room.id)!.length }
  }
  const roomCount = (count: number) => count + (count === 1 ? ' room' : ' rooms')
  // Rooms kept for someone else that this group's guests are in.
  const borrowed = shownGroup === undefined ? [] : booked.filter(room => !inGroup(room) && room.guests.some(id => guestGroup(id) === shownGroup))
  const boardGroups = cards ? [] : [...hotels.map(hotel => ({ key: hotel.id, name: hotel.name, more: '', list: rooms.filter(room => room.hotelId === hotel.id && inGroup(room)) })),
    { key: 'planned', name: 'Not booked yet', more: '', list: planned.filter(inGroup) }, { key: 'borrowed', name: 'From others', more: ' outside this group’s own', list: borrowed }]
    .filter(({ list }) => list.length).map(({ key, name, more, list }) => ({ key, name, note: roomCount(list.length) + more, rooms: list.map(boardRoom) }))
  const chooseDay = (day: string) => { setNight(day); setSpan('all'); setStuck(false); quiet() }
  function showCards(on: boolean, next: typeof view = '') { setCards(on); setView(next); setSelected(undefined); untick(); setMore(false); setPlanning(false) }

  // Takes everyone out of a room, or removes it with everyone out. Asks first only
  // when someone in it still needs a stay, as they go back to the waiting list.
  function emptyRoom(room: Room, remove = false) {
    const waiting = [...new Set(room.guests.map(guestOf))].map(id => byId.get(id)).filter((guest): guest is PlanGuest => Boolean(guest && needsRoom(guest)))
    const back = waiting.length === 1 ? '1 guest needs' : waiting.length + ' guests need'
    if (waiting.length && !window.confirm((remove ? 'Remove ' : 'Clear ') + room.label + '? ' + back + ' a room again.')) return
    void run(async () => {
      await request(path + '/rooms/' + room.id, remove ? { remove: true } : { clear: true })
      setEditingRoom(undefined)
      if (room.guests.length) setNotice(room.label + (remove ? ' is removed.' : ' is cleared, and the room is free.') + (waiting.length ? ' ' + back + ' a room again.' : ''))
    }, !cards, [...new Set(room.guests.map(guestOf))])
  }

  // A plan for the rooms as they are shown, as it is saved: guests with one room, and the turns of the others.
  function filled(changes: { id: string; was: string[]; guests: string[] }[]) {
    const moved = new Map<string, string>(), turns = (id: string) => turning.has(guestOf(id))
    for (const { was, guests } of changes) for (const id of was) if (turns(id) && !guests.includes(id)) moved.set(id, '')
    for (const { id: room, was, guests } of changes) for (const id of guests) if (turns(id) && !was.includes(id)) moved.set(id, room)
    return {
      rooms: changes.map(({ id, guests }) => { const was = savedRooms!.find(room => room.id === id)?.guests ?? []; return { id, was, guests: [...was.filter(turns), ...guests.filter(id => !turns(id))] } })
        .filter(({ was, guests }) => was.length !== guests.length || was.some(id => !guests.includes(id))),
      turns: [...new Set([...moved.keys()].map(guestOf))].map(guest => ({ guest, was: turnsOf(guest), now: [...moved].filter(([id]) => guestOf(id) === guest)
        .reduce((next, [id, room]) => changeTurns(stays.get(guest)!, next, stays.get(id)!, room), turnsOf(guest)) })),
    }
  }

  const roomName = (id: string) => { const room = rooms.find(room => room.id === id); return room ? roomTitle(room) : 'no room' }
  const labelNames = [...new Set(guests.flatMap(guest => guest.labels ?? []))].sort((a, b) => a.localeCompare(b))

  const roomCard = (room: Room) => {
    const warnings = warningsOf.get(room.id)!, editing = editingRoom === room.id
    const dates = roomDates(room), { extra, most } = crowd.get(room.id)!
    const about = [room.for && 'For ' + forGroup(room.for),
      room.guests.length > 0 && (room.checkIn || room.checkOut) && (dates.checkIn !== bookingOf(room).checkIn || dates.checkOut !== bookingOf(room).checkOut) && 'booked ' + (dayLabel(bookingOf(room).checkIn) || '?') + ' – ' + (dayLabel(bookingOf(room).checkOut) || '?')].filter(Boolean).join(' · ')
    return <article key={room.id} className={'room-card' + (warnings.length ? ' has-warning' : '') + (extra ? ' needs-mattress' : '') + (over === room.id ? ' is-drop' : '')}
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
        <span className="room-beds" role="img" aria-label={most + ' of ' + room.beds + ' beds taken'}>{most}/{room.beds}</span>
      </div>
      {(dates.checkIn || dates.checkOut) && <p className="room-dates">{dayLabel(dates.checkIn) || '?'} – {dayLabel(dates.checkOut) || '?'}
        {spare(room) > 0 && ' · ' + spare(room) + (spare(room) === 1 ? ' free bed' : ' free beds')}</p>}
      {extra > 0 && <p className="room-mattress">{['Needs ' + mattressText(extra), mattressNights(room)].filter(Boolean).join(', ')}</p>}
      {about && <p className="room-dates">{about[0].toUpperCase() + about.slice(1)}</p>}
      {(room.number || room.managedBy) && <p className="room-dates">{[room.number && 'Room no. ' + room.number, room.managedBy && 'Handled by ' + room.managedBy].filter(Boolean).join(' · ')}</p>}
      <div className="room-booking">
        {room.hotelId && <button type="button" className={'room-status is-' + (room.status || 'unset')} disabled={busy || preview}
          aria-label={statusLabels[room.status ?? ''] + '. Tap to change.'} onClick={() => saveRoom(room, { status: nextStatus[room.status ?? ''] })}>
          {statusLabels[room.status ?? '']}</button>}
        <button type="button" className="focus-secondary room-edit" aria-expanded={editing} aria-label={(editing ? 'Done editing ' : 'Edit ') + room.label}
          onClick={() => { setNamingGroup(false); setEditingRoom(editing ? undefined : room.id) }}><Icon name={editing ? 'check' : 'edit'} />{editing ? 'Done' : 'Edit'}</button>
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
        {room.hotelId && <>
          <GroupChoice value={room.for} naming={namingGroup} groups={named} labels={labelNames} disabled={busy || preview}
            onChange={value => { setNamingGroup(false); if (value !== room.for) saveRoom(room, { for: value }) }} onName={setNamingGroup} />
          {(['checkIn', 'checkOut'] as const).map(end => <label key={end}>{end === 'checkIn' ? 'Booked from' : 'Booked until'}<input key={bookingOf(room)[end]} type="date" defaultValue={bookingOf(room)[end]} disabled={busy || preview}
            onBlur={event => {
              const next = { ...bookingOf(room), [end]: event.currentTarget.value }
              if (next[end] === bookingOf(room)[end]) return
              if (next.checkIn && next.checkOut && next.checkOut <= next.checkIn) { setError('Choose a check-out after the check-in for ' + room.label + '.'); return }
              // Nights that match the hotel's are the hotel's again, so they follow it.
              const hotel = hotels.find(hotel => hotel.id === room.hotelId)
              saveRoom(room, next.checkIn === (hotel?.checkIn ?? '') && next.checkOut === (hotel?.checkOut ?? '') ? { checkIn: '', checkOut: '' } : next)
            }} /></label>)}
        </>}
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

  const people = (total: number) => total + (total === 1 ? ' guest' : ' guests')
  const said = (notice || error || canUndo) && <><SavedNotice>{notice}</SavedNotice><ErrorNotice>{error}</ErrorNotice>
    {canUndo && <button type="button" className="focus-secondary" disabled={busy || preview} onClick={putBack}><Icon name="refresh" />Undo</button>}
    {fromBoard && !busy && <button type="button" className="studio-link" onClick={() => { setNotice(''); setError(''); setUndo(undefined) }}>Close</button>}</>
  // What else deserves a look; each opens where it is settled.
  const toSee: [string, () => void][] = ([[crowded.length > 0, mattressText(mattresses), '.room-mattresses'], [early.length > 0, people(early.length) + ' before 6 am', '.room-early'], [checks.length > 0, people(checks.length) + ' to mark as man, woman or child', '.room-check'],
    [importable > 0, roomCount(importable) + ' to bring in from your list', '.room-hotels'], [canFit, 'planned rooms to fit into hotels', '.room-hotels']] as [boolean, string, string][])
    .flatMap(([there, text, where]) => there ? [[text, () => { setMore(true); setTimeout(() => document.querySelector('.room-planner ' + where)?.scrollIntoView({ block: 'center' })) }] as [string, () => void]] : [])
  if (toCheck.length && !cards) toSee.push([roomCount(toCheck.length) + ' to check', () => showCards(true, 'check')])

  const pickedNames = [...new Set(picked.map(guestOf))].map(id => byId.get(id)!.name)
  const groupLeft = stuck && !busy ? groupsFor(seatsOf(picked))[0] : undefined
  const familyKey = (id: string) => { const guest = byId.get(id); return guest ? familyOf(guest) : id }
  const ways = groupLeft ? waysOn(groupLeft, openFor(seatsOf(picked)), familyKey) : []
  // What a family is called in a sentence: one person by name, more by their household.
  const callThem = (ids: string[]) => { const [first, ...others] = [...new Set(ids.map(guestOf))].map(id => byId.get(id)!); return !others.length ? first.name : first.household && others.every(guest => familyKey(guest.id) === familyKey(first.id)) ? partiesOf([first.id, others[0].id], byId, stays)[0].name : first.name + ' and ' + others.length + (others.length === 1 ? ' other' : ' others') }
  const wayText = ({ kind, room: id, with: others, extra }: WayOn) => { const room = roomName(id); return kind === 'share' ? 'Share ' + room + ' with ' + callThem(others) : kind === 'mattress' ? 'Add ' + mattressText(extra) + ' in ' + room + ' with ' + callThem(others)
    : kind === 'swap' ? 'Use ' + room + ' and move ' + callThem(others) + ' out' : 'Use ' + room + ', kept for ' + forGroup(rooms.find(item => item.id === id)!.for) }
  function goWay({ kind, room, with: others }: WayOn | { kind: 'new'; room: 'new'; with: string[] }) {
    const ids = groupLeft!.seats.map(seat => seat.id), rest = picked.filter(id => !ids.includes(id)), moving = nightsOf(ids), name = callThem(ids)
    // Those who make way have no room on the nights they were there, and are ticked next.
    const out = kind === 'swap' ? openFor(seatsOf(ids)).find(item => item.id === room)!.there.filter(seat => others.includes(seat.id)) : []
    void run(async () => {
      await orReload(() => kind === 'new' ? send(ids, 'new') : save([...out.map(seat => ({ guest: guestOf(seat.id), nights: seat.nights, room: '' })), ...moving.map(move => ({ ...move, room }))]))
      untick(out.length ? [...new Set(out.map(seat => guestOf(seat.id)))] : rest); setStuck(!out.length && rest.length > 0)
      setNotice(name + (kind === 'new' ? ' moved to a new room' : ' moved to ' + roomName(room)) + '.' + (out.length ? ' Now choose a room for ' + callThem(out.map(seat => seat.id)) + '.' : ''))
    }, true, [...moving.map(({ guest }) => guest), ...out.map(seat => guestOf(seat.id))])
  }

  return <section className="focus-card room-planner" aria-labelledby="room-planner-title">
    <div className="room-planner-head">
      <div><h2 id="room-planner-title">Room planner</h2>
        {staying.length > 0 && <p className="room-planner-summary">{people(staying.length)} staying · <strong>{unplaced.length ? count(unplaced.map(guest => guest.id)) + ' without a room' : 'everyone has a room'}</strong>
          {rooms.length > 0 && <> · {freeBeds} free {freeBeds === 1 ? 'bed' : 'beds'} in {roomCount(rooms.length)}</>}</p>}</div>
      <div className="room-planner-buttons">
        {inHotels > 0 && staying.length > 0 && !filling && <button type="button" onClick={() => { setPlanning(false); setMore(false); setSelected(undefined); untick(); setFilling(true) }}><Icon name="check" />Fill rooms automatically</button>}
        <button type="button" className="focus-secondary" aria-expanded={more} onClick={() => { setMore(!more); setFilling(false); quiet() }}><Icon name="list" />Hotels and more</button>
      </div>
    </div>
    {toSee.length > 0 && !more && !filling && <p className="room-to-see">{toSee.map(([text, open], index) => <span key={text}>{index > 0 && ' · '}<button type="button" className="studio-link" onClick={open}>{text}</button></span>)}</p>}
    {!staying.length && <p className="focus-note">Mark guests with “Stay required: Yes” in the Guest List, and they appear here.</p>}
    {preview && <p className="focus-note">This is a sample: the planner is read-only.</p>}
    {said && !fromBoard && <div className="room-said">{said}</div>}
    {filling && <RoomFill guests={toFill.guests} stays={stays} freeStays={toFill.free} refit={toFill.refit} rooms={fillable} unbooked={planned} busy={busy} readOnly={preview} unsettled={checks.length} saved={saved}
      onClose={() => setFilling(false)} onSave={(changes, count, { keepSides, borrow, reuse, extra, spare, guess }) => void run(async () => {
        // Someone else may have moved guests meanwhile: then show the rooms as they are now, with the reason.
        try { await request(path + '/rooms/fill', { ...filled(changes), rules: { keepSides, borrow, reuse, extra, spare, guess } }) } catch (failure) { await load(); throw failure }
        setFilling(false)
        setNotice('Rooms saved. ' + (count === 1 ? '1 guest has' : count + ' guests have') + ' a new room.')
      }, false, changes.flatMap(change => [...change.was, ...change.guests]).map(guestOf))} />}
    {more && <div className="room-more">
    <section className="room-hotels" aria-labelledby="room-hotels-title">
      <div className="room-planner-head"><h3 id="room-hotels-title">Hotels and bookings{hotels.length > 0 && <small> · {hotels.length} {hotels.length === 1 ? 'hotel' : 'hotels'}, {rooms.filter(room => room.hotelId && room.status === 'confirmed').length} of {inHotels} rooms confirmed</small>}</h3>
        {!hotelForm && <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => setHotelForm('new')}><Icon name="add" />Add hotel</button>}</div>
      {!hotels.length && !hotelForm && <p className="focus-note">Booked rooms somewhere? Add the hotel with how many rooms of each size,
        then fit your plan into them.</p>}
      {hotels.length > 0 && <p className="focus-note">For hotels you choose to show, guests see rooms marked <strong>Confirmed</strong> on their RSVP
        link: the hotel, room number, dates and map, with only their own household’s names. Rooms take their dates from their guests’ arrival
        and departure, or the hotel’s dates.</p>}
      <ul className="room-hotel-list">{hotels.map(hotel => {
        const booked = rooms.filter(room => room.hotelId === hotel.id)
        const stay = nightsBetween(hotel.checkIn, hotel.checkOut)
        const kinds = groups.flatMap(name => { const count = booked.filter(room => room.for === name).length; return count ? [count + ' for ' + forGroup(name)] : [] })
        const cost = hotelCost(hotel)
        const unpriced = booked.filter(room => !room.ratePaise).length
        return <li key={hotel.id}><span><strong>{hotel.name}</strong>
          {(hotel.checkIn || hotel.checkOut) && <small> · {dayLabel(hotel.checkIn) || '?'} – {dayLabel(hotel.checkOut) || '?'}{stay > 0 && ' · ' + stay + (stay === 1 ? ' night' : ' nights')}</small>}
          <small> · {booked.length} booked, {booked.filter(room => room.status === 'confirmed').length} confirmed, {booked.filter(room => !room.guests.length).length} empty</small>
          {kinds.length > 0 && <small> · {kinds.join(', ')}</small>}
          {cost > 0 && <small> · about {rupees(cost)}{unpriced > 0 && ' (' + unpriced + ' rooms without a rate)'}</small>}
          <small> · {hotel.showGuests ? 'shown to guests' : 'hidden from guests'}</small></span>
          <span className="room-hotel-actions">
            {booked.some(room => room.guests.length) && <>
              <button type="button" className="studio-link" onClick={() => printList(hotel)}>Print rooming list</button>
              <button type="button" className="studio-link" onClick={() => downloadList(hotel)}>Download for Excel</button></>}
            <button type="button" className="studio-link" disabled={busy || preview} onClick={() => setHotelForm(hotel.id)}>Edit hotel and rooms</button>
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
      {hotelForm && <HotelForm key={hotelForm} hotel={hotels.find(hotel => hotel.id === hotelForm)} rooms={booked.filter(room => room.hotelId === hotelForm)} weddingDate={weddingDate}
        places={places} groups={named} labels={labelNames} busy={busy} onCancel={() => setHotelForm(undefined)}
        onSave={body => void run(async () => { await request(path + '/rooms/hotel', body); setHotelForm(undefined) })} />}
      {canFit && <button type="button" disabled={busy || preview} onClick={fit}>Fit plan into hotels</button>}
      {importable > 0 && <p className="room-import"><span>Your room list below has <strong>{importable}</strong>
        {importable === 1 ? ' room' : ' rooms'} not in the planner yet.</span>
        <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => void run(async () => {
          const result = await request<{ rooms: number }>(path + '/rooms/import-list', {})
          setNotice(result.rooms + (result.rooms === 1 ? ' room' : ' rooms') + ' brought in, with their hotels, numbers and guests.')
        })}>Bring them in</button></p>}
    </section>
      <div className="room-more-buttons">
        {staying.length > 0 && rooms.length > 0 && <button type="button" className="focus-secondary" aria-expanded={planning} onClick={() => setPlanning(value => !value)}>{planning ? 'Close plans' : 'Compare sharing plans'}</button>}
        {rooms.length > 0 && <button type="button" className="focus-secondary" onClick={() => showCards(!cards)}>{cards ? 'Show all days' : 'Show room cards'}</button>}</div>
    {planning && staying.length > 0 && <div className="room-plans">
      <h3>How many rooms?</h3>
      {toCheck.length > 0 && <p className="room-plan-flag">Your current rooms have {toCheck.length} to check, such as too many guests or a mix of families.
        {' '}<button type="button" className="studio-link" onClick={() => { showCards(true, 'check') }}>See them first</button></p>}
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
            + (roomKind(beds))).join(' · ')}</td>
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
    <RoomNights nights={table} groups={groups.map(name => ({ group: name, rooms: booked.filter(room => room.for === name).length }))} group={shownGroup} onGroup={setGroup}
      title={shownGroup === undefined ? 'Each night' : booked.filter(inGroup).length + ' of ' + booked.length + ' booked rooms are for ' + forGroup(shownGroup)}
      note={[guessed > 0 && guessed + (guessed === 1 ? ' guest hasn’t' : ' guests haven’t') + ' given both dates, so their family’s, their functions’ or the hotel’s are used.',
        lent > 0 && lent + (lent === 1 ? ' room is' : ' rooms are') + ' used by guests from outside the group ' + (lent === 1 ? 'it is' : 'they are') + ' for.'].filter(Boolean).join(' ')} />
    {early.length > 0 && <section className="room-early" aria-labelledby="room-early-title">
      <h3 id="room-early-title">{early.length} {early.length === 1 ? 'guest arrives' : 'guests arrive'} before 6 am</h3>
      <p>{early.slice(0, 5).map(guest => guest.name + ' (' + dayLabel(guest.arrivalDate!) + ', ' + earlyTime(guest.arrivalTime!) + ')').join(', ')}{early.length > 5 && ' and ' + (early.length - 5) + ' more'}.{' '}
        {saved.holdEarly ? 'Their stay is counted from the night before, so a room is ready when they arrive.' : 'Hotels usually give rooms from the afternoon, so they may need a room from the night before.'}</p>
      <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => void run(() => request(path + '/rooms/rules', { holdEarly: !saved.holdEarly }))}>
        {saved.holdEarly ? 'Count from the day they arrive' : 'Count the night before too'}</button>
    </section>}
    {crowded.length > 0 && <section className="room-mattresses" aria-labelledby="room-mattresses-title">
      <h3 id="room-mattresses-title">{mattressText(mattresses)} to arrange</h3>
      <ul>{crowded.map(room => <li key={room.id}><strong>{[hotels.find(hotel => hotel.id === room.hotelId)?.name ?? 'Not booked yet', roomTitle(room)].join(' · ')}</strong>{' '}
        {[mattressText(crowd.get(room.id)!.extra), mattressNights(room)].filter(Boolean).join(', ')} <small>{crowd.get(room.id)!.most} people, {room.beds} {room.beds === 1 ? 'bed' : 'beds'}</small></li>)}</ul>
    </section>}
    </div>}
    {(more || filling) && <>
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
    </details>}    </>}

    {cards ? <>
      <div className="room-planner-head"><h3>Room cards</h3><button type="button" className="focus-secondary" onClick={() => showCards(false)}><Icon name="back" />Back to all days</button></div>
    {selected && <form className="room-moving" onSubmit={event => {
      event.preventDefault()
      const id = String(new FormData(event.currentTarget).get('room')), room = rooms.find(room => room.id === id)
      // A room listed with a free bed may have been filled by someone else meanwhile; then they are told, and choose again.
      moveTo(id, Boolean(room && room.guests.length < room.beds))
    }}><span role="status">Moving <strong>{byId.get(selected)?.name}</strong>. Choose a room, or tap another guest to swap.</span>
      <select key={selected} name="room" required aria-label={'Room for ' + (byId.get(selected)?.name ?? 'this guest')} defaultValue="" disabled={busy}>
        {roomChoices([selected])}
      </select>
      <button disabled={busy}>Move</button>
      <button type="button" className="studio-link" onClick={() => setSelected(undefined)}>Cancel</button></form>}
    {cards && (unplaced.length > 0 || selected || dragging) && <div className={'room-card room-unplaced' + (over === '' ? ' is-drop' : '')} {...dropZone('')}>
      <h3>Not in a room yet · {unplaced.length}</h3>
      <div className="room-guests">{unplaced.map(guest => chip(guest.id, true))}</div>
      {selected && roomOf(selected) && <button type="button" className="focus-secondary" onClick={() => moveTo('')}>Take out of the room</button>}
    </div>}
        <div className="guest-summary" role="group" aria-label="Rooms to show">{views.map(([value, label, count]) =>
          <button type="button" className="focus-secondary" key={value} aria-pressed={view === value} onClick={() => setView(value)}><strong>{count}</strong> {label}</button>)}</div>
        {!rooms.some(inView) && <p className="focus-note">{view === 'check' ? 'Nothing left to check.' : 'No free beds left.'}</p>}
      {cards && hotels.map(hotel => {
        const booked = rooms.filter(room => room.hotelId === hotel.id)
        const free = booked.reduce((total, room) => total + spare(room), 0)
        return booked.some(inView) && <div key={hotel.id} className="room-group">
          <h3>{hotel.name} <small>{(hotel.checkIn || hotel.checkOut) && (dayLabel(hotel.checkIn) || '?') + ' – ' + (dayLabel(hotel.checkOut) || '?') + ' · '}
            {booked.length} {booked.length === 1 ? 'room' : 'rooms'} · {free} free {free === 1 ? 'bed' : 'beds'}</small></h3>
          <div className="room-grid">{booked.filter(inView).map(roomCard)}</div>
        </div>
      })}
      {cards && planned.some(inView) && <div className="room-group">
        {hotels.length > 0 && <h3>Not booked yet <small>{planned.length} rooms</small></h3>}
        <div className="room-grid">{planned.filter(inView).map(roomCard)}</div>
      </div>}
      {selected && <button type="button" className="focus-secondary" onClick={() => moveTo('new')}>Move {firstName(selected)} to a new room</button>}
      <p className="focus-note">Tap a guest, then choose a room at the top or “Move here” on a room. Tap two guests to swap them. With a mouse you can also drag guests. Tap a room’s name to rename it.
        Families come from the Household column in the Guest List.</p>
    </> : (staying.length > 0 || rooms.length > 0) && <>
      {oneAtATime && staying.length > 0 && rooms.length > 0 && <div className="room-sides-phone" role="group" aria-label="What to show">{([['guests', 'Guests'], ['rooms', 'Rooms, all days']] as const).map(([value, label]) =>
        <button type="button" key={value} className="focus-secondary" aria-pressed={side === value} onClick={() => setSide(value)}>{label}</button>)}</div>}
      <div className={'room-work' + (rooms.length && staying.length ? '' : ' is-single')}>
        {staying.length > 0 && (!oneAtATime || side === 'guests' || !rooms.length) && <RoomGuests only={shownGroup === undefined ? undefined : groupName(shownGroup)} onEveryone={() => setGroup(undefined)} guests={staying.filter(guest => shownGroup === undefined || guestGroup(guest.id) === shownGroup)} stays={stays} nights={table} day={nightShown} onDay={chooseDay}
          roomsOf={roomsOf} ticked={isTicked} onTick={tick} disabled={busy || preview} dragOf={dragOf} dropZone={dropZone('')} over={over === ''} />}
        {rooms.length > 0 && (!oneAtATime || side === 'rooms' || !staying.length) && <RoomBoard nights={table} day={nightShown} onDay={chooseDay} groups={boardGroups} phone={phone}
          sides={groups.map(name => ({ group: name, rooms: booked.filter(room => room.for === name).length }))} side={shownGroup} onSide={setGroup} stays={stays} nameOf={id => byId.get(id)?.name ?? 'Removed guest'} groupOf={guestGroup}
          ticked={ids => ids.every(id => picked.includes(id) || picked.includes(guestOf(id)))} onPick={pick} disabled={busy || preview}
          putting={picked.length ? id => ({ here: isIn(picked, id), text: roomFor(rooms.find(room => room.id === id)!, picked).text, count: count(picked) }) : undefined} onPut={id => moveTogether(picked, id)}
          open={editingRoom} onOpen={id => { setNamingGroup(false); setEditingRoom(editingRoom === id ? undefined : id) }} details={id => roomCard(rooms.find(room => room.id === id)!)}
          onNumber={(id, number) => saveRoom(rooms.find(room => room.id === id)!, { number })} dropZone={dropZone} dragOf={dragOf} over={over} />}
      </div>
      {(picked.length > 0 || (said && fromBoard)) && <div className="room-bar-holder">
        {said && fromBoard && <div className="room-said">{said}</div>}
        {picked.length > 0 && <section className="room-bar" aria-label="Give a room">
          <div className="room-bar-who"><p role="status"><strong>{people(count(picked))} ticked</strong> <span>{pickedNames.slice(0, 3).join(', ')}{pickedNames.length > 3 && ' and ' + (pickedNames.length - 3) + ' more'}</span></p>
            {picked.some(id => roomNow(id)) && <button type="button" className="is-link" disabled={busy || preview} onClick={() => moveTogether(picked, '')}>Take out</button>}
            <button type="button" className="is-link" onClick={() => untick()}>Cancel</button></div>
          <div>
            {nightShown && <select aria-label="Nights to change" value={span} disabled={busy} onChange={event => { setSpan(event.target.value as Span); setStuck(false) }}>
              <option value="all">All their nights</option><option value="only">Only {dayLabel(nightShown)}</option><option value="on">From {dayLabel(nightShown)} on</option></select>}
            <button type="button" disabled={busy || preview} onClick={() => assign(false)}>{groupsFor(seatsOf(picked)).length > 1 ? 'Assign empty rooms' : 'Assign an empty room'}</button>
            {inHotels > 0 && <button type="button" className="is-quiet" disabled={busy || preview} onClick={() => assign(true)}>Assign by your rules</button>}
            <form onSubmit={event => { event.preventDefault(); moveTogether(picked, target) }}><select key={picked.join()} aria-label="Room for those ticked" value={target} required disabled={busy || preview} onChange={event => setTarget(event.target.value)}>{roomChoices(picked)}</select>
              {target && <button disabled={busy || preview}>Move</button>}</form>
          </div>
          {groupLeft && <div className="room-ways" role="status"><strong>No empty room suits {callThem(groupLeft.seats.map(seat => seat.id))}{groupLeft.seats.length > 1 && ' (' + groupLeft.seats.length + ')'} on these nights.</strong> You can:
            <div>{ways.map(way => <button type="button" className="focus-secondary" key={way.kind} disabled={busy || preview} onClick={() => goWay(way)}>{wayText(way)}</button>)}
              <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => goWay({ kind: 'new', room: 'new', with: [] })}>Plan a new room, not booked yet</button></div></div>}
        </section>}
      </div>}
      <p className="focus-note">Tick guests, or tap them on the board, then give them a room. With a mouse you can also drag them. To change only some of their nights, pick a day first. Families come from the Household column in the Guest List.</p>
    </>}
    {dragging && <div className={'room-new-drop' + (over === 'new' ? ' is-drop' : '')} {...dropZone('new')}>Drop here for a new room</div>}
  </section>
}

// Adds a hotel, or edits one: its name, dates, and rooms.
function HotelForm({ hotel, rooms, weddingDate, places, groups, labels, busy, onSave, onCancel }: {
  hotel?: Hotel; rooms: Room[]; weddingDate: string; places: { id: string; name: string }[]; groups: string[]; labels: string[]; busy: boolean
  onSave: (body: object) => void; onCancel: () => void
}) {
  const [place, setPlace] = useState(hotel?.placeId ?? '')
  const [dates, setDates] = useState(hotel ? { checkIn: hotel.checkIn, checkOut: hotel.checkOut } : { checkIn: shiftDay(weddingDate, -1), checkOut: shiftDay(weddingDate, 1) })
  const { lines, setLines, total, sets } = useRoomLines(rooms)
  function save(form: HTMLFormElement) {
    const data = new FormData(form), fewer = rooms.length - total
    if (hotel && fewer > 0 && !window.confirm('Take ' + fewer + (fewer === 1 ? ' room' : ' rooms') + ' away from ' + hotel.name + '? Only empty rooms can go.')) return
    onSave({ id: hotel?.id ?? '', placeId: place, name: places.find(item => item.id === place)?.name ?? String(data.get('name') ?? '').trim(), ...dates,
      sets: sets(), showGuests: data.has('showGuests') })
  }
  return <form className="room-hotel-form" onSubmit={event => { event.preventDefault(); save(event.currentTarget) }}>
    <h4>{hotel ? hotel.name : 'Add a hotel'}</h4>
    <div className="focus-form-grid">
      {places.length > 0 && <label className="focus-field">Saved place<select value={place} onChange={event => setPlace(event.target.value)}>
        <option value="">Type a name instead</option>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
      </select></label>}
      {!place && <label className="focus-field">Hotel name<input name="name" required maxLength={120} defaultValue={hotel?.name ?? ''} /></label>}
      <label className="focus-field">Check-in<input name="checkIn" type="date" value={dates.checkIn} onChange={event => setDates({ ...dates, checkIn: event.target.value })} /></label>
      <label className="focus-field">Check-out<input name="checkOut" type="date" value={dates.checkOut} onChange={event => setDates({ ...dates, checkOut: event.target.value })} /></label>
    </div>
    <label className="focus-field focus-check"><span><input type="checkbox" name="showGuests" defaultChecked={hotel?.showGuests ?? false} />
      Show confirmed rooms here to guests on their RSVP links</span></label>
    <RoomLines lines={lines} setLines={setLines} groups={groups} labels={labels} hotelNights={dates} />
    <p className="focus-note">{total} {total === 1 ? 'room' : 'rooms'} in all.{hotel && ' Rooms you change keep their guests and numbers.'}</p>
    <div className="focus-actions">
      <button disabled={busy}><Icon name="check" />{hotel ? 'Save hotel' : 'Add hotel'}</button>
      <button type="button" className="focus-secondary" onClick={onCancel}>Cancel</button>
      {hotel && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
        if (window.confirm('Remove ' + hotel.name + '? Its empty rooms go; rooms with guests stay as not booked yet.')) onSave({ id: hotel.id, remove: true })
      }}>Remove hotel</button>}
    </div>
  </form>
}
