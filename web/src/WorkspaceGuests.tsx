import { displayDetail } from './planFormat'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PrintSection } from './PlanActions'
import { VoiceField, VoiceNotice } from './VoiceField'
import { useEditorFocus } from './useEditorFocus'
import { useWorkspaceData } from './WorkspaceData'
import { GuestImport } from './GuestImport'
import { GuestFilters, matchesGuestRules, setGuestRule } from './GuestFilters'
import type { FilterMode, GuestFilterOptions, GuestRules } from './GuestFilters'
import { SavedGuestFilters } from './SavedGuestFilters'
import { matchesGuestSearch } from './GuestSearch'
import { EmptyNotice, ErrorNotice, SavedNotice } from './Notices'
import { Icon } from './Icons'
import { closeMenu, PageAction, PageMenu } from './WeddingHeader'

export type Guest = {
  id: string; workbookId: string; name: string; household: string; side: string; rsvp: string;
  arrivalDate: string; departureDate?: string; phone?: string; arrivalTime: string; arrivalMode: string; arrivalPlace?: string; transportRequired: string; stayRequired: string; revision: number
  // Optional, for sharing rooms in the room planner: '' | 'male' | 'female', and under 16.
  gender?: string; child?: boolean
  links?: { section: string; label: string; detail: string }[]
  labels?: string[]
}
const choices = [
  { field: 'side', label: 'Wedding side', options: ['Bride', 'Groom', 'Both'] },
  { field: 'rsvp', label: 'RSVP status', options: ['Pending', 'Maybe', 'Confirmed', 'Declined'] },
  { field: 'arrivalMode', label: 'Arrival mode', options: ['Flight', 'Train', 'Car', 'Bus', 'Other'] },
  { field: 'transportRequired', label: 'Transport required', options: ['Yes', 'No'] },
  { field: 'stayRequired', label: 'Stay required', options: ['Yes', 'No'] },
] as const
const guestFilters = [...choices, { field: 'household', label: 'Household', options: [] },
  { field: 'arrivalDate', label: 'Arrival date', options: [] }] as const
const bulkFields = choices.filter(({ field }) =>
  field === 'side' || field === 'rsvp' || field === 'stayRequired' || field === 'transportRequired')
type BulkField = typeof bulkFields[number]['field'] | 'addLabel' | 'removeLabel'
const maxBulkTargets = 3500
const guestCount = (count: number) => count + (count === 1 ? ' guest' : ' guests')
const displayDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
export const shownDate = (date: string) => date ? displayDate.format(new Date(date + 'T00:00:00Z')) : ''
export const needsReply = (guest: Guest) => guest.rsvp === 'Pending' || guest.rsvp === 'Maybe'
export const rsvpGroupKey = (guest: Guest) => guest.household.trim()
  ? 'household:' + guest.household.trim().toLowerCase()
  : 'guest:' + guest.id
export const guestLabels = (guests: Guest[]) =>
  [...new Set(guests.flatMap(guest => guest.labels ?? []))].sort((a, b) => a.localeCompare(b))
// How a guest arrives and where they get off, such as "Train · Pune Junction".
export const arrivalBy = (guest: Guest) => [guest.arrivalMode, guest.arrivalPlace].filter(Boolean).join(' · ')
export const arrivalPlaces = (guests: Guest[]) =>
  [...new Set(guests.map(guest => guest.arrivalPlace ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b))

function GuestLabels({ guest, onFilter }: { guest: Guest; onFilter: (label: string) => void }) {
  if (!guest.labels?.length) return null
  return <ul className="guest-labels" aria-label={'Labels for ' + guest.name}>
    {guest.labels.map(label => <li key={label}>
      <button className="focus-secondary" type="button" onClick={() => onFilter(label)} aria-label={'Filter by label: ' + label}>{label}</button>
    </li>)}
  </ul>
}

function GuestPhone({ guest }: { guest: Guest }) {
  if (!guest.phone) return null
  return <p><a href={'tel:' + guest.phone.replace(/[^+\d]/g, '')} aria-label={'Call ' + guest.name + ' on ' + guest.phone}>{guest.phone}</a></p>
}

export function localDay(zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts()
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}

const travelFields = ['arrivalDate', 'arrivalTime', 'arrivalMode', 'arrivalPlace', 'transportRequired', 'stayRequired', 'departureDate'] as const

// Points at the departure date itself when it falls before the arrival date.
function checkStayDates(form: HTMLFormElement) {
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement
  const arrival = field('arrivalDate').value, departure = field('departureDate')
  departure.setCustomValidity(arrival && departure.value && departure.value < arrival
    ? 'The departure date is before the arrival date. Choose ' + shownDate(arrival) + ' or later.' : '')
}

// Whether a guest's room and pickup are settled, without opening anything.
function GuestArrangements({ guest }: { guest: Guest }) {
  const row = (label: string, section: string, required: string, missing: string) => {
    const found = guest.links?.filter(link => link.section === section) ?? []
    return <div><dt>{label}</dt><dd>{found.length ? found.map((link, index) => <span key={index}>{link.label}{link.detail && <small>{displayDetail(link.detail)}</small>}</span>)
      : required === 'Yes' ? <span className="focus-chip pickup-review">{missing}</span>
        : required === 'No' ? 'Not needed' : 'Not recorded'}</dd></div>
  }
  const followUps = guest.links?.filter(link => link.section === 'RSVP Follow-up') ?? []
  return <dl className="focus-record-details guest-arrangements">
    {row('Room', 'Accommodation', guest.stayRequired, 'Not assigned')}
    {row('Pickup', 'Transportation', guest.transportRequired, 'Not arranged')}
    {followUps.length > 0 && <div><dt>Follow-up</dt><dd>{followUps.map((link, index) =>
      <span key={index}>{link.label}{link.detail && <small>{displayDetail(link.detail)}</small>}</span>)}</dd></div>}
  </dl>
}

function GuestLinks({ guest }: { guest: Guest }) {
  if (!guest.links?.length) return null
  return <details className="focus-completed">
    <summary>Room, pickup and follow-up ({guest.links.length})</summary>
    <ul>{guest.links.map((link, index) => <li key={index}><strong>{link.section}</strong> · {link.label}
      {link.detail && ' · ' + displayDetail(link.detail)}</li>)}</ul>
  </details>
}

// The last search, filters and order, so coming back from another section finds
// the same list. Kept in memory only: guest names stay out of browser storage.
const lastViews = new Map<string, { filters: GuestRules; search: string; sortBy: string }>()

export function WorkspaceGuests({ wedding, initialSearch = '', awaitingReply = false, workbookView = false }: {
  wedding: { id: string; personId: string; name: string; timeZone: string }
  initialSearch?: string; awaitingReply?: boolean; workbookView?: boolean
}) {
  const { preview, fetchWorkspace } = useWorkspaceData()
  const [guests, setGuests] = useState<Guest[]>()
  const [editing, setEditing] = useState<Guest | 'new'>()
  const viewKey = wedding.id + ':' + wedding.personId
  // A link to one guest or to awaited replies opens exactly that.
  const [last] = useState(() => initialSearch || awaitingReply ? undefined : lastViews.get(viewKey))
  const [filters, setFilters] = useState<GuestRules>(last?.filters ?? (awaitingReply ? { rsvp: { include: ['Pending', 'Maybe'] } } : {}))
  const [search, setSearch] = useState(last?.search ?? initialSearch)
  const [sortBy, setSortBy] = useState(last?.sortBy ?? 'arrival')
  // What a link opened isn't kept for the next visit until someone changes it.
  const [linked] = useState(() => initialSearch || awaitingReply ? { filters, search, sortBy } : undefined)
  useEffect(() => {
    if (linked && linked.filters === filters && linked.search === search && linked.sortBy === sortBy) return
    lastViews.set(viewKey, { filters, search, sortBy })
  }, [viewKey, linked, filters, search, sortBy])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  // Choosing guests comes first; the edit form opens for the guests chosen.
  const [selecting, setSelecting] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  // A saved guest the reader may not be able to see, and the one to bring into view.
  const [saved, setSaved] = useState<{ id: string; name: string }>()
  const [shown, setShown] = useState('')
  const [reviewSelected, setReviewSelected] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [bulkField, setBulkField] = useState<BulkField>('side')
  const [bulkValue, setBulkValue] = useState('')
  const [blanksOnly, setBlanksOnly] = useState(false)
  const url = '/api/workspace/weddings/' + wedding.id + '/guests'
  const today = localDay(wedding.timeZone)
  const current = editing === 'new' ? undefined : editing
  const bulkButton = useRef<HTMLButtonElement>(null)
  const { heading, returnTarget, fallback } = useEditorFocus(editing ?? (bulkOpen || importOpen), busy)

  async function load(signal?: AbortSignal) {
    const response = await fetchWorkspace(url, { signal })
    const body = await response.json()
    if (!response.ok) throw new Error(body.error)
    setGuests(body)
  }

  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [url, fetchWorkspace, attempt])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setMessage('')
    setSaved(undefined)
    setError('')
    try {
      const { child: _child, ...fields } = Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value).trim()]))
      const response = await fetchWorkspace(current ? url + '/' + current.id : url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // A checkbox sends nothing when unticked, so "under 16" is sent as true or false.
        body: JSON.stringify({ ...fields, child: form.has('child'), revision: current?.revision ?? 0 }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error)
      setEditing(undefined)
      setSaved({ id: current?.id ?? body.id, name: String(fields.name) })
      setMessage('Guest saved.')
      await load().catch(() => setError('Guest saved. Refresh the list to see the change.'))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Guest could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const query = search.trim()
  const labels = guestLabels(guests ?? [])
  const optionLabel = (field: GuestFilterOptions['field'], value: string) => {
    if (!value) return 'Not recorded'
    if (field === 'arrivalDate') return value === today ? 'Today · ' + shownDate(today) : shownDate(value)
    return value
  }
  const filterOptions: GuestFilterOptions[] = [...guestFilters, { field: 'labels', label: 'Guest labels', options: [] } as const]
    .map(({ field, label, options }) => {
      const observed = field === 'labels' ? labels : (guests ?? []).map(guest => guest[field]).filter(Boolean)
      const existing = filters[field]
      const values = [...new Set([...options, ...observed, ...existing?.include ?? [], ...existing?.exclude ?? []].filter(Boolean))].sort()
      if (field === 'arrivalDate' && !values.includes(today)) values.unshift(today)
      return { field, label, options: [...values, ''].map(value => ({ value, label: optionLabel(field, value) })) }
    })
  const searched = (guests ?? []).filter(guest => matchesGuestSearch(guest, query))
  const filtered = searched.filter(guest => matchesGuestRules(guest, filters, filterOptions))
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'household') return Number(!a.household) - Number(!b.household) ||
        a.household.localeCompare(b.household) || a.name.localeCompare(b.name)
      return (a.arrivalDate || '9999').localeCompare(b.arrivalDate || '9999') ||
        (a.arrivalTime || '99').localeCompare(b.arrivalTime || '99') || a.name.localeCompare(b.name)
    })
  const modes: FilterMode[] = ['include', 'exclude']
  const activeRules = filterOptions.flatMap(({ field, label }) => modes.flatMap(mode => {
    const values = filters[field]?.[mode]
    if (!values?.length) return []
    return [{ field, mode, text: (mode === 'exclude' ? 'Exclude ' : '') + label + ': ' +
      values.map(value => optionLabel(field, value)).join(' or ') }]
  }))
  const filterLabel = [query ? 'Search: ' + search.trim() : '', ...activeRules.map(rule => rule.text)].filter(Boolean).join(' · ')
  const selection = (guests ?? []).filter(guest => selected.has(guest.id))
  const outsideFilter = selection.length - filtered.filter(guest => selected.has(guest.id)).length
  const labelChange = bulkField === 'addLabel' || bulkField === 'removeLabel'
  const value = labelChange ? bulkValue.trim().replace(/\s+/g, ' ') : bulkValue
  const changedCount = selection.filter(guest => {
    if (bulkField === 'addLabel' || bulkField === 'removeLabel') {
      const hasLabel = guest.labels?.some(label => label.toLowerCase() === value.toLowerCase()) ?? false
      return bulkField === 'addLabel' ? !hasLabel : hasLabel
    }
    return guest[bulkField] !== value && (!blanksOnly || !guest[bulkField])
  }).length
  const fieldOptions = bulkFields.find(choice => choice.field === bulkField)
  const canApply = !!value && !!changedCount && selection.length <= maxBulkTargets
  const changeDescription = bulkField === 'addLabel' ? 'Add ' + value : bulkField === 'removeLabel' ? 'Remove ' + value
    : 'Set ' + fieldOptions?.label.toLowerCase() + ' to ' + value
  const displayed = reviewSelected ? selection : filtered

  // A new guest can be far down the list, and any saved guest can be hidden by the filters.
  const savedHidden = !!saved && !!guests?.some(guest => guest.id === saved.id) && !filtered.some(guest => guest.id === saved.id)
  function showGuest(id: string) {
    if (savedHidden) { setSearch(''); setFilters({}) }
    setReviewSelected(false)
    setShown(id)
  }
  useEffect(() => {
    if (!shown) return
    const target = document.getElementById('guest-' + shown)
    target?.scrollIntoView({ block: 'center' })
    target?.focus({ preventScroll: true })
    setShown('')
  }, [shown])

  const countOf = (matches: (guest: Guest) => boolean) => (guests ?? []).filter(matches).length
  const summary = [
    { label: 'All', values: [], count: guests?.length ?? 0 },
    { label: 'Confirmed', values: ['Confirmed'], count: countOf(guest => guest.rsvp === 'Confirmed') },
    { label: 'Awaiting reply', values: ['Pending', 'Maybe'], count: countOf(needsReply) },
    { label: 'Declined', values: ['Declined'], count: countOf(guest => guest.rsvp === 'Declined') },
    { label: 'No RSVP', values: [''], count: countOf(guest => !guest.rsvp) },
  ].filter((item, index) => index < 3 || item.count > 0)
  const chosenReplies = filters.rsvp?.include ?? []
  const isChosen = (values: string[]) => !filters.rsvp?.exclude?.length && chosenReplies.length === values.length && values.every(value => chosenReplies.includes(value))

  function filterByLabel(label: string) {
    setFilters(current => setGuestRule(current, 'labels', 'include', [label]))
  }

  function startBulk() {
    setEditing(undefined); setError(''); setMessage(''); setSaved(undefined)
    // Filtering is already a choice of guests, so those it found start ticked.
    setSelected(new Set(filterLabel ? filtered.map(guest => guest.id) : []))
    setSelecting(true)
  }

  function closeBulk() {
    setSelecting(false)
    setBulkOpen(false)
    setReviewSelected(false)
    setSelected(new Set())
    setBulkField('side')
    setBulkValue('')
    setBlanksOnly(false)
  }

  async function applyBulk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (preview || busy || !canApply) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetchWorkspace(url + '/bulk', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field: bulkField, value, blanksOnly: !labelChange && blanksOnly,
          guests: selection.map(({ id, revision }) => ({ id, revision })) }),
      })
      const body = await response.json()
      if (response.status === 409) throw new Error('One of these guests has changed since you opened the list. Refresh guests, check who is ticked and try again.')
      if (!response.ok) throw new Error(body.error)
      closeBulk()
      // The button that opened the form goes away with the selection.
      returnTarget.current = bulkButton.current
      setMessage(body.updated === 1 ? 'Updated 1 guest.' : 'Updated ' + body.updated + ' guests.')
      await load().catch(() => { setGuests(undefined); setError('Changes were saved. Refresh guests to see the latest records.') })
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Guest changes could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  function guestCheckbox(guest: Guest) {
    return <label className="guest-select"><input type="checkbox" aria-label={'Tick ' + guest.name}
      checked={selected.has(guest.id)} disabled={busy}
      onChange={event => {
        const checked = event.target.checked
        setSelected(previous => {
          const next = new Set(previous)
          if (checked) next.add(guest.id)
          else next.delete(guest.id)
          return next
        })
      }} /></label>
  }

  function editGuest(guest: Guest | 'new', trigger: HTMLButtonElement) {
    returnTarget.current = trigger
    closeBulk()
    setEditing(guest); setError(''); setMessage(''); setSaved(undefined)
  }

  const choiceFields = (...fields: typeof choices[number]['field'][]) => choices.filter(({ field }) => fields.includes(field))
    .map(({ field, label, options }) => <label className="focus-field" key={field}>Guest {label === 'RSVP status' ? label : label.toLowerCase()}
      <select name={field} defaultValue={current?.[field] ?? ''}>
        <option value="">Not recorded</option>
        {[...new Set([...options, current?.[field] ?? ''].filter(Boolean))].map(value => <option key={value}>{value}</option>)}
      </select>
    </label>)

  return <section className="focus-card">
    <div className="focus-heading"><h2 className="workspace-section-title" ref={fallback} tabIndex={-1}>Guest List</h2><div className="focus-actions">
      <PageAction><button disabled={busy || preview || importOpen} onClick={event => editGuest('new', event.currentTarget)}><Icon name="add" />Add guest</button></PageAction>
      <PageMenu>
          {!preview && <button type="button" className="focus-secondary" disabled={busy || importOpen} onClick={event => {
            returnTarget.current = closeMenu(event.currentTarget)
            setEditing(undefined); closeBulk(); setError(''); setMessage(''); setSaved(undefined); setImportOpen(true)
          }}><Icon name="upload" />Import guests</button>}
          <button type="button" className="focus-secondary" disabled={busy} onClick={event => {
            closeMenu(event.currentTarget)?.focus()
            setError('')
            void load().catch(error => setError(error.message))
          }}><Icon name="refresh" />Refresh guests</button>
          {guests && <button type="button" className="focus-secondary" onClick={event => {
            closeMenu(event.currentTarget)?.focus()
            window.print()
          }}><Icon name="print" />Print filtered guests</button>}
      </PageMenu>
      {guests && <PrintSection button={false} title="Guest List" weddingName={wedding.name}
        columns={['Guest', 'Household', 'Side', 'Arrival date', 'Time', 'Mode', 'Stay required', 'Transport', 'RSVP']}
        records={filtered.map(g => [g.name, g.household, g.side, shownDate(g.arrivalDate), g.arrivalTime, arrivalBy(g), g.stayRequired, g.transportRequired, g.rsvp])}
        filters={filterLabel} />}
    </div></div>
    <SavedNotice>{message && savedHidden ? 'Guest saved. Your search or filters hide ' + saved.name + '.' : message}</SavedNotice>
    {message && saved && guests?.some(guest => guest.id === saved.id) && <button type="button" className="focus-secondary guest-show" onClick={() => showGuest(saved.id)}>
      {savedHidden ? 'Clear filters and show ' : 'Show '}{saved.name}</button>}
    <ErrorNotice onRetry={guests ? undefined : retry}>{error}</ErrorNotice>
    {importOpen && <GuestImport url={url} heading={heading} onClose={() => setImportOpen(false)} onAdded={added => {
      setImportOpen(false)
      setMessage(added === 1 ? 'Added 1 guest.' : 'Added ' + added + ' guests.')
      void load().catch(() => setError('Guests were added. Refresh the list to see them.'))
    }} />}
    {editing && <form className="focus-card" key={current?.id ?? 'new'} onInvalidCapture={event => {
      // The browser cannot show what is wrong with a field inside a closed section.
      const section = (event.target as HTMLElement).closest('details')
      if (section) section.open = true
    }} onChange={event => {
      checkStayDates(event.currentTarget)
      // A failed save's message is about what was there before this change.
      setError('')
    }} onSubmit={event => void save(event)}>
      <h3 ref={heading} tabIndex={-1}>{current ? 'Edit ' + current.name : 'Add guest'}</h3>
      <fieldset className="workspace-fields focus-form-grid" disabled={busy}>
        <VoiceField label="Guest name" name="name" required maxLength={120} defaultValue={current?.name} />
        <VoiceField label="Household" name="household" maxLength={120} defaultValue={current?.household} list="workspace-households" />
        <label className="focus-field">Mobile number<input type="tel" name="phone" maxLength={40} autoComplete="off"
          inputMode="tel" defaultValue={current?.phone ?? ''} /></label>
        <datalist id="workspace-households">{[...new Set((guests ?? []).map(guest => guest.household).filter(Boolean))].map(name => <option key={name} value={name} />)}</datalist>
        {choiceFields('side', 'rsvp')}
        <details className="guest-more" open={!!current && travelFields.some(field => current[field])}>
          <summary>Stay and travel</summary>
          <div className="focus-form-grid">
            <label className="focus-field">Guest arrival date<input type="date" name="arrivalDate" defaultValue={current?.arrivalDate} /></label>
            <label className="focus-field">Arrival time<input type="time" name="arrivalTime" defaultValue={current?.arrivalTime} /></label>
            {choiceFields('arrivalMode')}
            <VoiceField label="Arrival station or airport" name="arrivalPlace" maxLength={120} defaultValue={current?.arrivalPlace} list="guest-arrival-places" />
            <datalist id="guest-arrival-places">{arrivalPlaces(guests ?? []).map(place => <option key={place} value={place} />)}</datalist>
            {choiceFields('transportRequired', 'stayRequired')}
            <label className="focus-field">Departure date<input type="date" name="departureDate" defaultValue={current?.departureDate ?? ''} /></label>
          </div>
        </details>
        <details className="guest-more" open={!!current?.gender || !!current?.child}>
          <summary>Room sharing</summary>
          <div className="focus-form-grid">
            <label className="focus-field">Man or woman
              <select name="gender" defaultValue={current?.gender ?? ''}>
                <option value="">Not recorded</option><option value="male">Man or boy</option><option value="female">Woman or girl</option>
              </select>
              <small>Optional: the room planner uses it to suggest who can share a room.</small>
            </label>
            <label className="focus-field focus-check"><span><input type="checkbox" name="child" defaultChecked={current?.child ?? false} /> Under 16</span></label>
          </div>
        </details>
      </fieldset>
      <VoiceNotice />
      <div className="focus-actions"><button disabled={busy}><Icon name="check" />{busy ? 'Saving…' : 'Save guest'}</button>
        <button className="focus-secondary" type="button" disabled={busy} onClick={() => { setEditing(undefined); setError('') }}>Cancel</button></div>
    </form>}
    {!!guests?.length && <div className="guest-summary" role="group" aria-label="Guests by RSVP">
      {summary.map(({ label, values, count }) => <button type="button" className="focus-secondary" key={label} aria-pressed={isChosen(values)}
        onClick={() => setFilters(current => ({ ...current, rsvp: { include: values } }))}><strong>{count}</strong> {label}</button>)}
    </div>}
    <GuestFilters fields={filterOptions} rules={filters} sort={sortBy} disabled={!guests}
      search={<VoiceField label="Find name or phone" value={search} onValueChange={setSearch} search />}
      savedFilters={<SavedGuestFilters weddingId={wedding.id} personId={wedding.personId}
        canSave={!!guests && (!!filterLabel || sortBy !== 'arrival')}
        disabled={!guests} current={{ rules: filters, search: search.trim(), sort: sortBy }}
        onApply={({ rules, search, sort }) => {
          setFilters(rules)
          setSearch(search)
          setSortBy(sort)
        }} />}
      onRuleChange={(field, mode, values) => setFilters(current => setGuestRule(current, field, mode, values))}
      onSortChange={setSortBy}>
      <div className="filter-summary">
        <p role="status">{guests ? filtered.length + ' of ' + guests.length + ' guests' : error ? 'Guest list unavailable' : 'Loading guests…'}</p>
        {!!guests?.length && <button type="button" className="focus-secondary" ref={bulkButton} aria-pressed={selecting} disabled={busy || importOpen}
          onClick={() => selecting ? closeBulk() : startBulk()}><Icon name="select" />Bulk edit</button>}
        {filterLabel && <ul className="filter-chips" aria-label="Active filters">
          {query && <li><button type="button" className="focus-secondary" aria-label={'Remove search: ' + search.trim()}
            onClick={() => setSearch('')}>Search: {search.trim()} <span aria-hidden="true">×</span></button></li>}
          {activeRules.map(({ field, mode, text }) => <li key={field + mode}>
            <button type="button" className="focus-secondary" data-mode={mode} aria-label={'Remove filter: ' + text}
              onClick={() => setFilters(current => setGuestRule(current, field, mode, []))}>{text} <span aria-hidden="true">×</span></button>
          </li>)}
        </ul>}
        <button className="focus-secondary" disabled={!filterLabel}
          onClick={() => { setSearch(''); setFilters({}) }}>Clear filters</button>
      </div>
    </GuestFilters>
    {bulkOpen && <form className="focus-card" onSubmit={event => void applyBulk(event)}>
      <h3 ref={heading} tabIndex={-1}>Edit {guestCount(selection.length)}</h3>
      <fieldset className="workspace-fields" disabled={busy}>
        <div className="focus-form-grid">
          <label className="focus-field">Change to make<select value={bulkField} onChange={event => {
            setBulkField(event.target.value as BulkField)
            setBulkValue('')
          }}>{bulkFields.map(choice => <option key={choice.field} value={choice.field}>{choice.label}</option>)}
            <option value="addLabel">Add a guest label</option>
            <option value="removeLabel">Remove a guest label</option>
          </select></label>
          {bulkField === 'addLabel' ? <label className="focus-field">Label name
            <input value={bulkValue} onChange={event => setBulkValue(event.target.value)} required maxLength={60}
              placeholder="e.g. Grand Palace Hotel" list="guest-label-options" />
            <datalist id="guest-label-options">{labels.map(label => <option key={label} value={label} />)}</datalist>
          </label> : <label className="focus-field">{labelChange ? 'Label to remove' : 'New value'}
            <select value={bulkValue} required onChange={event => setBulkValue(event.target.value)}>
              <option value="">{labelChange ? 'Choose a label' : 'Choose a value'}</option>
              {(labelChange ? labels : fieldOptions?.options ?? []).map(option => <option key={option}>{option}</option>)}
            </select>
          </label>}
        </div>
        {labelChange ? <p className="focus-note">Use labels to group guests across households. A guest can have several labels.</p>
          : <label><input type="checkbox" checked={blanksOnly} onChange={event => setBlanksOnly(event.target.checked)} /> Fill blanks only</label>}
        {value && <p role="status">{changedCount ? `${changeDescription} for ${guestCount(changedCount)}.`
          : 'None of these guests need this change.'}</p>}
        {selection.length > maxBulkTargets && <p>You can edit up to {maxBulkTargets.toLocaleString('en-IN')} guests at a time.</p>}
        <div className="focus-actions">
          <button disabled={preview || !canApply}>
            {preview ? 'Saving is disabled in the sample' : busy ? 'Applying…'
              : changedCount ? 'Update ' + guestCount(changedCount) : 'Update guests'}
          </button>
          <button type="button" className="focus-secondary" onClick={() => setBulkOpen(false)}>Cancel</button>
        </div>
      </fieldset>
    </form>}
    {selecting && <div className="guest-selection-bar">
      <span role="status"><strong>{selection.length ? guestCount(selection.length) + ' ticked' : 'Tick the guests to edit'}</strong>
        {outsideFilter > 0 && ' · ' + outsideFilter + ' hidden by filters'}</span>
      <div className="focus-actions">
        {!reviewSelected && filtered.some(guest => !selected.has(guest.id)) && <button type="button" className="focus-secondary" disabled={busy}
          onClick={() => setSelected(previous => new Set([...previous, ...filtered.map(guest => guest.id)]))}>
          Tick all {filtered.length}{filterLabel && ' matching'}</button>}
        {(selection.length > 0 || reviewSelected) && <>
          <button type="button" className="focus-secondary" disabled={busy} onClick={() => setReviewSelected(review => !review)}>
            {reviewSelected ? 'Back to the list' : 'Show ticked only'}</button>
          <button type="button" className="focus-secondary" disabled={busy || !selection.length} onClick={() => { setSelected(new Set()); setBulkOpen(false) }}>Untick all</button>
          <button type="button" disabled={busy || !selection.length || bulkOpen} onClick={event => {
            returnTarget.current = event.currentTarget
            setError(''); setMessage(''); setBulkOpen(true)
          }}><Icon name="edit" />Edit {guestCount(selection.length)}</button>
        </>}
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => { closeBulk(); bulkButton.current?.focus() }}>Cancel</button>
      </div>
    </div>}
    {guests && displayed.length === 0 && <EmptyNotice>{reviewSelected ? 'No guests ticked.'
      : guests.length ? 'No guests match these filters.' : 'No guests yet.'}</EmptyNotice>}
    {workbookView ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Guest List table">
      <table className="imported-records workspace-sheet"><thead><tr>{['Guest', 'Household', 'Side', 'RSVP', 'Arrival date', 'Time', 'Mode', 'Stay required', 'Transport', 'Linked records', 'Edit']
        .map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{displayed.map(guest => <tr key={guest.id} id={'guest-' + guest.id} tabIndex={-1}>
          <th scope="row">{selecting && guestCheckbox(guest)} {guest.name}<GuestPhone guest={guest} /><GuestLabels guest={guest} onFilter={filterByLabel} /></th>
          {[guest.household, guest.side, guest.rsvp, shownDate(guest.arrivalDate), guest.arrivalTime, arrivalBy(guest), guest.stayRequired, guest.transportRequired]
            .map((value, index) => <td key={index}>{value}</td>)}
          <td><GuestLinks guest={guest} /></td>
          <td><button className="focus-secondary" aria-label={'Edit ' + guest.name} disabled={busy || preview || importOpen}
            onClick={event => editGuest(guest, event.currentTarget)}><Icon name="edit" />Edit</button></td>
        </tr>)}</tbody>
      </table>
    </div> : <div className="focus-record-grid">{displayed.map(guest => <article className="focus-card guest-card" key={guest.id} id={'guest-' + guest.id} tabIndex={-1}>
      <div className="guest-card-heading"><h3>{guest.name}</h3>{guest.rsvp && <span className="focus-chip" data-rsvp={guest.rsvp}>{guest.rsvp}</span>}
        {selecting && guestCheckbox(guest)}</div>
      {(guest.household || guest.side) && <p>{[guest.household, guest.side].filter(Boolean).join(' · ')}</p>}
      <GuestPhone guest={guest} />
      <GuestLabels guest={guest} onFilter={filterByLabel} />
      <p>{[shownDate(guest.arrivalDate), guest.arrivalTime, arrivalBy(guest)].filter(Boolean).join(' · ') || 'Arrival not recorded'}</p>
      <GuestArrangements guest={guest} />
      <button className="focus-secondary guest-edit" aria-label={'Edit guest ' + guest.name} disabled={busy || preview || importOpen}
        onClick={event => editGuest(guest, event.currentTarget)}><Icon name="edit" />Edit</button>
    </article>)}</div>}
  </section>
}
