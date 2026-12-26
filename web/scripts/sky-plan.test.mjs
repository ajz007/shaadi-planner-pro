import assert from 'node:assert/strict'
import test from 'node:test'
import { dayRange, freeTime, minutesIn, overlaps, partOfDay, peopleUnknown, phoneSky, sideBySide, skyColours } from '../src/skyPlan.ts'

const day = '2027-02-14'
const entry = (id, time, duration, people = [], more = {}) =>
  ({ id, name: id, date: day, time, place: '', owner: '', status: '', source: 'Function', duration, required: people, ...more })
const label = id => id

test('a clash names the people both events need, required or looking after it', () => {
  const [pair] = overlaps([entry('sangeet', '19:00', 180, ['aarav', 'meera']), entry('sound', '19:30', 60, [], { owner: 'aarav' })], label)
  assert.deepEqual(pair.shared, ['aarav'])
  assert.deepEqual(overlaps([entry('a', '19:00', 60, ['x']), entry('b', '20:00', 60, ['x'])], label), [])
})

test('an event without a length counts from its start, and a finished one never clashes', () => {
  const sangeet = entry('sangeet', '19:00', 180, ['x'])
  assert.equal(overlaps([sangeet, entry('call', '20:00', null, ['x'])], label).length, 1)
  assert.equal(overlaps([sangeet, entry('call', '22:00', null, ['x'])], label).length, 0)
  assert.equal(overlaps([sangeet, entry('call', '20:00', null, ['x'], { status: 'Done' })], label).length, 0)
})

test('an event past midnight fills the end of one day and the start of the next', () => {
  const late = entry('party', '22:00', 240)
  assert.deepEqual(partOfDay(late, day), { from: 1320, to: 1440 })
  assert.deepEqual(partOfDay(late, '2027-02-15'), { from: 0, to: 120 })
})

test('the sky stays inside the day and never gets too short', () => {
  assert.deepEqual(dayRange([{ from: 0, to: 30 }]), { from: 0, to: 360 })
  assert.deepEqual(dayRange([{ from: 600, to: 1320 }]), { from: 540, to: 1440 })
  assert.equal(dayRange([{ from: 1380, to: 1440 }]).to, 1440)
})

test('cards that would cover each other share the width', () => {
  const columns = (spans, room) => sideBySide(spans, room).map(card => [card.column, card.columns])
  assert.deepEqual(columns([{ from: 0, to: 60 }, { from: 60, to: 120 }], 50), [[0, 1], [0, 1]])
  assert.deepEqual(columns([{ from: 0, to: 60 }, { from: 30, to: 90 }, { from: 200, to: 260 }], 50), [[0, 2], [1, 2], [0, 1]])
  assert.deepEqual(columns([{ from: 0, to: 0 }, { from: 30, to: 30 }], 50), [[0, 2], [1, 2]])
})

test('a short range still has the colours on both sides of it', () => {
  assert.ok(skyColours(600, 660, String).split(', ').length >= 2)
})

test('a clash is moved to the nearest time everyone is free, never into the past', () => {
  const sound = entry('sound', '19:00', 60, ['x'], { place: 'Stage' })
  const day = [sound, entry('sangeet', '19:00', 180, ['x', 'y']), entry('makeup', '16:30', 120, ['y'])]
  assert.equal(freeTime(sound, day, label), '18:00')
  assert.equal(freeTime(sound, [...day, entry('lights', '17:30', 60, [], { place: 'Stage' })], label), '16:30')
  assert.equal(freeTime(sound, day, label, 18 * 60 + 5), '22:00')
  assert.equal(freeTime({ ...sound, duration: null }, day, label), '')
  assert.equal(freeTime(sound, [sound, entry('all day', '06:00', 1080, ['x'])], label), '')
})

test('on a phone, three or more at once are listed one below another and nothing after them is covered', () => {
  const busy = [0, 10, 20, 30, 40].map(from => ({ from, to: from + 60 }))
  const { cards, top } = phoneSky([...busy, { from: 120, to: 180 }], 0, 1.25, 72)
  assert.ok(cards.every(card => card.columns === 1))
  for (const [index, card] of cards.entries()) if (index) assert.ok(card.y >= cards[index - 1].y + 72)
  for (let minute = 1; minute < 200; minute++) assert.ok(top(minute) > top(minute - 1))
  const pair = phoneSky([{ from: 0, to: 60 }, { from: 30, to: 90 }], 0, 1.25, 72)
  assert.deepEqual(pair.cards.map(card => [card.column, card.columns, card.y]), [[0, 2, 0], [1, 2, 37.5]])
})

test('who is needed is open until a function is reviewed, or an activity has someone looking after it', () => {
  assert.ok(peopleUnknown({ ...entry('a', '10:00', 60), required: null }))
  assert.ok(!peopleUnknown(entry('a', '10:00', 60)))
  assert.ok(!peopleUnknown({ ...entry('a', '10:00', 60), source: 'Run sheet', required: null, owner: 'x' }))
})

test('a length is read as people write it, and one that is not exact is left open', () => {
  for (const [text, minutes] of [['90', 90], ['90 min', 90], ['1 hour', 60], ['2 hrs', 120], ['1.5 hours', 90], ['1h 30m', 90], ['1 hr 15 minutes', 75]])
    assert.equal(minutesIn(text), minutes, text)
  for (const text of ['', undefined, '0', 'about an hour', '2-3 hours', '1 day']) assert.equal(minutesIn(text), null, String(text))
})
