import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PlanningSection } from './FocusPages'
import { Icon } from './Icons'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { VendorPhone } from './VendorContacts'
import { PageAction } from './WeddingHeader'
import type { Plan } from './Workspace'
import { useWorkspaceData } from './WorkspaceData'
import { useEditorFocus } from './useEditorFocus'

type Detail = { id: string; values: string[]; revision: number }
// Each field names the workbook column it fills. more: kept under "More details" in the form.
type Field = { column: number; label: string; kind?: 'date' | 'amount' | 'quantity' | 'phone' | 'notes'; required?: boolean
  choices?: string[]; suggest?: 'people' | 'functions'; more?: boolean }
type Page = { key: string; noun: string; empty: string; columns: string[]; name: number; fields: Field[] }

export const detailPages: Record<string, Page> = {
  'Outfits & Jewellery': {
    key: 'outfits', noun: 'outfit', empty: 'No outfits yet. Add who is wearing what, and when it needs to be ready.', name: 2,
    columns: ['Person', 'Function', 'Outfit', 'Source', 'Jewellery/Accessories', 'Status', 'Due Date', 'Budget', 'Owner', 'Notes'],
    fields: [
      { column: 0, label: 'Who is wearing it', suggest: 'people' }, { column: 1, label: 'Function', suggest: 'functions' },
      { column: 2, label: 'Outfit', required: true }, { column: 4, label: 'Jewellery and accessories' },
      { column: 5, label: 'Status', choices: ['Not Started', 'Ordered', 'Fitting', 'Ready'] }, { column: 6, label: 'Ready by', kind: 'date' },
      { column: 3, label: 'Shop or designer', more: true }, { column: 7, label: 'Budget (₹)', kind: 'amount', more: true },
      { column: 8, label: 'Who is looking after it', suggest: 'people', more: true }, { column: 9, label: 'Notes', kind: 'notes', more: true },
    ],
  },
  Gifts: {
    key: 'gifts', noun: 'gift', empty: 'No gifts yet. Add gifts to buy or give, and the ones you receive.', name: 2,
    columns: ['Type', 'For/From', 'Gift', 'Qty', 'Unit Cost', 'Total (Auto)', 'Owner', 'Status', 'Due Date', 'Notes'],
    fields: [
      { column: 0, label: 'Type', choices: ['To Buy', 'To Give', 'Received'] }, { column: 1, label: 'For or from' },
      { column: 2, label: 'Gift', required: true }, { column: 7, label: 'Status', choices: ['Planning', 'Purchased', 'Given', 'Recorded'] },
      { column: 3, label: 'Quantity', kind: 'quantity' }, { column: 4, label: 'Cost or value of each (₹)', kind: 'amount' },
      { column: 8, label: 'Date', kind: 'date', more: true }, { column: 6, label: 'Who is looking after it', suggest: 'people', more: true },
      { column: 9, label: 'Notes', kind: 'notes', more: true },
    ],
  },
  'Emergency Contacts': {
    key: 'contacts', noun: 'contact', empty: 'No contacts yet. Add the numbers someone may need in a hurry, such as the venue manager, a doctor or the family lead.', name: 1,
    columns: ['Type', 'Name', 'Phone', 'Role/Service', 'Backup Phone', 'Location', 'Availability', 'Notes'],
    fields: [
      { column: 1, label: 'Name', required: true }, { column: 0, label: 'Type', choices: ['Family', 'Venue', 'Medical', 'Transport', 'Vendor', 'Other'] },
      { column: 2, label: 'Phone', kind: 'phone' }, { column: 3, label: 'What they help with' },
      { column: 4, label: 'Backup phone', kind: 'phone', more: true }, { column: 6, label: 'When to call', more: true },
      { column: 5, label: 'Location', more: true }, { column: 7, label: 'Notes', kind: 'notes', more: true },
    ],
  },
}

const message = (failure: unknown, fallback: string) => failure instanceof Error ? failure.message : fallback
// Excel keeps some amounts as 4.5999999999999996.
const typed = (value: string) => value && Number.isFinite(Number(value)) ? String(Math.round(Number(value) * 100) / 100) : value

function DetailField({ field, value, listId, preset, imported }: { field: Field; value: string; listId: string; preset: string; imported: boolean }) {
  const name = String(field.column)
  // A value from the workbook that this form wouldn't take may stay while the rest is changed.
  const pattern = field.kind === 'amount' ? '[0-9]{1,10}([.][0-9]{1,2})?' : '[0-9]{1,6}'
  const usual = !value || new RegExp('^' + pattern + '$').test(typed(value))
  if (field.choices) {
    // A word from the workbook that isn't one of ours stays as it is until someone changes it.
    const choices = value && !field.choices.includes(value) ? [value, ...field.choices] : field.choices
    return <label className="focus-field">{field.label}<select name={name} defaultValue={value || preset}>
      <option value="">Not set</option>{choices.map(choice => <option key={choice}>{choice}</option>)}</select></label>
  }
  if (field.kind === 'notes') return <label className="focus-field">{field.label}<textarea name={name} maxLength={2000} defaultValue={value} /></label>
  if (field.kind === 'date') return <label className="focus-field">{field.label}<input name={name} type="date" defaultValue={value} /></label>
  if (field.kind === 'amount' || field.kind === 'quantity') return <label className="focus-field">{field.label}<input name={name} inputMode={field.kind === 'amount' ? 'decimal' : 'numeric'}
    pattern={usual ? pattern : undefined} title={field.kind === 'amount' ? 'Numbers only, such as 1200 or 1200.50' : 'A whole number'}
    defaultValue={typed(value)} /></label>
  return <label className="focus-field">{field.label}<input name={name} type={field.kind === 'phone' ? 'tel' : 'text'} maxLength={240}
    required={field.required && !(imported && !value)} defaultValue={value} list={field.suggest && listId + field.suggest} /></label>
}

/** Outfits, gifts and contacts: the same list as before, with add, edit and remove. */
export function WorkspaceDetails({ section, title, plan, workbookView, hrefFor }: {
  section: string; title: string; plan: Pick<Plan, 'wedding' | 'people' | 'functions'>; workbookView: boolean; hrefFor: (page: string) => string
}) {
  const page = detailPages[section]
  const { request, preview } = useWorkspaceData()
  const path = '/weddings/' + plan.wedding.id + '/details/' + page.key
  const [details, setDetails] = useState<Detail[]>()
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const { heading, returnTarget, fallback } = useEditorFocus(selected, busy)
  useEffect(() => {
    const controller = new AbortController()
    setLoadError('')
    request<Detail[]>(path, undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setDetails(items) })
      .catch(failure => { if (!controller.signal.aborted) setLoadError(message(failure, 'Could not load this page.')) })
    return () => controller.abort()
  }, [path, request, attempt])

  const current = details?.find(detail => detail.id === selected)
  const open = (id: string, button: HTMLElement) => { returnTarget.current = button; setSelected(id); setError(''); setSaved('') }
  async function change(body: object, done: string) {
    setBusy(true); setError(''); setSaved('')
    try {
      await request(path + '/' + selected, body)
      setSelected('')
      setSaved(done)
      try { setDetails(await request<Detail[]>(path)) } catch { setLoadError('Saved, but the latest list could not be loaded.') }
    } catch (failure) {
      setError(message(failure, 'Could not save the ' + page.noun + '.'))
    } finally { setBusy(false) }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = page.columns.map((_, column) => {
      const stored = current?.values[column] ?? ''
      const entered = form.has(String(column)) ? String(form.get(String(column))).trim() : stored
      // An amount is shown rounded; left alone, it goes back as it was stored.
      const rounded = page.fields.some(item => item.column === column && (item.kind === 'amount' || item.kind === 'quantity'))
      return rounded && entered === typed(stored) ? stored : entered
    })
    void change({ values, revision: current?.revision ?? 0 }, (values[page.name] || 'The ' + page.noun) + ' saved.')
  }
  function remove() {
    if (current && window.confirm('Remove ' + (current.values[page.name] || 'this ' + page.noun) + '?')) void change({ remove: true, revision: current.revision }, (current.values[page.name] || 'The ' + page.noun) + ' removed.')
  }

  const listId = 'detail-' + page.key + '-'
  const field = (item: Field) => <DetailField key={item.column} field={item} value={current?.values[item.column] ?? ''} listId={listId} imported={!!current}
    preset={selected === 'new' && item.label === 'Status' ? item.choices?.[0] ?? '' : ''} />
  const more = page.fields.filter(item => item.more)
  const editing = selected === 'new' || !!current
  return <div className="wedding-details">
    <PageAction><button disabled={busy || preview || !details} onClick={event => open('new', event.currentTarget)}><Icon name="add" />Add {page.noun}</button></PageAction>
    <h2 className="focus-sr-only" ref={fallback} tabIndex={-1}>{title}</h2>
    <SavedNotice>{saved}</SavedNotice>
    <ErrorNotice>{error}</ErrorNotice>
    <ErrorNotice onRetry={() => setAttempt(count => count + 1)}>{loadError}</ErrorNotice>
    {editing && <form className="focus-card" key={selected} onSubmit={submit}>
      <h2 ref={heading} tabIndex={-1}>{current ? 'Edit ' : 'New '}{page.noun}</h2>
      <fieldset className="workspace-fields" disabled={busy}>
        <div className="focus-form-grid">
          {page.fields.filter(item => !item.more).map(field)}
          <details className="guest-more" open={more.some(item => current?.values[item.column])}><summary>More details</summary>
            <div className="focus-form-grid">{more.map(field)}</div></details>
        </div>
        <datalist id={listId + 'people'}>{plan.people.map(person => <option key={person.id} value={person.name} />)}</datalist>
        <datalist id={listId + 'functions'}>{plan.functions.map(event => <option key={event.id} value={event.name} />)}</datalist>
        <div className="focus-actions">
          <button><Icon name="check" />{busy ? 'Saving…' : 'Save ' + page.noun}</button>
          <button type="button" className="focus-secondary" onClick={() => setSelected('')}>Cancel</button>
          {current && <button type="button" className="focus-secondary" onClick={remove}>Remove {page.noun}</button>}
        </div>
      </fieldset>
    </form>}
    {!details ? !loadError && <LoadingNotice>Loading {title.toLowerCase()}…</LoadingNotice>
      : details.length === 0 ? !editing && <EmptyNotice>{page.empty}</EmptyNotice>
      : <PlanningSection section={section} table={{ columns: page.columns, rows: details.map(detail => detail.values) }} weddingName={plan.wedding.name}
        hrefFor={hrefFor} workbookView={workbookView} rowActions={index => {
          const { id, values } = details[index]
          return <>
            {page.key === 'contacts' && !workbookView && [values[2], values[4]].filter(phone => /\d/.test(phone)).map(phone => <VendorPhone key={phone} name={values[1]} phone={phone} />)}
            <button type="button" className="focus-secondary" disabled={busy || preview} onClick={event => open(id, event.currentTarget)}>
              <Icon name="edit" />Edit<span className="focus-sr-only"> {values[page.name]}</span></button>
          </>
        }} />}
  </div>
}
