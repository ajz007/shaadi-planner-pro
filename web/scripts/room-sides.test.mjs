import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crowding, groupOfGuest, inTurn, nightTable, roomWarnings, stayOf } from '../src/roomPlan.ts'

const guest = (id, more) => ({ id, name: id, household: '', side: '', rsvp: '', stayRequired: 'Yes', gender: '', child: false, ...more })
const stay = (from, to) => ({ from: '2027-02-' + from, to: '2027-02-' + to })
const booking = { checkIn: '2027-02-12', checkOut: '2027-02-17' }

test('missing dates come from the family, then the booking', () => {
  const kin = [guest('a', { arrivalDate: '2027-02-13' }), guest('b', { arrivalDate: '2027-02-13', departureDate: '2027-02-16' }), guest('c', { arrivalDate: '2027-02-14' })]
  assert.deepEqual(stayOf(guest('d'), kin, booking), stay(13, 16))
  assert.deepEqual(stayOf(guest('d', { departureDate: '2027-02-13' }), kin, booking), stay(12, 13))
  assert.deepEqual(stayOf(guest('d'), [], booking), stay(12, 17))
  assert.deepEqual(stayOf(guest('d'), [], { checkIn: '', checkOut: '' }), { from: '0000-01-01', to: '9999-12-31' })
})
test('a stay always has a night', () => {
  assert.deepEqual(stayOf(guest('a', { arrivalDate: '2027-02-14', departureDate: '2027-02-14' }), [], booking), stay(14, 15))
  assert.deepEqual(stayOf(guest('a', { arrivalDate: '2027-02-18' }), [], booking), stay(18, 19))
  assert.deepEqual(stayOf(guest('a', { departureDate: '2027-02-11' }), [], booking), stay(10, 11))
})
test('extra mattresses are for the nights a room has more people than beds', () => {
  // One leaves the day the next arrives: the bed is free again.
  assert.deepEqual(crowding([stay(12, 14), stay(14, 16), stay(12, 16)], 2), { most: 2, extra: 0, from: '', to: '' })
  assert.deepEqual(crowding([stay(12, 17), stay(13, 16), stay(14, 16)], 2), { most: 3, extra: 1, from: '2027-02-14', to: '2027-02-16' })
  assert.deepEqual(crowding([], 2), { most: 0, extra: 0, from: '', to: '' })
})
test('a room used in turn is listed for each group, with unknown dates left blank', () => {
  const stays = new Map([['comes', stay(19, 21)], ['leaves', { from: '0000-01-01', to: '2027-02-19' }], ['late', { from: '2027-02-20', to: '9999-12-31' }], ['after', stay(21, 22)]])
  assert.deepEqual(inTurn(['comes', 'leaves'], stays), [{ guests: ['leaves'], checkIn: '', checkOut: '2027-02-19' }, { guests: ['comes'], checkIn: '2027-02-19', checkOut: '2027-02-21' }])
  assert.deepEqual(inTurn(['late', 'comes', 'leaves'], stays)[1], { guests: ['late', 'comes'], checkIn: '2027-02-19', checkOut: '' })
  assert.equal(inTurn(['comes', 'after', 'gone'], stays).length, 1)
  assert.deepEqual(inTurn([], stays), [])
})
test('a guest belongs to a named group by label, else to their side', () => {
  assert.equal(groupOfGuest(guest('a', { side: 'Bride', labels: ['band & CREW'] }), ['Band & crew']), 'Band & crew')
  assert.equal(groupOfGuest(guest('a', { side: 'Bride', labels: ['Friends'] }), ['Band & crew']), 'bride')
  assert.equal(groupOfGuest(guest('a', { side: 'Both' }), []), '')
})
test('each night counts its own rooms and people', () => {
  const nights = nightTable([
    { for: '', booked: true, nights: stay(13, 15), beds: 1, stays: [stay(13, 14), stay(13, 15)] },
    { for: '', booked: true, nights: stay(14, 15), beds: 2, stays: [] },
    { for: '', booked: false, nights: stay(13, 15), beds: 2, stays: [stay(14, 15)] },
  ], [{ stay: stay(13, 14), placed: true }, { stay: stay(13, 15), placed: true }, { stay: stay(14, 15), placed: true }, { stay: stay(14, 16), placed: false },
    // A wrong year adds no nights.
    { stay: { from: '2072-02-14', to: '2072-02-16' }, placed: false }])
  assert.deepEqual(nights, [
    { night: '2027-02-13', rooms: 1, used: 1, toBook: 0, people: 2, without: 0, mattresses: 1 },
    { night: '2027-02-14', rooms: 2, used: 1, toBook: 1, people: 3, without: 1, mattresses: 0 },
    { night: '2027-02-15', rooms: 0, used: 0, toBook: 0, people: 1, without: 1, mattresses: 0 },
  ])
  assert.deepEqual(nightTable([], [{ stay: stay(13, 14), placed: false }]), [])
})
test('people warn about each other only when their nights meet, and about nights the room isn’t booked', () => {
  const people = [guest('Asha', { side: 'Bride', gender: 'female' }), guest('Ravi', { side: 'Groom', gender: 'male' })]
  const byId = new Map(people.map(person => [person.id, person]))
  const warnings = (first, second) => roomWarnings({ guests: ['Asha', 'Ravi'] }, byId, { keepSides: true }, new Map([['Asha', first], ['Ravi', second]]))
  assert.deepEqual(warnings(stay(12, 14), stay(14, 16)), [])
  assert.deepEqual(warnings(stay(12, 15), stay(14, 16)), ['Asha shares with men from another family', 'The bride’s and groom’s sides share this room'])
  const early = guest('Mina', { arrivalDate: '2027-02-11', departureDate: '2027-02-18' })
  assert.equal(roomWarnings({ guests: ['Mina'] }, new Map([['Mina', early]]), { keepSides: true }, new Map(), booking).length, 2)
})
