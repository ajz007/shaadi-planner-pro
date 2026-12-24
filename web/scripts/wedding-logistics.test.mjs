import assert from 'node:assert/strict'
import test from 'node:test'
import { arrivalCoverage, weddingDays } from '../src/WeddingLogistics.ts'

const missingArrivals = (guests, rides) => arrivalCoverage(guests, rides).missing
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

test('overnight rides cover a late arrival up to six hours later, even after completion', () => {
  const late = { ...guest, arrivalTime: '23:55' }
  const next = { ...ride, date: '2027-02-15', time: '00:15' }
  for (const change of [{}, { status: 'Completed' }, { time: '05:55' }])
    assert.deepEqual(arrivalCoverage([late], [{ ...next, ...change }]), { missing: [], review: [] })
  for (const change of [{ time: '05:56' }, { time: '' }, { status: 'Cancelled' }, { date: leaving }])
    assert.deepEqual(missingArrivals([late], [{ ...next, ...change }]), [late])
})

test('same-day arrival and departure need review, not another automatic assignment', () => {
  const shortStay = { ...guest, departureDate: day }
  assert.deepEqual(arrivalCoverage([shortStay], [ride]), { missing: [], review: [shortStay] })
  assert.deepEqual(missingArrivals([shortStay], []), [shortStay])
  const late = { ...guest, arrivalTime: '23:55', departureDate: '2027-02-15' }
  const early = { ...ride, date: late.departureDate, time: '00:15' }
  assert.deepEqual(arrivalCoverage([late], [early]).review, [late])
  assert.deepEqual(arrivalCoverage([late], [early, ride]).review, [])
})
