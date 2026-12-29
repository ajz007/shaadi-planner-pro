import { dueSoonDays } from './financeLinks'
import type { AgencyLinks, WorkspaceFetch } from './WorkspaceData'
import type { Plan } from './Workspace'
import { needsReply } from './WorkspaceGuests'
import { sampleWedding } from './sampleWedding'
import type { SampleTable } from './sampleWedding'
import workbook from './workbook-demo.json'

// A fictional agency for the public demo. The app's own pages read it instead of the server. Owner, staff and client
// share it, so what one of them does shows for the others, until the page is loaded again.
export type DemoRole = 'owner' | 'staff' | 'client'
export const demoNames: Record<DemoRole, string> = { owner: 'Jasmine Kaur', staff: 'Ananya Rao', client: 'Meera Dubey' }

const day = 86400000
const zone = 'Asia/Kolkata'
const today = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: zone }).format(new Date())
const shift = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * day).toISOString().slice(0, 10)
const inDays = (days: number) => shift(today, days)
const ago = (days: number) => new Date(Date.now() - days * day).toISOString()
const agency = { id: 'sample-agency', name: 'Jasmine Events' }
// Not real numbers: nobody's phone rings from the demo.
const phone = (index: number) => '+91 00000 000' + String(index).padStart(2, '0')

type ExtraTask = [title: string, owner: string, dueInDays: number, state?: 'done' | 'new']
type Client = { id: string; couple: string; inDays: number; guests: number; words: [string, string][]; cells: Record<string, string>; tasks: ExtraTask[] }
const kabir = 'Kabir Mehta', ananya = demoNames.staff, jasmine = demoNames.owner
const clients: Client[] = [
  { id: 'aarav-meera', couple: 'Aarav & Meera', inDays: 12, guests: 64, words: [],
    cells: { Brother: ananya, Uncle: kabir, Father: 'Meera’s father', Mother: 'Meera’s mother' },
    tasks: [['Book the ballroom and temple lawn', jasmine, -60, 'done'], ['Confirm the final menu with the caterer', jasmine, 3], ['Send reminders to families who haven’t replied', ananya, 0, 'new'],
      ['Share the pickup list with drivers', ananya, 9], ['Order welcome hampers for the hotel rooms', '', 6]] },
  { id: 'rohan-nisha', couple: 'Rohan & Nisha', inDays: 52, guests: 118,
    words: [['Varanasi', 'Jaipur'], ['Royal Residency', 'Pink City Residency'], ['Ganga View', 'Amber View'], ['Temple Lawn', 'Palace Garden'], ['Family Courtyard', 'Haveli Courtyard'],
      ['Aarav', 'Rohan'], ['Meera', 'Nisha'], ['Sharma', 'Malhotra'], ['Dubey', 'Iyer']],
    cells: { Brother: kabir, Uncle: kabir, Father: 'Nisha’s father', Mother: 'Nisha’s mother' },
    tasks: [['Sign the palace venue contract', jasmine, -30, 'done'], ['Shortlist two decorators for the client', kabir, 4]] },
  { id: 'ishaan-kavya', couple: 'Ishaan & Kavya', inDays: 110, guests: 42,
    words: [['Varanasi Junction', 'Mumbai Central'], ['Varanasi', 'Mumbai'], ['Royal Residency', 'Marine Residency'], ['Ganga View', 'Harbour View'], ['Temple Lawn', 'Sea Lawn'],
      ['Aarav', 'Ishaan'], ['Meera', 'Kavya'], ['Sharma', 'Kulkarni'], ['Dubey', 'Nair']],
    cells: { Brother: ananya, Uncle: ananya, Father: 'Kavya’s father', Mother: 'Kavya’s mother' },
    tasks: [['Collect the guest list from both families', ananya, 5, 'new'], ['Book the save-the-date shoot', jasmine, 20]] },
]

const firstNames = ['Asha', 'Vikram', 'Pooja', 'Nikhil', 'Sneha', 'Arjun', 'Divya', 'Karan', 'Ritu', 'Manish', 'Isha', 'Suresh', 'Tara', 'Deepak', 'Leela', 'Harsh']
const surnames = ['Bose', 'Chawla', 'Desai', 'Gill', 'Hegde', 'Joshi', 'Khanna', 'Menon', 'Pillai', 'Reddy', 'Saxena', 'Trivedi']
// More households than the workbook's own, so that a wedding looks like one an agency would run.
function moreGuests(total: number, from: number) {
  return Array.from({ length: Math.max(0, total - from) }, (_, index) => {
    const id = 'G' + String(from + index + 1).padStart(3, '0'), home = Math.floor(index / 4)
    const name = firstNames[(index * 5 + home) % firstNames.length] + ' ' + surnames[home % surnames.length]
    const household = surnames[home % surnames.length] + ' Family' + (home >= surnames.length ? ' ' + (Math.floor(home / surnames.length) + 1) : '')
    const rsvp = home % 7 === 5 ? 'Declined' : home % 4 === 2 ? 'Pending' : 'Confirmed'
    return [id, name, household, home % 2 ? 'Bride' : 'Groom', 'Friend', index % 4 ? 'No' : 'Yes', '', rsvp, 'Sent', 'No', 'No', '', '', '', '', '', '', '', '', '', id + ' | ' + name]
  })
}

function clientTables(client: Client): SampleTable[] {
  const original = Object.fromEntries(workbook.tables.find(table => table.name === 'Settings')!.rows)['Wedding Date']
  const moved = Math.round((Date.parse(inDays(client.inDays)) - Date.parse(original)) / day)
  const cell = (value: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return shift(value, moved)
    if (Object.hasOwn(client.cells, value)) return client.cells[value]
    return client.words.reduce((text, [from, to]) => text.replaceAll(from, to), value)
  }
  return workbook.tables.map(table => {
    const rows = table.rows.map(row => row.map(cell))
    if (table.name === 'Guest List') rows.push(...moreGuests(client.guests, rows.length))
    if (table.name === 'Family Responsibilities') rows.push(...client.tasks.map(([title, owner, due, state]) =>
      [title, 'Agency', owner, 'High', inDays(due), state === 'done' ? 'Done' : 'Not Started']))
    return { name: table.name, columns: table.columns, rows }
  })
}

type Invite = { id: string; email: string; state: 'pending' | 'accepted'; expiresAt: string }
type Portal = {
  title: string; update: string; published: boolean; revision: number; updatedAt?: string; messageAt?: string; messageDone?: string[]
  contents: { milestones: { taskId: string; label: string; showDue: boolean }[]; events: { eventId: string; label: string }[]; contact?: { phone?: string; email?: string } }
  invitations: Invite[]
}
type Vendor = { id: string; category: string; name: string; phone: string; notes: string; revision: number }
type Body = Record<string, unknown>

class Refused extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
const missing = () => new Refused('This record is not part of the sample.', 404)
const readOnly = () => new Refused('This is a sample agency, so this can’t be saved here. It works in your own agency.', 403)

function createAgency() {
  const weddings = clients.map(client => {
    const sample = sampleWedding(client.id, clientTables(client), jasmine)
    const { plan } = sample
    plan.wedding.organization = agency
    // The planning team and the families here have all joined.
    plan.people = plan.people.map(person => ({ ...person, joined: true }))
    const fresh = new Set(client.tasks.filter(task => task[3] === 'new').map(task => task[0]))
    const isNew = new Set(plan.tasks.filter(task => fresh.has(task.title)).map(task => task.id))
    const booked = sample.contracts.map(({ id, values }) => ({ id, category: values[0], name: values[1], booked: true }))
    const considered = sample.vendors.filter(vendor => !booked.some(item => item.name === vendor.values[1]))
      .map(({ id, values }) => ({ id, category: values[0], name: values[1], booked: false }))
    sample.records.set('vendor-contacts', [...booked, ...considered].map((vendor, index) => ({ ...vendor, phone: phone(index + 1) })))
    sample.records.set('call-sheets', [])
    return { ...sample, couple: client.couple, isNew }
  })
  let agencyPhone = phone(90)
  const staff = [{ accountId: 'ananya', name: ananya, phone: phone(91) }, { accountId: 'kabir', name: kabir, phone: phone(92) }]
  const clientPhones: Record<string, string> = Object.fromEntries(clients.map((client, index) => [client.id, phone(95 + index)]))
  const assigned: Record<string, string[]> = { 'aarav-meera': ['ananya', 'kabir'], 'rohan-nisha': ['kabir'], 'ishaan-kavya': ['ananya'] }
  const first = weddings[0].plan
  const milestone = (title: string, label: string, showDue = true) => ({ taskId: first.tasks.find(task => task.title === title)!.id, label, showDue })
  const portals: Record<string, Portal> = Object.fromEntries(weddings.map(({ plan, couple }) => [plan.wedding.id, {
    title: couple + '’s wedding', update: '', published: false, revision: 0, contents: { milestones: [], events: [] }, invitations: [],
  }]))
  portals[first.wedding.id] = {
    title: 'Aarav & Meera’s wedding', published: true, revision: 3, updatedAt: ago(1), messageAt: ago(1),
    update: 'The venue and photographer are booked. This week we are settling who stays in which room, then we will send you the pickup plan to check.',
    contents: {
      milestones: [milestone('Book the ballroom and temple lawn', 'Venues booked', false), milestone('Confirm photographer advance', 'Photographer booked', false),
        milestone('Confirm the final menu with the caterer', 'Menu finalised'), milestone('Finalize room allocation', 'Hotel rooms allotted to guests', false),
        milestone('Share the pickup list with drivers', 'Airport and station pickups arranged')],
      events: first.functions.map(event => ({ eventId: event.id, label: event.name })),
      contact: { phone: phone(99), email: 'hello@example.com' },
    },
    invitations: [{ id: 'invite-meera', email: 'meera@example.com', state: 'accepted', expiresAt: ago(-5) }],
  }
  portals[first.wedding.id].messageDone = doneMilestones(first.wedding.id)

  function doneMilestones(id: string) {
    const { tasks } = wedding(id).plan
    return portals[id].contents.milestones.map(item => item.taskId).filter(taskId => tasks.some(task => task.id === taskId && task.done))
  }
  let vendors: Vendor[] = ([['Catering', 'Annapurna Caterers', 'Good with large vegetarian menus. Confirm the headcount a week before.'], ['Decoration', 'Royal Decor', 'Needs the hall from 6 AM.'],
    ['Photography', 'LensCraft Studio', 'Two photographers and a drone.'], ['Makeup', 'Bridal Glow', ''], ['Transport', 'Shubh Yatra Cars', 'SUVs and a 17-seater.']] as const)
    .map(([category, name, notes], index) => ({ id: 'agency-vendor-' + index, category, name, notes, phone: phone(index + 1), revision: 1 }))
  let brand = { logoUrl: '', color: '#7b2346', guestPages: true, revision: 1 }
  let added = 0
  const templates = [
    { id: 'three-day', name: 'Three-day destination wedding', revision: 1, contents: {
      functions: [['Mehendi', -2, '16:00'], ['Sangeet', -1, '19:00'], ['Wedding ceremony', 0, '10:30'], ['Reception', 0, '19:30']], tasks: [['Confirm hotel room block', -90], ['Send invitations', -60], ['Collect arrival details', -30], ['Allot rooms', -21], ['Share pickup list with drivers', -6], ['Final headcount to caterer', -5]] } },
    { id: 'one-day', name: 'One-day city wedding', revision: 1, contents: {
      functions: [['Wedding ceremony', 0, '11:00'], ['Reception', 0, '19:00']], tasks: [['Send invitations', -45], ['Final headcount to caterer', -5], ['Vendor call sheets', -3]] } },
  ].map(template => ({ ...template, contents: {
    functions: template.contents.functions.map(([name, dayOffset, time]) => ({ name, dayOffset, time, duration: null, familyOnly: false })),
    tasks: template.contents.tasks.map(([title, dueOffset]) => ({ title, dueOffset, functionIndex: null })),
  } }))

  function wedding(id: string) {
    const found = weddings.find(item => item.plan.wedding.id === id)
    if (!found) throw missing()
    return found
  }
  const visible = (role: DemoRole) => role === 'client' ? [] : weddings.filter(item => role === 'owner' || assigned[item.plan.wedding.id].includes('ananya'))
  const personIn = (plan: Plan, role: DemoRole) => plan.people.find(person => person.name === demoNames[role])?.id ?? ''
  const localStart = (startsAt: string) => startsAt.slice(0, 16).replace('T', ' ')

  function planFor(role: DemoRole, id: string): Plan | undefined {
    const plan = visible(role).find(item => item.plan.wedding.id === id)?.plan
    if (!plan) return undefined
    const { milestones } = portals[id].contents
    return { ...plan,
      wedding: { ...plan.wedding, organization: { ...agency, logoUrl: brand.logoUrl, color: brand.color }, personId: personIn(plan, role),
        ...(role === 'staff' && { role: 'co-organizer', financeAccess: 'none' as const, canInviteFamily: false }) },
      tasks: plan.tasks.map(task => ({ ...task, shared: portals[id].published && milestones.some(item => item.taskId === task.id) })) }
  }

  function agencyTasks(role: DemoRole) {
    return visible(role).flatMap(({ plan, isNew }) => plan.tasks.filter(task => !task.done).map(task => ({
      id: task.id, weddingId: plan.wedding.id, weddingName: plan.wedding.name, title: task.title, due: task.due ?? '', revision: task.revision,
      overdue: !!task.due && task.due < today, dueToday: task.due === today, soon: !!task.due && task.due >= today && task.due <= inDays(7),
      assignee: plan.people.find(person => person.id === task.assignee)?.name ?? '', new: isNew.has(task.id),
      mine: task.assignee !== null && task.assignee === personIn(plan, role),
    }))).sort((a, b) => a.due.localeCompare(b.due))
  }
  const myTasks = (role: DemoRole) => agencyTasks(role).filter(task => task.mine)

  function operations(role: DemoRole, only: string) {
    const money = role === 'owner', tasks = agencyTasks(role)
    const dues = !money ? [] : visible(role).flatMap(({ plan, contracts }) => contracts.flatMap(contract => contract.schedule.filter(part => part.left > 0 && part.due).map(part => ({
      id: plan.wedding.id + ':' + contract.id, weddingId: plan.wedding.id, weddingName: plan.wedding.name, vendor: contract.values[1], category: contract.values[0],
      label: part.label, due: part.due!, left: part.left, late: part.due! < today, dueToday: part.due === today,
    })))).filter(due => due.due <= inDays(dueSoonDays))
    const now = Date.now()
    const events = visible(role).flatMap(({ plan }) => plan.functions.filter(event => Date.parse(event.startsAt) >= now && Date.parse(event.startsAt) < now + 14 * day).map(event => ({
      id: plan.wedding.id + ':' + event.id, weddingId: plan.wedding.id, weddingName: plan.wedding.name, name: event.name, startsAt: event.startsAt, localStart: localStart(event.startsAt), timeZone: zone,
    })))
    const chosen = (item: { weddingId: string }) => !only || item.weddingId === only
    return {
      projects: visible(role).map(({ plan, guests }) => {
        const { id, name, date } = plan.wedding, open = tasks.filter(task => task.weddingId === id), owed = dues.filter(due => due.weddingId === id)
        const total = (items: typeof dues) => items.reduce((sum, due) => sum + due.left, 0)
        return { id, name, date, open: open.length, overdue: open.filter(task => task.overdue).length, dueSoon: open.filter(task => task.soon).length, unassigned: open.filter(task => !task.assignee).length,
          nextEvents: events.filter(event => event.weddingId === id).length, past: false, guests: guests.length, confirmed: guests.filter(guest => guest.rsvp === 'Confirmed').length,
          awaiting: guests.filter(needsReply).length, unknown: 0, team: money ? staff.filter(member => assigned[id].includes(member.accountId)).map(member => member.name).join(', ') : '',
          money, duesLate: total(owed.filter(due => due.late)), duesSoon: total(owed.filter(due => !due.late)), duesUndated: 0 }
      }),
      tasks: tasks.filter(task => task.overdue || task.soon).filter(chosen), events: events.filter(chosen).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      dues: dues.filter(chosen).sort((a, b) => a.due.localeCompare(b.due)),
    }
  }

  function organization(role: DemoRole) {
    const owner = role === 'owner'
    return {
      organization: { ...agency, role, phone: agencyPhone }, staff: owner ? staff : [], invitations: [], passRequired: true, passAvailable: false,
      weddings: visible(role).map(({ plan: { wedding: { id, name, date } } }) => ({ id, name, date, timeZone: zone, role: owner ? 'owner' : 'co-organizer', ...(owner && { assignedStaff: [...assigned[id]], clientPhone: clientPhones[id] }) })),
      ...(owner && {
        brand, activation: { hasGuests: true, hasPublishedPortal: true },
        templates: templates.map(({ id, name, revision, contents }) => ({ id, name, revision, functionCount: contents.functions.length, taskCount: contents.tasks.length })),
        credits: { available: 2, used: 3, revoked: 0, grants: [{ id: 'grant', kind: 'purchase', quantity: 5, available: 2, used: 3, revoked: 0, grantedAt: ago(90) }] },
      }),
    }
  }

  function changeTask(role: DemoRole, id: string, body: Body, patch: (task: Plan['tasks'][number], plan: Plan) => Partial<Plan['tasks'][number]>) {
    const found = visible(role).find(item => item.plan.wedding.id === id)
    const task = found?.plan.tasks.find(item => item.id === body.task)
    if (!found || !task) throw missing()
    const next = { ...task, ...patch(task, found.plan), revision: task.revision + 1 }
    found.plan.tasks = found.plan.tasks.map(item => item === task ? next : item)
    return { revision: next.revision }
  }

  function clientPortal(id: string, action: string, body?: Body) {
    const { plan } = wedding(id), portal = portals[id]
    if (!body) {
      if (action) throw missing()
      return { ...portal, tasks: plan.tasks.map(({ id, title, due, done }) => ({ id, title, due, done })),
        events: plan.functions.map(event => ({ id: event.id, name: event.name, localStart: localStart(event.startsAt), familyOnly: false })) }
    }
    const change = (patch: Partial<Portal>) => { portals[id] = { ...portal, ...patch } }
    const [kind, inviteId, verb] = action.split('/')
    if (!action) {
      const update = String(body.update ?? '').trim()
      change({ title: String(body.title).trim(), update, contents: body.contents as Portal['contents'], published: body.published === true, revision: portal.revision + 1,
        updatedAt: new Date().toISOString(), messageAt: update === portal.update ? portal.messageAt : new Date().toISOString(), messageDone: body.done as string[] })
      const { revision, published, updatedAt, messageAt, messageDone } = portals[id]
      return { revision, published, updatedAt, messageAt, messageDone }
    }
    if (kind === 'message-checked') { change({ messageDone: body.done as string[] }); return null }
    if (kind === 'unpublish') { change({ published: false, revision: portal.revision + 1 }); return { published: false, revision: portal.revision + 1 } }
    if (kind === 'invitations' && !inviteId) {
      const email = String(body.email).trim().toLowerCase()
      const invite: Invite = { id: 'invite-' + ++added, email, state: 'pending', expiresAt: ago(-7) }
      change({ invitations: [...portal.invitations.filter(item => item.email !== email), invite] })
      return invite
    }
    if (kind === 'invitations' && verb === 'revoke') { change({ invitations: portal.invitations.filter(item => item.id !== inviteId) }); return null }
    throw missing()
  }

  const canOpenPortal = () => portals[first.wedding.id].published && portals[first.wedding.id].invitations.some(invite => invite.id === 'invite-meera')
  function clientView() {
    if (!canOpenPortal()) throw missing()
    const { plan } = weddings[0], portal = portals[first.wedding.id]
    return {
      title: portal.title, organization: agency.name, logoUrl: brand.logoUrl, color: brand.color, date: plan.wedding.date, timeZone: zone, update: portal.update, updatedAt: portal.updatedAt, messageAt: portal.messageAt,
      milestones: portal.contents.milestones.flatMap(item => {
        const task = plan.tasks.find(task => task.id === item.taskId)
        return task ? [{ label: item.label, done: task.done, ...(item.showDue && task.due && { due: task.due }) }] : []
      }),
      events: plan.functions.flatMap(event => {
        const item = portal.contents.events.find(item => item.eventId === event.id)
        return item ? [{ label: item.label, localStart: localStart(event.startsAt) }] : []
      }),
      contact: portal.contents.contact,
    }
  }

  function agencyVendors(role: DemoRole, action: string, body?: Body) {
    if (!body) return vendors
    const [id, verb] = action.split('/')
    if (verb === 'remove' && role === 'owner') vendors = vendors.filter(vendor => vendor.id !== id)
    else if (verb || !id) throw missing()
    else {
      const next = { id: id === 'new' ? 'agency-vendor-new-' + ++added : id, name: String(body.name), category: String(body.category), phone: String(body.phone ?? ''), notes: String(body.notes ?? ''), revision: Number(body.revision) + 1 }
      vendors = id === 'new' ? [...vendors, next] : vendors.map(vendor => vendor.id === id ? next : vendor)
    }
    return null
  }

  // undefined means there is no such record; null is a change with nothing to answer.
  function answer(role: DemoRole, path: string, query: URLSearchParams, body?: Body): unknown {
    if (path === '/session') return { configured: true, accountId: 'sample-' + role, name: demoNames[role], professionalPilot: true, localTest: true }
    if (role === 'client') {
      if (body) throw readOnly()
      if (path === '/client-portals') return canOpenPortal() ? [{ id: 'portal', inviteId: 'invite-meera', title: portals[first.wedding.id].title, organization: agency.name, accepted: true, expiresAt: '' }] : []
      return path === '/client-portals/portal' ? clientView() : undefined
    }
    if (path === '/professional') {
      const mine = myTasks(role)
      return { canCreate: false, invitations: [], organizations: [{ ...agency, role, late: mine.filter(task => task.overdue).length, new: mine.filter(task => task.new).length }] }
    }
    const [, scope, id, ...rest] = path.split('/')
    if (scope === 'weddings') {
      const found = visible(role).find(item => item.plan.wedding.id === id), record = rest.join('/')
      if (!found) return undefined
      if (body) {
        if (record === 'complete') return changeTask(role, id, body, () => ({ done: body.done === true }))
        if (record === 'reassign') return changeTask(role, id, body, () => ({ assignee: typeof body.assignee === 'string' ? body.assignee : null }))
        throw readOnly()
      }
      // Staff without finance access are never sent the wedding's money.
      if (role !== 'owner' && ['finance', 'settle-up'].includes(record)) return undefined
      return found.records.get(record)
    }
    const prefix = '/professional/organizations/' + agency.id
    if (path === prefix) return organization(role)
    if (!path.startsWith(prefix + '/')) return undefined
    const [area, ...parts] = path.slice(prefix.length + 1).split('/'), action = parts.join('/')
    if (area === 'operations') return operations(role, query.get('project') ?? '')
    if (area === 'my-work') {
      if (!body) return { tasks: myTasks(role), more: false }
      for (const { isNew } of weddings) for (const task of body.tasks as string[]) isNew.delete(task)
      return null
    }
    if (area === 'vendors') return agencyVendors(role, action, body)
    if (role !== 'owner') return undefined
    if (area === 'credit-packs') { if (body) throw readOnly(); return { onSale: false, packs: null, orders: [] } }
    if (area === 'templates') { if (body) throw readOnly(); return templates.find(template => template.id === action) }
    if (area === 'brand' && body) {
      brand = { color: String(body.color), guestPages: body.guestPages === true, revision: brand.revision + 1,
        logoUrl: body.removeLogo ? '' : body.logo ? 'data:image/png;base64,' + body.logo : brand.logoUrl }
      return brand
    }
    if (area === 'phone' && body) { agencyPhone = String(body.phone).trim(); return null }
    if (area === 'staff' && parts[1] === 'phone' && body) {
      const member = staff.find(item => item.accountId === parts[0])
      if (!member) throw missing()
      member.phone = String(body.phone).trim()
      return null
    }
    if (area === 'weddings' && parts.length) {
      const [weddingId, kind, member, verb] = parts
      if (kind === 'client-phone' && body) { wedding(weddingId); clientPhones[weddingId] = String(body.phone).trim(); return null }
      if (kind === 'client-portal') return clientPortal(weddingId, parts.slice(2).join('/'), body)
      if (kind === 'template-draft') {
        const { plan } = wedding(weddingId), offset = (date: string) => Math.round((Date.parse(date.slice(0, 10)) - Date.parse(plan.wedding.date)) / day)
        return { functions: plan.functions.map(event => ({ name: event.name, dayOffset: offset(event.startsAt), time: event.startsAt.slice(11, 16), duration: null, familyOnly: false })),
          tasks: plan.tasks.map(task => ({ title: task.title, dueOffset: task.due ? offset(task.due) : null, functionIndex: null })) }
      }
      if (kind === 'staff' && body && staff.some(item => item.accountId === member)) {
        wedding(weddingId)
        assigned[weddingId] = [...assigned[weddingId].filter(item => item !== member), ...(verb === 'assign' ? [member] : [])]
        return null
      }
    }
    if (body) throw readOnly()
    return undefined
  }
  return { answer, planFor }
}

let sample: ReturnType<typeof createAgency> | undefined
const theAgency = () => sample ??= createAgency()

export const demoPlan = (role: DemoRole, wedding: string) => theAgency().planFor(role, wedding)
export const demoLinks = (role: DemoRole): AgencyLinks => ({ agency: '#' + role, wedding: '#' + role + '/', client: '#client' })

function demoFetch(role: DemoRole): WorkspaceFetch {
  return async (address, options) => {
    options?.signal?.throwIfAborted()
    const url = new URL(address, 'https://sample.invalid')
    try {
      const body = options?.body ? JSON.parse(String(options.body)) as Body : undefined
      const data = theAgency().answer(role, url.pathname.replace('/api/workspace', ''), url.searchParams, body)
      if (data === undefined) throw missing()
      return data === null ? new Response(null, { status: 204 }) : Response.json(data)
    } catch (failure) {
      if (failure instanceof Refused) return Response.json({ error: failure.message }, { status: failure.status })
      throw failure
    }
  }
}
// One each, because the pages read their records again when the source changes.
export const demoFetches: Record<DemoRole, WorkspaceFetch> = { owner: demoFetch('owner'), staff: demoFetch('staff'), client: demoFetch('client') }
