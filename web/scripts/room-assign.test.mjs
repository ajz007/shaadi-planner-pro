import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignByRules, assignEmpty, groupSeats, openRooms, savedMoves, waysOn } from '../src/roomAssign.ts'

const person = (id, household, side = 'Bride', gender = 'female') => ({ id, name: id, household, side, rsvp: '', stayRequired: 'Yes', gender, child: false, labels: [] })
const guests = new Map([person('a1', 'A'), person('a2', 'A', 'Bride', 'male'), person('a3', 'A'), person('b1', 'B'), person('b2', 'B', 'Bride', 'male'), person('c1', ''), person('g1', 'G', 'Groom'), person('g2', 'G', 'Groom', 'male')].map(guest => [guest.id, guest]))
const nights = (from, to) => ({ from: '2027-02-' + from, to: '2027-02-' + to })
const sideOf = id => guests.get(id).side.toLowerCase()
const family = id => guests.get(id).household || id
const stays = new Map([...guests.keys()].map(id => [id, nights(13, 16)]))
const room = (id, beds, side, people = [], more = {}) => ({ id, beds, for: side, booked: true, nights: nights(12, 17), guests: people, ...more })
const seats = ids => ids.map(id => ({ id, nights: stays.get(id) }))
const where = result => Object.fromEntries(result.moves.map(move => [move.id, move.room]))

test('each family gets the smallest empty room that fits, kept for its side', () => {
  const rooms = openRooms([room('big', 4, 'bride'), room('two', 2, 'bride'), room('three', 3, 'bride'), room('his', 2, 'groom'), room('any', 2, '')], [], stays)
  const result = assignEmpty(groupSeats(seats(['b1', 'a1', 'a2', 'a3', 'b2', 'g1', 'c1']), guests, sideOf), rooms)
  assert.deepEqual(where(result), { a1: 'three', a2: 'three', a3: 'three', b1: 'two', b2: 'two', g1: 'his', c1: 'big' })
  assert.deepEqual(result.left, [])
})

test('a room is empty when it is free on their nights, and only if booked on all of them', () => {
  const early = new Map([...stays, ['b1', nights(12, 13)]])
  const group = groupSeats(seats(['a1']), guests, sideOf)
  assert.deepEqual(where(assignEmpty(group, openRooms([room('used', 2, 'bride', ['b1'])], [], early))), { a1: 'used' })
  assert.equal(assignEmpty(group, openRooms([room('late', 2, 'bride', [], { nights: nights(14, 17) })], [], early)).left.length, 1)
  // Guessed dates follow the room's.
  assert.deepEqual(where(assignEmpty(group, openRooms([room('late', 2, 'bride', [], { nights: nights(14, 17) })], [], early), (_, nights) => nights)), { a1: 'late' })
})

test('one too many needs a mattress, and a large family takes more rooms', () => {
  const group = groupSeats(seats(['a1', 'a2', 'a3']), guests, sideOf)
  assert.deepEqual(where(assignEmpty(group, openRooms([room('x', 2, 'bride')], [], stays))), { a1: 'x', a2: 'x', a3: 'x' })
  assert.deepEqual(where(assignEmpty(group, openRooms([room('x', 1, 'bride'), room('y', 1, 'bride')], [], stays))), { a1: 'x', a2: 'y', a3: 'y' })
  assert.equal(assignEmpty(group, openRooms([room('x', 1, 'bride')], [], stays)).left.length, 1)
})

test('with no empty room the ways on are shown', () => {
  const rooms = openRooms([room('full', 2, 'bride', ['b1', 'b2']), room('half', 2, 'bride', ['c1']), room('his', 2, 'groom')], [], stays)
  const [group] = groupSeats(seats(['a1']), guests, sideOf)
  assert.equal(assignEmpty([group], rooms).left.length, 1)
  assert.deepEqual(waysOn(group, rooms, family), [{ kind: 'share', room: 'half', with: ['c1'], extra: 0 }, { kind: 'mattress', room: 'full', with: ['b1', 'b2'], extra: 1 },
    { kind: 'swap', room: 'half', with: ['c1'], extra: 0 }, { kind: 'other', room: 'his', with: [], extra: 0 }])
})

test('someone ticked for one night stays where they are on the others', () => {
  const seat = { id: 'a1', nights: nights(14, 15) }
  const [open] = openRooms([room('x', 2, 'bride', ['a1'])], [seat], stays)
  assert.deepEqual(open.there.map(seat => seat.nights), [nights(13, 14), nights(15, 16)])
})

test('by the rules, only those ticked move, and no one loses a room', () => {
  const list = [room('x', 2, 'bride', ['b1']), room('y', 2, 'bride')], rules = { keepSides: true, borrow: false, reuse: true, extra: 0 }
  const roomOf = id => list.find(room => room.guests.includes(id))?.id ?? ''
  const result = assignByRules(seats(['a1', 'a2']), moving => openRooms(list, moving, stays), roomOf, guests, rules)
  assert.deepEqual(where(result), { a1: 'y', a2: 'y' })
  const one = [room('x', 1, 'bride', ['b1'])]
  assert.deepEqual(assignByRules(seats(['b1', 'a1']), moving => openRooms(one, moving, stays), id => id === 'b1' ? 'x' : '', guests, rules), { moves: [], left: ['a1'] })
})

test('whole stays are saved by room, the others by night', () => {
  const list = [{ id: 'x', guests: ['a1', 'b1'] }, { id: 'y', guests: [] }]
  const turnsOf = id => [{ from: '', room: list.find(room => room.guests.includes(id))?.id ?? '' }]
  assert.deepEqual(savedMoves([{ guest: 'a1', nights: nights(13, 16), room: 'y' }, { guest: 'b1', nights: nights(14, 15), room: '' }], list, () => false, turnsOf, id => stays.get(id)), {
    rooms: [{ id: 'x', was: ['a1', 'b1'], guests: ['b1'] }, { id: 'y', was: [], guests: ['a1'] }],
    turns: [{ guest: 'b1', was: [{ from: '', room: 'x' }], now: [{ from: '', room: 'x' }, { from: '2027-02-14', room: '' }, { from: '2027-02-15', room: 'x' }] }],
  })
})
