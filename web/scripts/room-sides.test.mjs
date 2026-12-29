import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sideOf, splitRooms } from '../src/roomPlan.ts'

const byId = new Map([['b', 'Bride'], ['b2', 'bride'], ['g', 'Groom'], ['both', 'Both'], ['none', '']]
  .map(([id, side]) => [id, { id, side }]))
const room = (...guests) => ({ guests })

test('a room is used by a side only when the other side is not in it', () => {
  assert.equal(sideOf(room('b', 'b2'), byId), 'bride')
  assert.equal(sideOf(room('g', 'both'), byId), 'groom')
  for (const shared of [room(), room('b', 'g'), room('both'), room('none'), room('removed')]) assert.equal(sideOf(shared, byId), '')
})
test('the rooms not given to the bride’s side are the groom’s', () => {
  assert.deepEqual(splitRooms([room('b'), room('b2'), room('g'), room(), room('b', 'g')], 1, byId),
    { bride: { rooms: 1, used: 2 }, groom: { rooms: 4, used: 1 }, unclear: 1 })
  // Rooms taken out of the hotel later never leave a side with more than there are.
  assert.deepEqual(splitRooms([room()], 3, byId), { bride: { rooms: 1, used: 0 }, groom: { rooms: 0, used: 0 }, unclear: 0 })
})
