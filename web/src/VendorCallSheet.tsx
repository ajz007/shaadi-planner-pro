import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { arrivesDayBefore } from './callSheetDay'
import { whatsappDigits } from './GuestSearch'
import { ErrorNotice } from './Notices'
import { whatsappShare } from './WorkspaceGuestPage'
import { functionLocalTime } from './WorkspacePlanning'
import type { Plan } from './Workspace'
import type { VendorContact } from './VendorContacts'
import { Icon } from './Icons'

export type CallSheet = {
  vendorId: string; functions: { id: string; arrive: string }[]; contactName: string; contactPhone: string; notes: string; url: string; revision: number
}

const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'

// A shared sheet, one tap from the vendor's WhatsApp.
export function CallSheetActions({ vendor, sheet, wedding, busy, onEdit }: {
  vendor: VendorContact; sheet?: CallSheet; wedding: string; busy: boolean; onEdit: () => void
}) {
  const [copied, setCopied] = useState('')
  if (!sheet?.url) return <div className="focus-actions">
    <button type="button" className="focus-secondary" disabled={busy} onClick={onEdit} aria-label={(sheet ? 'Share the call sheet again for ' : 'Make a call sheet for ') + vendor.name}>
      {sheet ? 'Share call sheet again' : 'Make call sheet'}</button></div>
  const text = 'Hello ' + vendor.name + ', here is your call sheet for ' + wedding + ': where to be, when, and who to call on the day.'
  return <>
    <p>Call sheet ready</p>
    <div className="focus-actions">
      <a className="package-button" href={whatsappShare(text, sheet.url, whatsappDigits(vendor.phone))} target="_blank" rel="noreferrer" aria-label={'Send the call sheet to ' + vendor.name + ' on WhatsApp'}>Send on WhatsApp</a>
      <a className="focus-secondary" href={sheet.url} target="_blank" rel="noreferrer" aria-label={'View the call sheet for ' + vendor.name}>View</a>
      <button type="button" className="focus-secondary" aria-label={'Copy the call sheet link for ' + vendor.name}
        onClick={() => void navigator.clipboard.writeText(sheet.url).then(() => setCopied('Link copied.'), () => setCopied('Could not copy. Open the sheet with View and share its address.'))}>Copy link</button>
      <button type="button" className="focus-secondary" disabled={busy} onClick={onEdit} aria-label={'Edit the call sheet for ' + vendor.name}>Edit</button>
    </div>
    {copied && <p role="status">{copied}</p>}
  </>
}

export function CallSheetForm({ vendor, sheet, previous, functions, timeZone, dayAndTime, onSave, onStop, onClose }: {
  vendor: VendorContact; sheet?: CallSheet
  // The sheet saved last for this wedding: its contact is usually the same person.
  previous?: CallSheet
  functions: Plan['functions']; timeZone: string; dayAndTime: (startsAt: string) => string
  onSave: (body: object) => Promise<void>; onStop: () => Promise<void>; onClose: () => void
}) {
  const [chosen, setChosen] = useState(() => new Map(sheet?.functions.map(fn => [fn.id, fn.arrive])))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  async function run(work: () => Promise<void>) {
    setBusy(true); setError('')
    try { await work() } catch (failure) { setError(message(failure)); setBusy(false) }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const get = (name: string) => String(data.get(name) ?? '').trim()
    void run(() => onSave({ functions: functions.filter(fn => chosen.has(fn.id)).map(fn => ({ id: fn.id, arrive: chosen.get(fn.id) })),
      contactName: get('contactName'), contactPhone: get('contactPhone'), notes: get('notes'), revision: sheet?.revision ?? 0 }))
  }
  const contact = sheet ?? previous
  return <form className="call-sheet-form" onSubmit={submit}>
    <h3 ref={heading} tabIndex={-1}>Call sheet for {vendor.name}</h3>
    <fieldset className="workspace-fields" disabled={busy}>
      <fieldset className="call-sheet-functions"><legend>Where they work</legend>
        {functions.length === 0 && <p>Add functions first, and they can be chosen here.</p>}
        {functions.map(fn => <div key={fn.id}>
          <label><input type="checkbox" checked={chosen.has(fn.id)} onChange={event => setChosen(current => {
            const next = new Map(current)
            if (event.target.checked) next.set(fn.id, ''); else next.delete(fn.id)
            return next
          })} /> <span>{fn.name}<small>{dayAndTime(fn.startsAt)}{fn.familyOnly && ' · Family only'}</small></span></label>
          {chosen.has(fn.id) && <label className="focus-field">Arrive by<input type="time" aria-label={'Arrive by, for ' + fn.name} value={chosen.get(fn.id)}
            onChange={event => setChosen(current => new Map(current).set(fn.id, event.target.value))} />
            {arrivesDayBefore(functionLocalTime(fn.startsAt, timeZone).split('T')[1], chosen.get(fn.id) ?? '') && <small>The evening before</small>}</label>}
        </div>)}
      </fieldset>
      <label className="focus-field">Who they call on the day<input name="contactName" maxLength={120} defaultValue={contact?.contactName} /></label>
      <label className="focus-field">Their phone<input name="contactPhone" type="tel" maxLength={40} defaultValue={contact?.contactPhone} /></label>
      <label className="focus-field">Notes for this vendor<textarea name="notes" rows={3} maxLength={1000} placeholder="Which gate to use, parking, power, meals" defaultValue={sheet?.notes} /></label>
      <p className="focus-note">Wedding Timeline activities with “{vendor.name}” as the vendor are added by themselves. Anyone with the link can see the sheet. It never shows prices, guests or other vendors, and later changes to the plan show on it.</p>
      <ErrorNotice>{error}</ErrorNotice>
      <div className="focus-actions"><button><Icon name="check" />{busy ? 'Saving…' : sheet?.url ? 'Save call sheet' : 'Save and get link'}</button>
        <button type="button" className="focus-secondary" onClick={onClose}>Cancel</button>
        {sheet?.url && <button type="button" className="focus-secondary" onClick={() => void run(onStop)}>Stop sharing</button>}</div>
    </fieldset>
  </form>
}
