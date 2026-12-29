import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { VendorPhone } from './VendorContacts'

// A saved number with call and WhatsApp links. The owner adds, changes or clears it in place.
export function ProfessionalPhone({ name, phone = '', path, busy, mutate }: {
  name: string; phone?: string; path: string; busy: boolean
  mutate: (action: () => Promise<void>, message: string) => Promise<void>
}) {
  const { request } = useWorkspaceData()
  const [draft, setDraft] = useState<string>()
  const field = useId()
  function save(event: FormEvent) {
    event.preventDefault()
    void mutate(async () => {
      await request(path, { phone: draft })
      setDraft(undefined)
    }, draft?.trim() ? 'Phone number saved.' : 'Phone number removed.')
  }
  if (draft === undefined) return <div className="professional-phone">
    {phone && <VendorPhone name={name} phone={phone} />}
    <button type="button" className="focus-secondary" disabled={busy} aria-label={(phone ? 'Change phone number for ' : 'Add phone number for ') + name}
      onClick={() => setDraft(phone)}>{phone ? 'Change' : 'Add phone'}</button>
  </div>
  return <form className="professional-phone" onSubmit={save}>
    <label className="focus-field" htmlFor={field}>Phone for {name}<input id={field} type="tel" autoFocus maxLength={40} disabled={busy} value={draft} placeholder="+91 98XXX XXXXX"
      onChange={event => setDraft(event.target.value)} /></label>
    <button disabled={busy || draft.trim() === phone}>Save</button>
    <button type="button" className="focus-secondary" disabled={busy} onClick={() => setDraft(undefined)}>Cancel</button>
  </form>
}
