import { displayDay, displayValue, inr } from './planFormat'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import workbook from './workbook-demo.json'
import { PrintSection } from './PlanActions'
import { localDay } from './WorkspaceGuests'
import { VoiceField, VoiceNotice } from './VoiceField'
import { VendorDocuments } from './VendorDocuments'
import { useEditorFocus } from './useEditorFocus'
import { useWorkspaceData } from './WorkspaceData'
import { FinanceTotals } from './FinanceTotals'
import { addDays, categoryKey, dueSoonDays, financeTotals, useLinkedFilters, withQuery } from './financeLinks'
import { NextDue, PaymentSchedule, StageFields, stageInputs, stagesExceed } from './PaymentStages'
import type { Due, Stage, StageInput } from './PaymentStages'
import type { FinanceLinks } from './financeLinks'
import { agencyVendorsPath } from './ProfessionalVendors'
import type { AgencyVendor } from './ProfessionalVendors'
import { VendorPhone } from './VendorContacts'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { Icon } from './Icons'
import { PageAction } from './WeddingHeader'

type RecordRow = { id: string; values: string[]; revision: number }
type Payment = { id: string; amount: number; date: string; method: string; notes: string; voided: boolean; paidBy: string | null }
type Contract = RecordRow & { vendorId: string; value: number; openingPaid: number; openingPaidBy: string | null; paid: number; payments: Payment[]; stages: Stage[]; schedule: Due[] }
type Person = { id: string; name: string }
export type CategoryBudget = { id: string; category: string; budget: number; committed: number; paid: number; revision: number }
type Vendor = RecordRow & { phone: string }
export type Finance = { vendors: Vendor[]; contracts: Contract[]; budgets: CategoryBudget[] }
type Request = <T>(path: string, body?: object, signal?: AbortSignal) => Promise<T>
type Section = 'Vendor Comparison' | 'Vendor Payments'

const views = { paid: 'With payments', unpaid: 'Still owing', due: 'Late or due in ' + dueSoonDays + ' days' }
const text = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'The change could not be saved.'
// Rarely filled in while adding a vendor, so they start folded away: inclusions, rating, owner and notes.
const vendorExtras = [4, 5, 6, 9]

export function WorkspaceFinance({ section, wedding, workbookView, request, vendorsHref, settleHref, links, canEdit, people }: {
  section: Section; wedding: { id: string; name: string; timeZone: string; personId: string; organization?: { id: string; name: string } }
  workbookView: boolean; request: Request; vendorsHref: string; settleHref: string; links: FinanceLinks; canEdit: boolean; people: Person[]
}) {
  const { preview } = useWorkspaceData()
  const comparison = section === 'Vendor Comparison'
  const endpoint = '/weddings/' + wedding.id + '/finance'
  const columns = workbook.tables.find(table => table.name === section)!.columns
  const [finance, setFinance] = useState<Finance>()
  const [editing, setEditing] = useState<RecordRow | 'new'>()
  const [paying, setPaying] = useState<Contract>()
  const [documentVendor, setDocumentVendor] = useState<RecordRow>()
  const [selectedVendor, setSelectedVendor] = useState('')
  // The agency's own list, to pick from when adding a vendor.
  const [agencyVendors, setAgencyVendors] = useState<AgencyVendor[]>([])
  const [picked, setPicked] = useState<AgencyVendor>()
  const [stages, setStages] = useState<StageInput[]>([])
  // Undefined until typed, while the field still shows the saved or quoted price.
  const [typedValue, setTypedValue] = useState<string>()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const { show, category, setFilters, list, toList } = useLinkedFilters(!!finance)
  const { heading, returnTarget, fallback } = useEditorFocus(editing ?? paying ?? documentVendor, busy)

  async function load(signal?: AbortSignal) {
    const data = await request<Finance>(endpoint, undefined, signal)
    if (!signal?.aborted) setFinance(data)
  }

  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch(error => {
      if (!controller.signal.aborted) setError(errorMessage(error))
    })
    return () => controller.abort()
  }, [endpoint, attempt])

  const organization = wedding.organization?.id
  useEffect(() => {
    if (!comparison || !canEdit || !organization) return
    const controller = new AbortController()
    // Without the list, a vendor is typed in as before.
    request<AgencyVendor[]>(agencyVendorsPath(organization), undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setAgencyVendors(items) }).catch(() => {})
    return () => controller.abort()
  }, [comparison, canEdit, organization, request, finance])

  const current = editing === 'new' ? undefined : editing
  const phoneOf = (id?: string) => finance?.vendors.find(vendor => vendor.id === id)?.phone ?? ''
  const chosenVendor = finance?.vendors.find(vendor => vendor.id === selectedVendor)
  const contract = finance?.contracts.find(record => record.id === current?.id)
  const suggestedValue = current?.values[3] || chosenVendor?.values[8] || chosenVendor?.values[2] || ''
  const contractValue = typedValue ?? suggestedValue
  const today = localDay(wedding.timeZone)
  const dueBy = addDays(today, dueSoonDays)
  const records = (comparison ? finance?.vendors : finance?.contracts) ?? []
  const categories = new Map<string, string>()
  for (const record of records) {
    const label = record.values[0].trim()
    const key = categoryKey(label)
    if (label && !categories.has(key)) categories.set(key, label)
  }
  const activeCategory = categories.has(category) ? category : ''
  const activeView = !comparison && Object.hasOwn(views, show) ? show as keyof typeof views : ''
  const inView = new Set(finance?.contracts.filter(item => activeView === 'paid' ? item.paid > 0
    : activeView === 'due' ? item.schedule.some(due => due.left > 0 && due.due !== null && due.due <= dueBy) : item.value > item.paid).map(item => item.id))
  const importedPaid = finance && !comparison ? financeTotals(finance).importedPaid : 0
  const visible = records.filter(row =>
    (!activeCategory || categoryKey(row.values[0]) === activeCategory) && (!activeView || inView.has(row.id)) &&
    [...row.values, comparison ? phoneOf(row.id) : ''].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )

  function edit(record: RecordRow | 'new', trigger: HTMLButtonElement) {
    returnTarget.current = trigger
    setFeedback('')
    setError('')
    setPaying(undefined)
    setDocumentVendor(undefined)
    setEditing(record)
    setPicked(undefined)
    const item = record === 'new' ? undefined : finance?.contracts.find(item => item.id === record.id)
    setSelectedVendor(item?.vendorId ?? '')
    setStages(stageInputs(item?.stages ?? []))
    setTypedValue(undefined)
  }

  async function save(path: string, body: object, message: string) {
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await request(endpoint + '/' + path, body)
      setEditing(undefined)
      setPaying(undefined)
      setFeedback(message)
      try { await load() }
      catch { setFinance(undefined); setError('Saved. Refresh the page to see the latest records.') }
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  function submitRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = columns.map((_, i) => text(form, String(i)))
    const id = current?.id ?? 'new'
    void save((comparison ? 'vendors/' : 'contracts/') + id,
      { values, vendorId: selectedVendor, revision: current?.revision ?? 0,
        ...(comparison ? { phone: text(form, 'phone'), share: form.get('share') === 'on' } : { stages }) },
      comparison ? 'Vendor saved.' : 'Contract saved.')
  }

  function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!paying) return
    const form = new FormData(event.currentTarget)
    void save('payments/' + paying.id, {
      amount: text(form, 'amount'), date: text(form, 'date'), method: text(form, 'method'),
      notes: text(form, 'notes'), paidBy: text(form, 'paidBy'), revision: paying.revision,
    }, 'Payment recorded.')
  }

  const personName = (id: string) => people.find(person => person.id === id)?.name ?? 'Someone removed'

  // Who has paid how much towards one contract, largest first.
  function payerBreakdown(item: Contract) {
    const totals = new Map<string, number>()
    const add = (person: string | null, amount: number) => totals.set(person ?? '', (totals.get(person ?? '') ?? 0) + amount)
    if (item.openingPaid) add(item.openingPaidBy, item.openingPaid)
    for (const payment of item.payments) if (!payment.voided) add(payment.paidBy, payment.amount)
    return [...totals].sort(([, a], [, b]) => b - a)
      .map(([person, amount]) => (person ? personName(person) : 'Payer not recorded') + ' ' + inr(amount))
  }

  function payer(item: Contract, target: string, current: string | null, label: string) {
    if (!canEdit) return <small>{current ? 'Paid by ' + personName(current) : 'Payer not recorded'}</small>
    return <label className="focus-field">Paid by<select aria-label={'Who paid ' + label} value={current ?? ''} disabled={busy || preview}
      onChange={event => void save('payments/' + item.id, { revision: item.revision, assignPayment: target, paidBy: event.target.value },
        'Payer updated.')}>
      <option value="">Not recorded</option>
      {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select></label>
  }

  function recordActions(record: RecordRow) {
    const item = finance?.contracts.find(contract => contract.id === record.id)
    if (!comparison && !canEdit) return null
    return <div className="focus-actions">
      {canEdit && <button className="focus-secondary" disabled={busy || preview} onClick={event => edit(record, event.currentTarget)}
        aria-label={'Edit ' + record.values[1]}><Icon name="edit" />Edit</button>}
      {comparison && <button className="focus-secondary" disabled={busy || preview} onClick={event => {
        returnTarget.current = event.currentTarget
        setEditing(undefined)
        setDocumentVendor(record)
      }}
        aria-label={'Documents for ' + record.values[1]}>Documents</button>}
      {canEdit && item && item.value > item.paid && <button disabled={busy || preview} onClick={event => {
        returnTarget.current = event.currentTarget
        setEditing(undefined); setError(''); setFeedback(''); setPaying(item)
      }}>Record payment</button>}
    </div>
  }

  const shown = (value: string, i: number) => value && (comparison ? [2, 8] : [3, 4, 5]).includes(i) && Number.isFinite(Number(value))
    ? inr(Number(value) * 100) : displayValue(value)
  // Offered while typing; anything else can still be typed.
  const suggestions: Record<number, string[]> = { 5: ['1', '2', '3', '4', '5'], 6: people.map(person => person.name), 7: ['Considering', 'Shortlisted', 'Booked', 'Rejected'] }
  const vendorText = (i: number) => <VoiceField key={i + (i < 2 ? picked?.id ?? '' : '')} label={columns[i]} name={String(i)}
    required={i < 2} multiline={[3, 4, 9].includes(i)} list={suggestions[i] && 'vendor-choices-' + i}
    defaultValue={current?.values[i] ?? (i === 0 ? picked?.category : i === 1 ? picked?.name : undefined)} />
  return <section aria-label={section}>
    <div className="focus-heading">
      <div><h2 className="workspace-section-title" ref={fallback} tabIndex={-1}>{section}</h2><p className="focus-note">{comparison
        ? 'Compare live quotes and keep the latest scope and negotiated price.'
        : 'View vendor contracts, payments and outstanding balances.'}{!canEdit && ' View only.'}</p></div>
      {canEdit && finance && (comparison || finance.vendors.length > 0) && <PageAction><button disabled={busy || preview} onClick={event => edit('new', event.currentTarget)}>
        <Icon name="add" />{comparison ? 'Add vendor' : 'Add contract'}
      </button></PageAction>}
    </div>
    <SavedNotice>{feedback}</SavedNotice>
    <ErrorNotice onRetry={finance ? undefined : retry}>{error}</ErrorNotice>
    {!finance && !error && <LoadingNotice>Loading vendor records…</LoadingNotice>}
    {documentVendor && <VendorDocuments key={documentVendor.id} weddingId={wedding.id} vendorId={documentVendor.id}
      canEdit={canEdit} vendorName={documentVendor.values[1]} headingRef={heading} close={() => setDocumentVendor(undefined)} />}
    {canEdit && finance && !comparison && !finance.vendors.length && <p><a href={vendorsHref}>Add a vendor in Vendor Comparison</a> before creating a contract.</p>}
    {canEdit && editing && <form key={current?.id ?? 'new'} className="focus-card" onSubmit={submitRecord}>
      <h3 ref={heading} tabIndex={-1}>{current ? 'Edit ' + current.values[1] : comparison ? 'Add vendor' : 'Add contract'}</h3>
      <fieldset className="workspace-fields" disabled={busy}>
        {comparison && !current && agencyVendors.length > 0 && <label className="focus-field">Choose from your agency’s vendors
          <select value={picked?.id ?? ''} onChange={event => setPicked(agencyVendors.find(vendor => vendor.id === event.target.value))}>
            <option value="">Someone new</option>
            {agencyVendors.map(vendor => <option key={vendor.id} value={vendor.id}>{vendor.name} · {vendor.category}</option>)}
          </select></label>}
        <div className="focus-form-grid">
          {comparison ? <>
            {Object.entries(suggestions).map(([i, values]) => <datalist id={'vendor-choices-' + i} key={i}>{values.map(value => <option key={value} value={value} />)}</datalist>)}
            {vendorText(1)}
            {vendorText(0)}
            <label className="focus-field">Phone<input key={picked?.id} name="phone" type="tel" maxLength={40} defaultValue={current ? phoneOf(current.id) : picked?.phone} /></label>
            {vendorText(7)}
            {[2, 8].map(i => <label key={i} className="focus-field">{columns[i]} (INR)
              <input name={String(i)} type="number" min="0" step="0.01" defaultValue={current?.values[i]} />
            </label>)}
            {vendorText(3)}
            <details className="guest-more" open={vendorExtras.some(i => current?.values[i])}>
              <summary>More details</summary>
              <div className="focus-form-grid">{vendorExtras.map(vendorText)}</div>
            </details>
          </> : <>
            <label className="focus-field">Vendor
              <select required={!current || !!contract?.vendorId} value={selectedVendor} onChange={event => {
                setSelectedVendor(event.target.value)
                if (!current) setTypedValue(undefined)
              }}>
                <option value="">{current && !contract?.vendorId ? 'Keep imported vendor: ' + current.values[1] : 'Choose a vendor'}</option>
                {finance?.vendors.map(vendor => <option key={vendor.id} value={vendor.id}>{vendor.values[1]} · {vendor.values[0]}</option>)}
              </select>
            </label>
            <label className="focus-field">Contract value (INR)
              <input name="3" type="number" required min={(contract?.paid ?? 0) / 100}
                step="0.01" value={contractValue} onChange={event => setTypedValue(event.target.value)} />
            </label>
            <label className="focus-field">Final due<input name="6" type="date" defaultValue={current?.values[6]} /></label>
            <VoiceField label="Owner" name="7" defaultValue={current?.values[7]} />
            <VoiceField label="Payment mode" name="8" defaultValue={current?.values[8]} />
            <VoiceField label="Notes" name="9" multiline defaultValue={current?.values[9]} />
          </>}
        </div>
        {comparison && organization && !picked && <label className="vendor-share"><input key={current?.id ?? 'new'} type="checkbox" name="share" defaultChecked={!current} /> Also add to your agency’s vendor list. The name, category and phone are shared with your team, never the prices.</label>}
        {!comparison && <StageFields stages={stages} value={contractValue} onChange={setStages} />}
        <VoiceNotice />
        <div className="focus-actions"><button disabled={!comparison && stagesExceed(stages, contractValue)}><Icon name="check" />{busy ? 'Saving…' : comparison ? 'Save vendor' : 'Save contract'}</button>
          <button type="button" className="focus-secondary" onClick={() => setEditing(undefined)}>Cancel</button></div>
      </fieldset>
    </form>}
    {canEdit && paying && <form key={paying.id} className="focus-card" onSubmit={submitPayment}>
      <h3 ref={heading} tabIndex={-1}>Record payment for {paying.values[1]}</h3>
      <p>{inr(paying.value - paying.paid)} remaining</p>
      <fieldset className="workspace-fields" disabled={busy}>
        <div className="focus-form-grid">
          <label className="focus-field">Amount (INR)<input name="amount" type="number" required min="0.01" max={(paying.value - paying.paid) / 100} step="0.01"
            defaultValue={paying.stages.length ? (paying.schedule.find(due => due.left > 0)?.left ?? 0) / 100 || undefined : undefined} /></label>
          <label className="focus-field">Payment date<input name="date" type="date" required defaultValue={localDay(wedding.timeZone)} /></label>
          <label className="focus-field">Paid by<select name="paidBy" required
            defaultValue={people.some(person => person.id === wedding.personId) ? wedding.personId : ''}>
            <option value="">Choose who paid</option>
            {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <VoiceField label="Payment method" name="method" maxLength={120} />
          <VoiceField label="Payment notes" name="notes" multiline />
        </div>
        <VoiceNotice />
        <div className="focus-actions"><button><Icon name="check" />{busy ? 'Saving…' : 'Save payment'}</button>
          <button type="button" className="focus-secondary" onClick={() => setPaying(undefined)}>Cancel</button></div>
      </fieldset>
    </form>}
    {finance && <>
      {!comparison && <FinanceTotals finance={finance} links={links} onOpen={() => { setQuery(''); toList() }} />}
      <div className="focus-filters finance-list" ref={list} tabIndex={-1} role="group" aria-label={comparison ? 'Vendors' : 'Contracts'}>
        <VoiceField label="Search vendors" value={query} onValueChange={setQuery} search />
        {(comparison || categories.size > 0) && <label className="focus-field">Filter by category
          <select value={activeCategory} onChange={event => setFilters({ category: event.target.value })}>
            <option value="">All categories</option>
            {[...categories].sort(([, a], [, b]) => a.localeCompare(b)).map(([key, label]) =>
              <option key={key} value={key}>{label}</option>)}
          </select>
        </label>}
        {!comparison && <label className="focus-field">Show
          <select value={activeView} onChange={event => setFilters({ show: event.target.value })}>
            <option value="">All contracts</option>
            {Object.entries(views).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        {!!visible.length && <PrintSection title={section} columns={columns} records={visible.map(record => record.values.map(shown))}
          filters={[activeCategory && 'Category: ' + categories.get(activeCategory), activeView && 'Show: ' + views[activeView]].filter(Boolean).join(' · ') || undefined} weddingName={wedding.name} />}
        <div className="filter-summary">
          <p role="status">{visible.length} of {records.length} {comparison ? 'vendors' : 'contracts'}</p>
          <button className="focus-secondary" disabled={!query && !activeCategory && !activeView} onClick={() => { setQuery(''); setFilters({ show: '', category: '' }) }}>
            Clear filters
          </button>
        </div>
      </div>
      {importedPaid > 0 && !activeCategory && (!activeView || activeView === 'paid') && <p className="focus-note">{inr(importedPaid)} of the paid total was imported for categories without a contract,
        so it isn’t in this list. <a href={withQuery(links.budget, 'show', 'imported')}>See those categories</a></p>}
      {!visible.length && <EmptyNotice>{records.length ? 'No records match these filters.' : comparison ? 'No vendors yet.' : 'No contracts yet.'}</EmptyNotice>}
      {workbookView && !!visible.length && <div className="table-scroll" tabIndex={0} role="region" aria-label={section + ' table'}>
        <table className="imported-records"><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}{(comparison || canEdit) && <th>Actions</th>}</tr></thead>
          <tbody>{visible.map(record => <tr key={record.id}>{record.values.map((value, i) => <td key={i}>{shown(value, i)}{comparison && i === 1 && phoneOf(record.id) && <><br /><VendorPhone name={record.values[1]} phone={phoneOf(record.id)} /></>}</td>)}
            {(comparison || canEdit) && <td>{recordActions(record)}</td>}</tr>)}</tbody></table>
      </div>}
      {!workbookView && <div className="focus-record-grid">{visible.map(record => <article className="focus-card" key={record.id}>
        <div className="focus-heading"><h3>{record.values[1]}</h3><span className="focus-chip">{record.values[0]}</span></div>
        <dl className="focus-record-details">{record.values.map((value, i) => i > 1 && value && <div key={i}>
          <dt>{columns[i]}</dt><dd>{shown(value, i)}</dd>
        </div>)}</dl>
        {comparison && <p><VendorPhone name={record.values[1]} phone={phoneOf(record.id)} /></p>}
        {!comparison && finance.contracts.filter(item => item.id === record.id).map(item =>
          <NextDue key={item.id} schedule={item.schedule} staged={item.stages.length > 0} today={today} />)}
        {recordActions(record)}
      </article>)}</div>}
      {!comparison && finance.contracts.filter(item => visible.includes(item)).map(item => <details className="focus-card" key={item.id}>
        <summary>Payment history · {item.values[1]}</summary>
        {item.stages.length > 0 && <PaymentSchedule schedule={item.schedule} today={today} />}
        {item.paid > 0 && <p>{[...payerBreakdown(item), inr(item.value - item.paid) + ' left'].join(' · ')} · <a href={settleHref}>Who owes whom</a></p>}
        {!!item.openingPaid && <div className="focus-item">
          <span><strong>Imported opening balance · {inr(item.openingPaid)}</strong></span>
          {payer(item, 'opening', item.openingPaidBy, 'the imported opening balance')}
        </div>}
        {item.payments.length === 0 && <p>No individual payments recorded.</p>}
        {item.payments.map(payment => <div key={payment.id} className="focus-item">
          <span><strong>{inr(payment.amount)} · {displayDay(payment.date)}{payment.voided && ' · Voided'}</strong>
            <small>{[payment.method, payment.notes].filter(Boolean).join(' · ')}</small>
            {payment.voided && payment.paidBy && <small>Paid by {personName(payment.paidBy)}</small>}</span>
          {!payment.voided && payer(item, payment.id, payment.paidBy, inr(payment.amount) + ' on ' + displayDay(payment.date))}
          {canEdit && !payment.voided && <button className="focus-secondary" disabled={busy || preview} onClick={() => {
            if (window.confirm('Void this payment? It will remain visible in payment history.')) {
              void save('payments/' + item.id, { revision: item.revision, voidPayment: payment.id }, 'Payment voided.')
            }
          }}>Void payment</button>}
        </div>)}
      </details>)}
    </>}
  </section>
}
