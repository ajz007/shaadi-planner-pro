import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byFamily, columns, isOff, partiesOf, roomWith, unbookedDays } from '../src/boardRows.ts'

const guest = (id, household = '') => ({ id, name: id + ' Rao', household, side: 'Bride', rsvp: '', stayRequired: 'Yes', gender: '', child: false })
const stay = (from, to, guess = '') => ({ from: '2027-02-' + from, to: '2027-02-' + to, guess })
const nights = [12, 13, 14, 15].map(day => '2027-02-' + day)
const board = (people, list) => partiesOf(list, new Map(people.map(person => [person.id, person])), new Map([
  ['a', stay(12, 14)], ['b', stay(13, 16)], ['c', stay(14, 16, 'functions')], ['d', stay(15, 16)], ['e', stay(12, 13)]]))

test('a family is one bar over all its nights, and says when a date is guessed', () => {
  const [one, ...more] = board([guest('a', 'Rao'), guest('b', 'rao '), guest('c', 'Rao')], ['c', 'b', 'a'])
  assert.equal(more.length, 0)
  assert.deepEqual([one.name, one.guests, one.from, one.to, one.guessed, one.lane], ['Rao family', ['a', 'b', 'c'], '2027-02-12', '2027-02-16', true, 0])
})
test('guests with a gap between their nights are two bars', () => {
  assert.deepEqual(board([guest('e', 'Rao'), guest('d', 'Rao')], ['d', 'e']).map(party => [party.name, party.guests, party.lane]), [['e Rao', ['e'], 0], ['d Rao', ['d'], 0]])
})
test('those there on the same nights have lanes of their own, used again after a checkout', () => {
  assert.deepEqual(board([guest('a'), guest('b'), guest('c')], ['a', 'b', 'c']).map(party => [party.guests[0], party.lane]), [['a', 0], ['b', 1], ['c', 0]])
})
test('guests without a household are not one family, and a removed guest still shows', () => {
  assert.deepEqual(board([guest('a'), guest('b')], ['a', 'b', 'gone']).map(party => party.name).sort(), ['Removed guest', 'a Rao', 'b Rao'])
})
test('a bar covers the nights shown', () => {
  assert.deepEqual(columns(stay(13, 15), nights), [1, 3])
  assert.deepEqual(columns({ from: '0000-01-01', to: '9999-12-31' }, nights), [0, 4])
  assert.equal(columns(stay(18, 20), nights), undefined)
})
test('a room says what it needs for everyone moving in', () => {
  assert.deepEqual(roomWith([], [stay(12, 14), stay(12, 14)], 3), { free: 3, extra: 0 })
  assert.deepEqual(roomWith([stay(12, 16)], [stay(12, 14), stay(12, 14)], 2), { free: 1, extra: 1 })
  // Someone who leaves the day they arrive takes no bed from them.
  assert.deepEqual(roomWith([stay(12, 14)], [stay(14, 16), stay(14, 16)], 2), { free: 2, extra: 0 })
  assert.deepEqual(roomWith([stay(12, 16), stay(12, 16)], [stay(13, 14)], 2), { free: 0, extra: 1 })
})
test('guests are listed by family name, with those without one last', () => {
  const list = [guest('z'), guest('a', 'Verma'), guest('b', 'Gupta family'), guest('c', ' verma'), guest('y')]
  assert.deepEqual(byFamily(list).map(family => [family.name, family.guests.map(person => person.id)]), [['Gupta family', ['b']], ['Verma family', ['a', 'c']], ['No family name', ['y', 'z']]])
})
test('someone here for a part of their stay has a bar for just those nights', () => {
  const people = new Map(['a', 'b', 'a|1', 'a|2', 'c|1'].map(id => [id, guest(id, 'Rao')]))
  const parties = partiesOf(['a|1', 'b', 'c|1', 'a|2'], people, new Map([['a|1', stay(12, 13)], ['c|1', stay(12, 13)], ['b', stay(12, 16)], ['a|2', stay(14, 16)]]))
  assert.deepEqual(parties.map(party => [party.guests, party.from, party.to]), [[['a|1', 'c|1'], '2027-02-12', '2027-02-13'], [['b'], '2027-02-12', '2027-02-16'], [['a|2'], '2027-02-14', '2027-02-16']])
})
test('a day leaves out rooms not booked then, but never one with someone in it', () => {
  const day = '2027-02-13', room = (nights, parties, booked = true) => ({ booked, nights, parties })
  assert.equal(isOff(room(stay(14, 16), [stay(14, 16)]), day), true)
  assert.equal(isOff(room(stay(13, 16), [stay(14, 16)]), day), false)
  assert.equal(isOff(room(stay(14, 16), [stay(13, 16)]), day), false)
  assert.equal(isOff(room(stay(12, 16), [], false), day), false)
  assert.equal(isOff(room(stay(12, 16), [stay(14, 16)], false), day), true)
  assert.deepEqual(unbookedDays(room(stay(14, 16), [stay(13, 16)]), nights), [day])
  assert.deepEqual(unbookedDays(room(stay(14, 16), [stay(13, 16)], false), nights), [])
})
