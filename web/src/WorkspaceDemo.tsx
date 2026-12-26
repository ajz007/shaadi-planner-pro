import { WeddingWorkspace } from './Workspace'
import type { Plan, WeddingLayout } from './Workspace'
import { WorkspacePreview } from './WorkspaceData'
import { needsReply } from './WorkspaceGuests'
import type { Guest } from './WorkspaceGuests'
import { detailPages } from './WorkspaceDetails'
import type { ImportTotals } from './WorkspaceImport'
import type { Planning } from './WorkspacePlanning'
import workbook from './workbook-demo.json'

const weddingId = 'sample-wedding'
const prefix = '/api/workspace/weddings/' + weddingId + '/'
const sections = workbook.tables.map(table => ({
  name: table.name,
  columns: table.columns,
  rows: table.rows.map((row, index) => ({
    number: index + 2,
    values: row.map((value, column) => /phone|mobile number|vehicle no\./i.test(table.columns[column] ?? '') ? '' : value),
  })),
}))
const rows = (name: string) => sections.find(section => section.name === name)!.rows.map(row => row.values)
const settings = Object.fromEntries(rows('Settings'))
const taskRows = rows('Family Responsibilities')
const functionRows = rows('Functions & Events')
const people = [...new Set(['Sample organizer', ...taskRows.map(row => row[2]), ...functionRows.map(row => row[7])].filter(Boolean))]
  .map((name, index) => ({ name, id: 'person-' + index }))
const personId = (name: string) => people.find(person => person.name === name)?.id ?? ''
const paise = (value: string) => Math.round(Number(value || 0) * 100)

const places = [...new Set(functionRows.map(row => row[4]).filter(Boolean))].map((name, index) =>
  ({ id: 'place-' + index, name, address: '', mapUrl: '', instructions: 'Sample venue in Varanasi', revision: 1 }))
const planning: Planning = {
  places,
  functions: functionRows.map(([id, name, date, time, venue]) => ({
    id, name, startsAt: date + 'T' + time + ':00+05:30', venue: '',
    placeId: places.find(place => place.name === venue)?.id ?? '',
    duration: null, people: null, items: [], revision: 1,
  })),
}

const plan: Plan = {
  wedding: { id: weddingId, name: settings['Wedding Name'], date: settings['Wedding Date'],
    timeZone: 'Asia/Kolkata', role: 'owner', personId: people[0].id },
  people,
  functions: planning.functions.map(event => ({ ...event, venue: places.find(place => place.id === event.placeId)?.name ?? '' })),
  tasks: taskRows.map(([title, , owner, , due, status], index) => ({
    id: 'task-' + index, title, assignee: personId(owner) || null, due: due || null,
    function: null, claimable: false, done: status === 'Done', revision: 1,
  })),
}

const guests: Guest[] = rows('Guest List').map(row => ({
  id: row[0], workbookId: row[0], name: row[1], household: row[2], side: row[3], rsvp: row[7],
  stayRequired: row[9], transportRequired: row[10], arrivalDate: row[11], arrivalTime: row[12], arrivalMode: row[13], phone: row[6],
  revision: 1, links: [],
}))

const guestFor = (selector = '') => guests.find(guest => selector.startsWith(guest.workbookId + ' | '))
const roomRows = rows('Accommodation')
const followUpRows = rows('RSVP Follow-up')
const logisticsRows = (values: string[][], guestColumns: number[]) => values.map((row, index) => ({
  id: 'logistics-' + index, revision: 1, values: row, placeId: '',
  guestLinks: Object.fromEntries(guestColumns.flatMap(column => {
    const guest = guestFor(row[column])
    return guest ? [[column, guest.workbookId]] : []
  })),
}))
const pickups = rows('Transportation').map((row, index) => ({
  id: 'pickup-' + index, revision: 1, date: row[0], time: row[1], pickupPoint: row[2], dropPoint: row[3],
  vehicle: row[11], vehicleNumber: '', driver: row[13], ownerId: personId(row[14]), owner: row[14],
  status: row[15], driverConfirmed: row[16], notes: row[17], needsReview: false,
  pickupPlaceId: '', dropPlaceId: '', pickupDetail: '', dropDetail: '',
  passengers: row.slice(4, 8).flatMap(selector => {
    const guest = guestFor(selector)
    if (!guest) return []
    const arrival = { date: guest.arrivalDate, time: guest.arrivalTime, mode: guest.arrivalMode, transport: guest.transportRequired }
    return [{ id: guest.id, name: guest.name, arrival, reviewed: arrival }]
  }),
}))

export const sampleOverview = {
  name: plan.wedding.name,
  date: plan.wedding.date,
  awaitingReplies: guests.filter(needsReply).length,
  pickupsToConfirm: pickups.filter(pickup => pickup.driverConfirmed === 'No').length,
  sangeet: plan.functions.find(event => event.name === 'Sangeet')!,
  timeZone: plan.wedding.timeZone,
}
for (const guest of guests) {
  guest.labels = [...new Set([
    ...roomRows.filter(row => row.slice(3, 7).some(value => guestFor(value) === guest)).map(row => row[0]),
    ...pickups.filter(pickup => pickup.passengers.some(passenger => passenger.id === guest.id)).map(pickup => pickup.pickupPoint),
  ].filter(Boolean))]
  guest.links = [
    ...roomRows.filter(row => row.slice(3, 7).some(value => guestFor(value) === guest))
      .map(row => ({ section: 'Accommodation', label: row[0] + ' · Room ' + row[1], detail: row[10] + ' – ' + row[11] })),
    ...followUpRows.filter(row => guestFor(row[0]) === guest)
      .map(row => ({ section: 'RSVP Follow-up', label: row[7], detail: row[4] })),
    ...pickups.filter(pickup => pickup.passengers.some(passenger => passenger.id === guest.id))
      .map(pickup => ({ section: 'Transportation', label: pickup.pickupPoint + ' → ' + pickup.dropPoint, detail: pickup.date + ' · ' + pickup.time })),
  ]
}

const vendors = rows('Vendor Comparison').map((values, index) => ({ id: 'vendor-' + index, revision: 1, phone: '', values }))
const contracts = rows('Vendor Payments').map((values, index) => ({
  id: 'contract-' + index, revision: 1, values,
  vendorId: vendors.find(vendor => vendor.values[0] === values[0] && vendor.values[1] === values[1])?.id ?? '',
  value: paise(values[3]), openingPaid: paise(values[4]), openingPaidBy: people[0].id, paid: paise(values[4]), payments: [], stages: [],
  schedule: [{ label: '', amount: paise(values[3]), left: Math.max(0, paise(values[3]) - paise(values[4])), due: values[6] || null }],
}))
// The sample organizer paid every vendor so far, and three people share the costs equally.
const sharing = people.slice(0, 3)
const samplePaid = contracts.reduce((sum, contract) => sum + contract.paid, 0)
const sampleShare = (index: number) => Math.floor(samplePaid / sharing.length) + (index < samplePaid % sharing.length ? 1 : 0)
const settleUp = {
  people: people.map(({ id, name }) => ({ id, name })), shares: sharing.map(person => ({ personId: person.id, weight: 1 })), overrides: {},
  contracts: contracts.map(contract => ({ id: contract.id, category: contract.values[0], vendor: contract.values[1] })), settlements: [],
  result: {
    unattributed: 0, unshared: 0,
    balances: sharing.map((person, index) => {
      const paid = index === 0 ? samplePaid : 0
      return { personId: person.id, paid, share: sampleShare(index), sent: 0, received: 0, net: paid - sampleShare(index) }
    }),
    transfers: sharing.slice(1).map((person, index) => ({ from: person.id, to: sharing[0].id, amount: sampleShare(index + 1) })),
  },
}
const categoryKey = (value: string) => value.trim().toLowerCase()
const budgets = new Map(rows('Budget vs Actual').map(row => [categoryKey(row[0]), {
  id: '', category: row[0], budget: paise(row[1]), committed: 0, paid: paise(row[2]), revision: 0,
}]))
const contractCategories = new Set<string>()
for (const contract of contracts) {
  const key = categoryKey(contract.values[0])
  const budget = budgets.get(key) ?? { id: '', category: contract.values[0], budget: 0, committed: 0, paid: 0, revision: 0 }
  if (!contractCategories.has(key)) { budget.paid = 0; contractCategories.add(key) }
  budget.committed += contract.value
  budget.paid += contract.paid
  budgets.set(key, budget)
}
const totals: ImportTotals = {
  guests: guests.length, confirmed: guests.filter(guest => guest.rsvp === 'Confirmed').length, rooms: roomRows.length,
  plannedPaise: rows('Budget vs Actual').reduce((sum, row) => sum + paise(row[1]), 0),
  paidPaise: rows('Budget vs Actual').reduce((sum, row) => sum + paise(row[2]), 0),
  vendorDuePaise: contracts.reduce((sum, contract) => sum + contract.value - contract.paid, 0),
}
// The sample's rooms for the room planner, from its Accommodation rows.
const roomBeds: Record<string, number> = { single: 1, double: 2, twin: 2, triple: 3, quad: 4 }
const sampleHotels = [...new Set(roomRows.map(row => row[0]))].map((name, index) => {
  const stays = roomRows.filter(row => row[0] === name)
  return { id: 'hotel-' + index, name, placeId: '', checkIn: stays.map(row => row[10]).sort()[0] ?? '', checkOut: stays.map(row => row[11]).sort().at(-1) ?? '' }
})
const sampleRooms = roomRows.map((row, index) => {
  const occupants = [3, 4, 5, 6].map(column => guestFor(row[column])?.id).filter((id): id is string => Boolean(id))
  return { id: 'room-' + index, label: 'Room ' + row[1], beds: Math.max(roomBeds[row[2].trim().toLowerCase()] ?? 2, occupants.length, 1), guests: occupants,
    hotelId: sampleHotels.find(hotel => hotel.name === row[0])?.id ?? '', number: row[1] }
})
const records = new Map<string, unknown>([
  ['guests', guests], ['planning', planning], ['transportation', pickups], ['rooms', { rooms: sampleRooms, hotels: sampleHotels, importable: 0 }],
  ['logistics/accommodation', logisticsRows(roomRows, [3, 4, 5, 6])],
  ['logistics/rsvp-follow-up', logisticsRows(followUpRows, [0])],
  ...['Outfits & Jewellery', 'Gifts', 'Emergency Contacts'].map((name): [string, unknown] => ['details/' + detailPages[name].key,
    rows(name).map((values, index) => ({ id: detailPages[name].key + '-' + index, revision: 1, values }))]),
  ['imported-sections', { sections, totals }], ['emergency-contacts', sections.find(section => section.name === 'Emergency Contacts')], ['vendor-contacts', []], ['finance', { vendors, contracts, budgets: [...budgets.values()] }], ['settle-up', settleUp],
])

async function sampleFetch(url: string, options?: RequestInit) {
  options?.signal?.throwIfAborted()
  if (options?.method && options.method !== 'GET') {
    return Response.json({ error: 'Open your own wedding to save changes.' }, { status: 403 })
  }
  const data = url.startsWith(prefix) ? records.get(url.slice(prefix.length)) : undefined
  return data === undefined ? Response.json({ error: 'This record is unavailable in the sample wedding.' }, { status: 404 })
    : Response.json(data)
}

export function WorkspaceDemo({ section, layout, guestSearch, awaitingReply }: {
  section?: string; layout?: WeddingLayout; guestSearch: string; awaitingReply: boolean
}) {
  return <WorkspacePreview.Provider value={sampleFetch}>
    <WeddingWorkspace plan={plan} refresh={async () => undefined} section={section} layout={layout}
      guestSearch={guestSearch} awaitingReply={awaitingReply} />
  </WorkspacePreview.Provider>
}
