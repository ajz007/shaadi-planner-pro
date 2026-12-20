import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterWeddingList } from '../src/WeddingListFilters.ts'

const weddings = [
  { id: 'a', name: 'Sharma wedding', date: '2027-02-14', plan: 'family', exportOnly: true },
  { id: 'b', name: 'Patel wedding', date: '2027-01-20', plan: 'invitation' },
  { id: 'c', name: 'Sharma & Patel', date: '2027-04-01' },
  { id: 'd', name: 'Date absent', date: '', plan: 'family' },
]
const filter = filters => filterWeddingList(weddings, { search: '', type: 'all', sort: 'default', ...filters })
const ids = list => list.map(wedding => wedding.id)

test('default preserves the whole server-authorized list and record fields', () => {
  assert.deepEqual(filter({}), weddings)
  assert.equal(filter({})[0].exportOnly, true)
})
test('name search is trimmed, case-insensitive and combines with type', () => {
  assert.deepEqual(ids(filter({ search: '  SHARMA ' })), ['a', 'c'])
  assert.deepEqual(ids(filter({ search: 'patel', type: 'invitation' })), ['b'])
  assert.deepEqual(filter({ search: 'not present' }), [])
})
test('full planner includes legacy rows without a plan field', () => {
  assert.deepEqual(ids(filter({ type: 'family' })), ['a', 'c', 'd'])
})
test('date sort keeps missing dates last and never mutates original', () => {
  assert.deepEqual(ids(filter({ sort: 'earliest' })), ['b', 'a', 'c', 'd'])
  assert.deepEqual(ids(filter({ sort: 'latest' })), ['c', 'a', 'b', 'd'])
  assert.deepEqual(ids(weddings), ['a', 'b', 'c', 'd'])
})
