import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { VendorPhone } from './VendorContacts'
import { useEditorFocus } from './useEditorFocus'
import { useWorkspaceData } from './WorkspaceData'
import { Icon } from './Icons'

export type AgencyVendor = { id: string; category: string; name: string; phone: string; notes: string; revision: number }
export const agencyVendorsPath = (organization: string) => '/professional/organizations/' + encodeURIComponent(organization) + '/vendors'

// The vendors an agency reuses across its weddings. The whole team reads and edits it, so it has no prices.
export function ProfessionalVendors({ organizationId, owner }: { organizationId: string; owner: boolean }) {
  const { request: workspaceRequest } = useWorkspaceData()
  const path = agencyVendorsPath(organizationId)
  const [vendors, setVendors] = useState<AgencyVendor[]>()
  const [editing, setEditing] = useState<AgencyVendor | 'new'>()
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [attempt, setAttempt] = useState(0)
  const { heading, returnTarget, fallback } = useEditorFocus(editing, busy)
  useEffect(() => {
    const controller = new AbortController()
    workspaceRequest<AgencyVendor[]>(path, undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setVendors(items) })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load the vendors.') })
    return () => controller.abort()
  }, [path, attempt])

  async function change(url: string, body: object, message: string) {
    setBusy(true); setError(''); setSaved('')
    try {
      await workspaceRequest(path + '/' + url, body)
      setEditing(undefined)
      setSaved(message)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The change could not be saved.')
    }
    setBusy(false)
    // Also after a refusal: a colleague may have changed the same vendor.
    setAttempt(count => count + 1)
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const current = editing === 'new' ? undefined : vendors?.find(vendor => vendor.id === editing?.id)
    void change(current?.id ?? 'new', { ...Object.fromEntries(form), revision: current?.revision ?? 0 }, 'Vendor saved.')
  }
  const current = editing === 'new' ? undefined : editing
  const query = search.trim().toLowerCase()
  const shown = (vendors ?? []).filter(vendor => [vendor.category, vendor.name, vendor.phone, vendor.notes].join(' ').toLowerCase().includes(query))
  return <section className="focus-card professional-vendors">
    <div className="professional-projects-header">
      <div><h2 ref={fallback} tabIndex={-1}>Agency vendors</h2><p>Vendors you work with often, ready to add to any wedding. Your whole team can see this list.</p></div>
      {vendors && !editing && <button type="button" disabled={busy} onClick={event => { returnTarget.current = event.currentTarget; setSaved(''); setError(''); setEditing('new') }}><Icon name="add" />Add vendor</button>}
    </div>
    <SavedNotice>{saved}</SavedNotice>
    <ErrorNotice onRetry={vendors ? undefined : () => { setError(''); setAttempt(count => count + 1) }}>{error}</ErrorNotice>
    {!vendors && !error && <LoadingNotice>Loading vendors…</LoadingNotice>}
    {editing && <form key={current?.id ?? 'new'} onSubmit={save}>
      <h3 ref={heading} tabIndex={-1}>{current ? 'Edit ' + current.name : 'Add vendor'}</h3>
      <fieldset className="workspace-fields" disabled={busy}>
        <div className="focus-form-grid">
          <label className="focus-field">Vendor<input name="name" required maxLength={120} defaultValue={current?.name} /></label>
          <label className="focus-field">Category<input name="category" required maxLength={120} defaultValue={current?.category} placeholder="Catering, decor, photography…" /></label>
          <label className="focus-field">Phone<input name="phone" type="tel" maxLength={40} defaultValue={current?.phone} /></label>
          <label className="focus-field">Notes for your team<textarea name="notes" maxLength={500} defaultValue={current?.notes} /></label>
        </div>
        <div className="focus-actions"><button><Icon name="check" />{busy ? 'Saving…' : 'Save vendor'}</button>
          <button type="button" className="focus-secondary" onClick={() => setEditing(undefined)}>Cancel</button></div>
      </fieldset>
    </form>}
    {vendors && (vendors.length === 0 ? <EmptyNotice>No vendors yet. Add them here, or tick “Also add to your agency’s vendor list” when you add a vendor to a wedding.</EmptyNotice> : <>
      <label className="focus-field">Find a vendor<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, category or number" /></label>
      <p role="status">{shown.length} of {vendors.length} vendors</p>
      <ul className="professional-project-list">{shown.map(vendor => <li className="professional-project-item professional-deadline" key={vendor.id}>
        <div><strong>{vendor.name}</strong><p>{vendor.category} · <VendorPhone name={vendor.name} phone={vendor.phone} /></p>{vendor.notes && <p>{vendor.notes}</p>}</div>
        <div className="focus-actions">
          <button type="button" className="focus-secondary" disabled={busy} aria-label={'Edit ' + vendor.name}
            onClick={event => { returnTarget.current = event.currentTarget; setSaved(''); setError(''); setEditing(vendor) }}><Icon name="edit" />Edit</button>
          {owner && <button type="button" className="focus-secondary" disabled={busy} aria-label={'Remove ' + vendor.name} onClick={() => {
            if (window.confirm('Remove ' + vendor.name + ' from your agency’s list? Weddings that already have this vendor keep it.'))
              void change(vendor.id + '/remove', { revision: vendor.revision }, 'Vendor removed.')
          }}>Remove</button>}
        </div>
      </li>)}</ul>
    </>)}
  </section>
}
