import { useEffect, useState } from 'react'
import { whatsappDigits } from './GuestSearch'
import { EmptyNotice, ErrorNotice, LoadingNotice } from './Notices'
import { CallLink } from './PickupCard'
import { useWorkspaceData } from './WorkspaceData'

export type VendorContact = { id: string; category: string; name: string; phone: string; booked: boolean }

// Call and WhatsApp for one vendor. WhatsApp needs a number whose country is clear.
export function VendorPhone({ name, phone }: { name: string; phone: string }) {
  const digits = whatsappDigits(phone)
  if (!phone) return <small>No number saved</small>
  return <span className="vendor-phone"><CallLink name={name} phone={phone} />
    {digits && <> · <a href={'https://wa.me/' + digits} target="_blank" rel="noreferrer" aria-label={'WhatsApp ' + name}>WhatsApp</a></>}</span>
}

// Vendors for agency staff who can't see the wedding's money: who they are and how to reach them, without prices.
export function VendorContacts({ weddingId }: { weddingId: string }) {
  const { request } = useWorkspaceData()
  const [vendors, setVendors] = useState<VendorContact[]>()
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    request<VendorContact[]>('/weddings/' + weddingId + '/vendor-contacts', undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setVendors(items) })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load the vendors.') })
    return () => controller.abort()
  }, [weddingId, request, attempt])
  const query = search.trim().toLowerCase()
  const shown = (vendors ?? []).filter(vendor => [vendor.category, vendor.name, vendor.phone].join(' ').toLowerCase().includes(query))
  return <section aria-label="Vendor contacts">
    <p className="focus-note">Who the vendors are and how to reach them. Prices and payments are kept to people with finance access.</p>
    <ErrorNotice onRetry={() => { setError(''); setAttempt(count => count + 1) }}>{error}</ErrorNotice>
    {!vendors && !error && <LoadingNotice>Loading vendors…</LoadingNotice>}
    {vendors && (vendors.length === 0 ? <EmptyNotice>No vendors have been added to this wedding yet.</EmptyNotice> : <>
      <label className="focus-field">Find a vendor<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <p role="status">{shown.length} of {vendors.length} vendors</p>
      <div className="focus-record-grid">{shown.map(vendor => <article className="focus-card" key={vendor.id}>
        <div className="focus-heading"><h3>{vendor.name}</h3><span className="focus-chip">{vendor.category}</span></div>
        <p><VendorPhone name={vendor.name} phone={vendor.phone} /></p>
        <p>{vendor.booked ? 'Contract added' : 'No contract yet'}</p>
      </article>)}</div>
    </>)}
  </section>
}
