import assert from 'node:assert/strict'
import test from 'node:test'
import { missingArrivals, weddingDays } from '../src/WeddingLogistics.ts'

const day = '2027-02-14'
const leaving = '2027-02-16'
const guest = { id: 'a', arrivalDate: day, departureDate: leaving, transportRequired: 'Yes', rsvp: 'Confirmed' }
const ride = { date: day, status: 'Planned', passengers: [{ id: 'a' }, { id: 'b' }] }

test('a departure, cancelled or undated ride cannot cover a dated arrival', () => {
  for (const change of [{ date: leaving }, { status: 'Cancelled' }, { date: '' }])
    assert.deepEqual(missingArrivals([guest], [{ ...ride, ...change }]), [guest])
  assert.deepEqual(missingArrivals([guest], [ride, { ...ride, date: leaving }]), [])
})

test('shared rides match each passenger and ignore declined guests', () => {
  const other = { ...guest, id: 'b', arrivalDate: '2027-02-13' }
  assert.deepEqual(missingArrivals([guest, other], [ride]), [other])
  assert.deepEqual(missingArrivals([{ ...guest, rsvp: 'Declined' }, { ...other, transportRequired: 'No' }], []), [])
})

test('undated legacy arrivals retain assignments except a known departure', () => {
  const unknown = { ...guest, arrivalDate: '' }
  assert.deepEqual(missingArrivals([unknown], [ride]), [])
  assert.deepEqual(missingArrivals([unknown], [{ ...ride, date: leaving }]), [unknown])
})

test('days include guest stays and deadlines without events, sorted and unique', () => {
  assert.deepEqual(weddingDays('2027-02-10', '2027-02-15', [{ date: '2027-02-15' }], [{ date: '' }],
    [guest], [{ due: null }, { due: '2027-02-17' }]), ['2027-02-10', day, '2027-02-15', leaving, '2027-02-17'])
})
