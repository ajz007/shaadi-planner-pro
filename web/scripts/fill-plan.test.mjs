import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fillRooms, remedies } from '../src/fillPlan.ts'
import { allStays, crowding, familyOf, guestStay, holdEarly, meet, nightsWithin, usualNights } from '../src/roomPlan.ts'

const day = number => '2027-02-' + String(number).padStart(2, '0')
const stay = (from, to) => ({ from: day(from), to: day(to) })
const rules = { keepSides: true, borrow: false, reuse: true, extra: 0 }
const guest = (id, more) => ({ id, name: id, household: '', side: 'Bride', rsvp: '', stayRequired: 'Yes', gender: 'male', child: false, ...more })
const room = (id, beds, from, to, more) => ({ id, hotel: 'h', beds, for: '', nights: stay(from, to), keep: [], ...more })
// People written as [id, from, to, more].
function wedding(...people) {
  return [people.map(([id, , , more]) => guest(id, more)), new Map(people.map(([id, from, to]) => [id, stay(from, to)]))]
}
const where = (fill, id) => [...fill.rooms].find(([, guests]) => guests.includes(id))?.[0]

test('a room is used again on the nights after its first guests leave', () => {
  const people = wedding(['a', 12, 14, { gender: 'female' }], ['b', 14, 16])
  const fill = fillRooms(...people, [room('one', 2, 12, 16)], rules)
  assert.deepEqual([where(fill, 'a'), where(fill, 'b')], ['one', 'one'])
  const kept = fillRooms(...people, [room('one', 2, 12, 16)], { ...rules, reuse: false })
  assert.equal(kept.missed.length, 1)
  assert.deepEqual(remedies(...people, [room('one', 2, 12, 16)], { ...rules, reuse: false }, kept).map(found => found.kind), ['reuse', 'book'])
})
test('a room is never used on nights it is not booked', () => {
  const fill = fillRooms(...wedding(['a', 12, 15]), [room('late', 2, 13, 15), room('early', 2, 12, 14)], rules)
  assert.deepEqual(fill.missed, [{ guests: ['a'], from: day(12), to: day(15), for: 'bride' }])
})
test('each group has its own rooms first, and borrowing is only suggested', () => {
  const people = wedding(['bride', 12, 14], ['band', 12, 14, { side: 'Groom', labels: ['band'] }], ['wife', 12, 14, { gender: 'female' }])
  const rooms = [room('g', 1, 12, 14, { for: 'groom' }), room('b', 1, 12, 14, { for: 'bride' }), room('c', 1, 12, 14, { for: 'Band' })]
  const fill = fillRooms(...people, rooms, rules)
  assert.equal(where(fill, 'band'), 'c')
  assert.equal(fill.missed.length, 1)
  const [borrow, ...others] = remedies(...people, rooms, rules, fill)
  assert.deepEqual([borrow.kind, borrow.left, borrow.fill.borrowed, borrow.fill.rooms.get('g').length], ['borrow', 0, 1, 1])
  assert.deepEqual(others.map(found => found.kind), ['mattress', 'book'].filter(kind => others.some(found => found.kind === kind)))
})
test('guests kept in a room stay there, and family joins them', () => {
  const people = wedding(['dad', 12, 14, { household: 'Rao' }], ['mum', 12, 14, { household: 'Rao', gender: 'female' }], ['son', 12, 14, { household: 'Rao', child: true }], ['x', 12, 14])
  const fill = fillRooms(...people, [room('one', 2, 12, 14), room('two', 3, 12, 14, { keep: ['dad'] })], rules)
  assert.deepEqual([where(fill, 'dad'), where(fill, 'mum'), where(fill, 'son'), where(fill, 'x')], ['two', 'two', 'two', 'one'])
  // Kept even in the wrong room, and with too many people.
  const wrong = fillRooms(...people, [room('one', 1, 13, 14, { for: 'groom', keep: ['dad', 'x'] })], rules)
  assert.deepEqual(wrong.rooms.get('one'), ['dad', 'x'])
  assert.equal(wrong.mattresses, 0)
})
test('a family is split for the rooms its own side has, with an adult in each', () => {
  const people = wedding(...['a', 'b', 'c', 'd'].map(id => [id, 12, 14, { household: 'Iyer', child: id > 'b', gender: id === 'a' ? 'male' : 'female' }]))
  const fill = fillRooms(...people, [room('big', 4, 12, 14, { for: 'groom' }), room('one', 2, 12, 14, { for: 'bride' }), room('two', 2, 12, 14)], rules)
  assert.equal(fill.missed.length, 0)
  assert.notEqual(where(fill, 'a'), where(fill, 'b'))
})
test('the rooms to book are counted with people sharing', () => {
  const people = wedding(['a', 12, 14], ['b', 12, 14], ['c', 12, 14], ['w', 13, 15, { gender: 'female' }])
  const book = remedies(...people, [], rules, fillRooms(...people, [], rules)).find(found => found.kind === 'book')
  assert.equal(book.left, 0)
  assert.equal(book.book.length, 3)
})
test('missing dates come from the family, then functions, then the booking', () => {
  const booking = { checkIn: day(12), checkOut: day(17) }, functions = ['2026-11-02', day(14), day(15)]
  assert.deepEqual(guestStay(guest('a'), [], booking, functions), { ...stay(14, 16), guess: 'functions' })
  assert.deepEqual(guestStay(guest('a', { departureDate: day(14) }), [], booking, functions), { ...stay(12, 14), guess: 'booking' })
  assert.deepEqual(guestStay(guest('a'), [guest('b', { arrivalDate: day(13) })], booking, functions), { ...stay(13, 16), guess: 'family' })
  assert.deepEqual(guestStay(guest('a'), [], booking, [day(17)]), { ...stay(12, 17), guess: 'booking' })
  assert.deepEqual(guestStay(guest('a', { arrivalDate: day(13), departureDate: day(15) }), [], booking, functions), { ...stay(13, 15), guess: '' })
  const most = usualNights('bride', [{ for: 'bride', nights: booking }, { for: '', nights: { checkIn: day(1), checkOut: day(2) } }])
  assert.deepEqual(most, booking)
  assert.deepEqual(nightsWithin(most, { checkIn: day(14), checkOut: day(20) }), { checkIn: day(14), checkOut: day(17) })
  assert.deepEqual(nightsWithin(most, { checkIn: day(20), checkOut: day(22) }), { checkIn: day(20), checkOut: day(22) })
})
test('a room without dates says nothing about when guests come', () => {
  const none = { checkIn: '', checkOut: '' }, dated = { checkIn: day(18), checkOut: day(21) }
  assert.deepEqual(usualNights('', [{ for: '', nights: none }, { for: '', nights: none }, { for: '', nights: dated }]), dated)
  assert.deepEqual(usualNights('bride', [{ for: 'bride', nights: none }, { for: '', nights: dated }]), dated)
  assert.deepEqual(usualNights('', [{ for: '', nights: none }]), none)
})
// Guests who gave no dates, in rooms written as [how many, check-in, check-out, who for].
function undated(count, ...kinds) {
  const guests = Array.from({ length: count }, (_, index) => guest('g' + String(index).padStart(2, '0')))
  const booked = kinds.flatMap(([rooms, from, to, who = '']) => Array.from({ length: rooms }, () => ({ for: who, booked: true, guests: [], nights: { checkIn: from ? day(from) : '', checkOut: to ? day(to) : '' } })))
  const { free, refit } = allStays(guests, booked, {})
  const rooms = booked.map((one, index) => ({ id: 'r' + index, hotel: 'h', beds: 2, for: one.for, keep: [], nights: { from: one.nights.checkIn || '0000-01-01', to: one.nights.checkOut || '9999-12-31' } }))
  return { guests, booked, rooms, refit, fill: fillRooms(guests, free, rooms, rules, refit) }
}
test('guests without dates fit rooms booked on different nights', () => {
  assert.equal(undated(10, [1, 0, 0, 'bride'], [10, 18, 21]).fill.missed.length, 0)
  const { guests, booked, rooms, refit, fill } = undated(20, [5, 18, 21], [6, 17, 21])
  assert.equal(fill.missed.length, 0)
  // Once saved, the page works out the same nights.
  const saved = allStays(guests, booked.map((one, index) => ({ ...one, guests: fill.rooms.get('r' + index) })), {}).now
  assert.deepEqual([...saved].sort(), [...fill.stays].sort())
  for (const one of rooms) for (const id of fill.rooms.get(one.id)) assert.ok(one.nights.from <= fill.stays.get(id).from && fill.stays.get(id).to <= one.nights.to)
  // Dates a guest gave never change.
  guests[0].arrivalDate = day(17); guests[0].departureDate = day(21)
  assert.deepEqual(refit('g00', stay(18, 21)), { ...stay(17, 21), guess: '' })
})

let seed = 7
const random = limit => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 * limit | 0
function made(families, count, nights) {
  const guests = [], stays = new Map(), rooms = []
  for (let family = 0; family < families; family++) {
    const size = 1 + random(4), from = 1 + random(nights - 1), to = Math.min(nights + 1, from + 1 + random(nights - from + 1)), side = ['Bride', 'Groom', ''][random(5) % 3], alike = size < 3 && random(2), man = random(2)
    for (let index = 0; index < size; index++) {
      const id = family + '-' + index
      guests.push(guest(id, { household: 'F' + family, side, gender: (alike ? man : index % 2) ? 'male' : 'female', child: index > 1, labels: random(6) ? [] : ['Band'] }))
      stays.set(id, random(5) ? stay(from, to) : stay(from, from + 1))
    }
  }
  for (let index = 0; index < count; index++) {
    const from = random(3) ? 1 : 1 + random(nights - 1), to = random(3) ? nights + 1 : from + 1 + random(nights - from + 1)
    rooms.push(room('r' + index, 1 + random(4), from, to, { for: ['bride', 'groom', '', '', 'Band'][random(5)], hotel: 'h' + random(2) }))
  }
  const loose = guests.map(person => person.id)
  for (const one of rooms) if (!random(6)) one.keep = loose.splice(random(loose.length), 1 + random(2))
  return [guests, stays, rooms]
}
test('every rule holds in random weddings', () => {
  for (let round = 0; round < 250; round++) {
    const [guests, stays, rooms] = made(2 + random(25), 1 + random(20), 5), set = { keepSides: Boolean(random(2)), borrow: Boolean(random(2)), reuse: Boolean(random(2)), extra: random(2) }
    const fill = fillRooms(guests, stays, rooms, set), byId = new Map(guests.map(person => [person.id, person])), seen = []
    for (const one of rooms) {
      const inside = fill.rooms.get(one.id), placed = inside.filter(id => !one.keep.includes(id))
      seen.push(...inside)
      assert.ok(one.keep.every(id => inside.includes(id)))
      for (const id of placed) {
        const mine = stays.get(id), me = byId.get(id)
        assert.ok(one.nights.from <= mine.from && mine.to <= one.nights.to, 'a night that is not booked')
        const there = inside.filter(other => meet(stays.get(other), mine)).map(other => stays.get(other)).map(other => ({ from: other.from > mine.from ? other.from : mine.from, to: other.to < mine.to ? other.to : mine.to }))
        assert.ok(crowding(there, 0).most <= one.beds + set.extra, 'more people than beds')
        if (!set.borrow && ['bride', 'groom'].includes(one.for)) {
          const family = guests.filter(other => placed.includes(other.id) && familyOf(other) === familyOf(me))
          assert.ok(!family.some(other => other.side && other.side.toLowerCase() !== one.for), 'the other side’s room')
        }
        for (const other of placed.map(other => byId.get(other))) if (familyOf(other) !== familyOf(me) && meet(stays.get(other.id), mine)) {
          assert.equal(other.gender, me.gender)
          assert.ok(!set.keepSides || !me.side || !other.side || me.side === other.side)
          assert.ok(me.gender === 'female' || (!me.child && !other.child))
        }
      }
    }
    seen.push(...fill.missed.flatMap(party => party.guests))
    assert.deepEqual(seen.sort(), guests.map(person => person.id).sort(), 'everyone is counted once')
    assert.deepEqual(fillRooms(guests, stays, rooms, set), fill)
  }
})
test('a very large wedding is quick', () => {
  const [guests, stays, rooms] = made(330, 150, 6), start = performance.now()
  const fill = fillRooms(guests, stays, rooms, rules)
  const found = remedies(guests, stays, rooms, rules, fill), took = performance.now() - start
  console.log(guests.length + ' guests, ' + rooms.length + ' rooms, ' + fill.missed.length + ' parties without one, ' + found.map(one => one.kind + ' ' + one.left) + ': ' + Math.round(took) + ' ms')
  assert.ok(took < 15_000)
})
test('rooms kept empty are left for each group, and using them is suggested first', () => {
  const people = wedding(['a', 12, 14], ['b', 12, 14, { gender: 'female' }], ['g', 12, 14, { side: 'Groom' }])
  const rooms = [room('1', 2, 12, 14, { for: 'bride' }), room('2', 2, 12, 14, { for: 'bride' }), room('3', 2, 12, 14, { for: 'groom' }), room('4', 2, 12, 14, { for: 'groom' })]
  const spare = { ...rules, spare: 1 }, fill = fillRooms(...people, rooms, spare)
  const empty = group => rooms.filter(room => room.for === group && !fill.rooms.get(room.id).length).length
  assert.deepEqual([empty('bride'), empty('groom'), fill.missed.length, fill.rooms.size], [1, 1, 1, 4])
  const found = remedies(...people, rooms, spare, fill)
  assert.deepEqual([found[0].kind, found[0].left], ['spare', 0])
  // Booking more doesn't count the rooms held back.
  assert.equal(found.find(({ kind }) => kind === 'book').book.length, 1)
})
test('a room someone is kept in is never held back', () => {
  const people = wedding(['a', 12, 14], ['b', 12, 14, { gender: 'female' }])
  const fill = fillRooms(...people, [room('1', 2, 12, 14, { keep: ['a'] }), room('2', 2, 12, 14)], { ...rules, spare: 2 })
  assert.deepEqual([fill.rooms.get('1'), fill.rooms.get('2'), fill.held], [['a'], [], ['2']])
})
test('holding a room for one group does not use up what another keeps empty', () => {
  const people = wedding(['a', 12, 14], ['b', 12, 14, { gender: 'female' }])
  const rooms = [room('1', 1, 12, 14, { for: 'bride' }), room('2', 1, 12, 14, { for: 'bride' }), room('3', 1, 12, 14)]
  const fill = fillRooms(...people, rooms, { ...rules, spare: 1 })
  assert.deepEqual([fill.rooms.get('3').length, fill.missed.length], [0, 1])
})
test('guests with guessed dates are left out when guessing is off, unless they are kept', () => {
  const [guests, stays] = wedding(['a', 12, 14], ['b', 12, 14], ['c', 12, 14])
  for (const id of ['b', 'c']) stays.set(id, { ...stays.get(id), guess: 'booking' })
  const fill = fillRooms(guests, stays, [room('1', 1, 12, 14), room('2', 1, 12, 14, { keep: ['c'] }), room('3', 1, 12, 14)], { ...rules, guess: false })
  assert.deepEqual([where(fill, 'b'), where(fill, 'c'), fill.missed.length, Boolean(where(fill, 'a'))], [undefined, '2', 0, true])
})
test('an arrival before 6 am can count as the night before', () => {
  const early = more => holdEarly(guest('a', { arrivalDate: '2027-03-01', ...more })).arrivalDate
  assert.deepEqual([early({ arrivalTime: '05:59' }), early({ arrivalTime: '00:00' }), early({ arrivalTime: '06:00' }), early({ arrivalTime: '' }), early({})],
    ['2027-02-28', '2027-02-28', '2027-03-01', '2027-03-01', '2027-03-01'])
  assert.equal(holdEarly(guest('a', { arrivalTime: '03:00' })).arrivalDate, undefined)
})
