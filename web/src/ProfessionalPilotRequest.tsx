import { useState } from 'react'
import type { FormEvent } from 'react'
import { workspaceRequest } from './WorkspaceData'

export type ProfessionalPilotRequest = { businessName: string; weddingVolume: string; submittedAt: string; updatedAt: string }
type Props = {
  request?: ProfessionalPilotRequest
  busy: boolean
  mutate: (action: () => Promise<void>, message: string) => Promise<void>
}

const volumes = [
  ['starting', 'Just starting out'], ['1-5', '1–5 weddings'], ['6-15', '6–15 weddings'],
  ['16-30', '16–30 weddings'], ['31+', '31 or more weddings'],
] as const

export function ProfessionalPilotRequestForm({ request, busy, mutate }: Props) {
  const [businessName, setName] = useState(request?.businessName || '')
  const [weddingVolume, setVolume] = useState(request?.weddingVolume || '')
  const [contactConsent, setConsent] = useState(false)
  const [editing, setEditing] = useState(!request)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void mutate(async () => {
      await workspaceRequest<ProfessionalPilotRequest>('/professional/pilot-request', { businessName, weddingVolume, contactConsent })
      setEditing(false)
    }, 'Pilot request saved. We will review your request and contact you about access.')
  }
  return <section className="focus-card professional-onboarding-card">
    <h2>{request && !editing ? 'Your pilot request is received' : 'Request professional pilot access'}</h2>
    {request && !editing ? <>
      <p role="status">We’ll review your request for {request.businessName}. Organization creation becomes available after approval; no payment or credit is issued by submitting a request.</p>
      <button type="button" className="focus-secondary" onClick={() => { setEditing(true); setConsent(false) }} disabled={busy}>Update request</button>
    </> : <>
      <p>Tell us a little about your business. We’ll use your signed-in Google email to contact you about the pilot.</p>
      <form onSubmit={submit}>
        <label className="focus-field">Business or agency name<input value={businessName} onChange={event => setName(event.target.value)} required maxLength={120} disabled={busy} /></label>
        <label className="focus-field">Approximately how many weddings do you manage per year?
          <select value={weddingVolume} required disabled={busy} onChange={event => setVolume(event.target.value)}>
            <option value="">Choose one</option>{volumes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="professional-pass-confirm"><input type="checkbox" required checked={contactConsent} disabled={busy}
          onChange={event => setConsent(event.target.checked)} /> Shaadi Planner Pro may contact me about this pilot request.</label>
        <button type="submit" disabled={busy || !businessName.trim() || !weddingVolume || !contactConsent}>{busy ? 'Saving…' : request ? 'Update pilot request' : 'Request pilot access'}</button>
        {request && <button type="button" className="focus-secondary" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>}
      </form>
      <p className="professional-help">No payment required. Your request is not automatic approval. <a href="/privacy" target="_blank" rel="noreferrer">Privacy policy</a>.</p>
    </>}
    <p><strong>Joining someone else’s team?</strong> Ask the organization owner to invite your exact Google email. An invitation appears here after signing in.</p>
    <a className="focus-secondary" href="/for-wedding-planners/demo">Explore a fictional sample agency</a>
  </section>
}
