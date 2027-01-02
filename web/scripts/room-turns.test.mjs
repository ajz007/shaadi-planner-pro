import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeTurns, partsOf, roomParts, spanOf } from '../src/roomTurns.ts'

const day = number => '2027-02-' + number
const stay = (from, to, guess = '') => ({ from: day(from), to: day(to), guess })
const turns = (...list) => list.map(([from, room]) => ({ from: from && day(from), room }))

test('a stay is cut where the room changes, and only within the stay', () => {
  assert.deepEqual(partsOf(stay(12, 16), turns(['', 'a'], [13, 'b'], [14, 'a'])), [{ from: day(12), to: day(13), room: 'a' }, { from: day(13), to: day(14), room: 'b' }, { from: day(14), to: day(16), room: 'a' }])
  assert.deepEqual(partsOf(stay(14, 16), turns(['', 'a'], [13, 'b'], [17, 'c'])), [{ from: day(14), to: day(16), room: 'b' }])
  assert.deepEqual(partsOf(stay(12, 16), turns(['', 'a'])), [{ from: day(12), to: day(16), room: 'a' }])
})
test('a move for one night leaves the nights before and after it', () => {
  assert.deepEqual(changeTurns(stay(12, 16), turns(['', 'a']), stay(13, 14), 'b'), turns(['', 'a'], [13, 'b'], [14, 'a']))
  assert.deepEqual(changeTurns(stay(12, 16), turns(['', 'a'], [13, 'b'], [14, 'a']), stay(13, 14), 'a'), turns(['', 'a']))
  assert.deepEqual(changeTurns(stay(12, 16), turns(['', 'a']), stay(12, 13), 'b'), turns(['', 'b'], [13, 'a']))
  assert.deepEqual(changeTurns(stay(12, 16), turns(['', 'a']), stay(15, 16), ''), turns(['', 'a'], [15, '']))
})
test('a move from a night on, or for every night, ends what was planned after it', () => {
  const before = turns(['', 'a'], [13, 'b'], [15, 'c'])
  assert.deepEqual(changeTurns(stay(12, 16), before, stay(14, 16), 'd'), turns(['', 'a'], [13, 'b'], [14, 'd']))
  assert.deepEqual(changeTurns(stay(12, 16), before, stay(12, 16), 'd'), turns(['', 'd']))
  // A guest with no room yet gets one for a night.
  assert.deepEqual(changeTurns(stay(12, 14), turns(['', '']), stay(13, 14), 'a'), turns(['', ''], [13, 'a']))
})
test('the nights of a move stay within the guest’s own', () => {
  assert.deepEqual(spanOf(stay(12, 16), 'only', day(15)), { from: day(15), to: day(16) })
  assert.equal(spanOf(stay(12, 16), 'only', day(16)), undefined)
  assert.deepEqual(spanOf(stay(14, 16), 'on', day(13)), { from: day(14), to: day(16) })
  assert.equal(spanOf(stay(12, 13), 'on', day(14)), undefined)
  assert.equal(spanOf(stay(12, 13), 'all', day(14)).from, day(12))
})
test('each part of a stay is in its own room, and everyone else is as saved', () => {
  const guest = (id, more) => ({ id, name: id, household: '', side: 'Bride', rsvp: '', stayRequired: 'Yes', gender: '', child: false, ...more })
  const shown = roomParts([{ id: 'a', guests: ['x', 'y', 'z'] }, { id: 'b', guests: [] }], { y: turns([14, 'b']), z: turns([11, 'b']) },
    [guest('x'), guest('y', { departureDate: day(16) }), guest('z')], new Map([['x', stay(12, 16)], ['y', stay(12, 16, 'booking')], ['z', stay(12, 16)]]))
  assert.deepEqual(shown.rooms.map(room => room.guests), [['x', 'y|2027-02-12'], ['y|2027-02-14', 'z']])
  assert.deepEqual(shown.stays.get('y|2027-02-14'), stay(14, 16, 'booking'))
  const [one, two] = shown.idsOf('y').map(id => shown.byId.get(id))
  assert.deepEqual([one.arrivalDate, one.departureDate, two.arrivalDate, two.departureDate], [undefined, day(14), day(14), day(16)])
  assert.deepEqual(shown.turnsOf('x'), turns(['', 'a']))
})
