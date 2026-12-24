import { useEffect, useState } from 'react'
import { whatsappDigits } from './GuestSearch'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { CallLink } from './PickupCard'
import type { Plan } from './Workspace'
import { useWorkspaceData } from './WorkspaceData'
import { CallSheetActions, CallSheetForm } from './VendorCallSheet'
import type { CallSheet } from './VendorCallSheet'
import './call-sheet-form.css'

export type VendorContact = { id: string; category: string; name: string; phone: string; booked: boolean }

// Call and WhatsApp for one vendor. WhatsApp needs a number whose country is clear.
export function VendorPhone({ name, phone }: { name: string; phone: string }) {
  const digits = whatsappDigits(phone)
  if (!phone) return <small>No number saved</small>
  return <span className="vendor-phone"><CallLink name={name} phone={phone} />
    {digits && <> · <a href={'https://wa.me/' + digits} target="_blank" rel="noreferrer" aria-label={'WhatsApp ' + name}>WhatsApp</a></>}</span>
}

// Who the vendors are, how to reach them and what each was told, without prices, so agency staff who can't see the wedding's money use it too.
export function VendorContacts({ wedding, functions, vendorsHref }: { wedding: Plan['wedding']; functions: Plan['functions']; vendorsHref: string }) {
  const path = '/weddings/' + wedding.id
  const { request } = useWorkspaceData()
  const [vendors, setVendors] = useState<VendorContact[]>()
  const [sheets, setSheets] = useState<CallSheet[]>([])
  const [editing, setEditing] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([request<VendorContact[]>(path + '/vendor-contacts', undefined, controller.signal), request<CallSheet[]>(path + '/call-sheets', undefined, controller.signal)])
      .then(([items, made]) => { if (!controller.signal.aborted) { setVendors(items); setSheets(made) } })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load the vendors.') })
    return () => controller.abort()
  }, [path, request, attempt])
  const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: wedding.timeZone })
  // The vendor's card shows the outcome, so the lists are read again before the form closes.
  async function change(address: string, body: object, done: string) {
    setSaved('')
    await request(path + '/call-sheets/' + address, body)
    try { setSheets(await request<CallSheet[]>(path + '/call-sheets')) } catch { setError('Saved, but the latest could not be loaded.') }
    setEditing(''); setSaved(done)
  }
  const query = search.trim().toLowerCase()
  const shown = (vendors ?? []).filter(vendor => [vendor.category, vendor.name, vendor.phone].join(' ').toLowerCase().includes(query))
  return <section aria-label="Vendor contacts">
    <p className="focus-note">Who the vendors are and how to reach them. Send each one a call sheet: a page of their own with where to be, when, and who to call on the day. No prices are shown here or there.</p>
    <ErrorNotice onRetry={() => { setError(''); setAttempt(count => count + 1) }}>{error}</ErrorNotice>
    <SavedNotice>{saved}</SavedNotice>
    {!vendors && !error && <LoadingNotice>Loading vendors…</LoadingNotice>}
    {vendors && (vendors.length === 0 ? <EmptyNotice>No vendors have been added to this wedding yet.{vendorsHref && <> <a href={vendorsHref}>Add a vendor</a>.</>}</EmptyNotice> : <>
      <label className="focus-field">Find a vendor<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <p role="status">{shown.length} of {vendors.length} vendors</p>
      <div className="focus-record-grid">{shown.map(vendor => <article className="focus-card" key={vendor.id}>
        <div className="focus-heading"><h3>{vendor.name}</h3><span className="focus-chip">{vendor.category}</span></div>
        <p><VendorPhone name={vendor.name} phone={vendor.phone} /></p>
        <p>{vendor.booked ? 'Contract added' : 'No contract yet'}</p>
        {editing === vendor.id ? <CallSheetForm vendor={vendor} sheet={sheets.find(sheet => sheet.vendorId === vendor.id)} previous={sheets[0]} functions={functions} timeZone={wedding.timeZone}
          dayAndTime={startsAt => when.format(new Date(startsAt))} onClose={() => setEditing('')}
          onSave={body => change(vendor.id, body, 'Call sheet saved for ' + vendor.name + '. It is ready to send.')}
          onStop={() => change(vendor.id + '/stop', {}, 'The call sheet link for ' + vendor.name + ' no longer opens.')} />
          : <CallSheetActions vendor={vendor} sheet={sheets.find(sheet => sheet.vendorId === vendor.id)} wedding={wedding.name} busy={!!editing} onEdit={() => { setSaved(''); setEditing(vendor.id) }} />}
      </article>)}</div>
    </>)}
  </section>
}
