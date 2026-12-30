import { useState } from 'react'
import type { FormEvent } from 'react'
import { workspaceRequest } from './WorkspaceData'
import { PlannerGuideLink, PlannerVideoLink } from './PlannerVideoLink'

export type ProfessionalPilotRequest = { businessName: string; weddingVolume: string; phone?: string; submittedAt: string; updatedAt: string; status?: 'pending' | 'approved' | 'rejected' }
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
  const [phone, setPhone] = useState(request?.phone || '')
  const [contactConsent, setConsent] = useState(false)
  const [editing, setEditing] = useState(!request)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void mutate(async () => {
      await workspaceRequest<ProfessionalPilotRequest>('/professional/pilot-request', { businessName, weddingVolume, phone, contactConsent })
      setEditing(false)
    }, request?.status === 'rejected' ? 'Request details updated. Contact support if you would like us to reconsider.' : 'Request sent. We will review your request and contact you about access.')
  }
  return <section className="focus-card professional-onboarding-card">
    <h2>{request && !editing ? request.status === 'rejected' ? 'Your request was not approved' : 'We have your request' : 'Tell us about your business'}</h2>
    {request && !editing ? <>
      {request.status === 'rejected' ? <p role="status">We’re unable to approve your request for {request.businessName} at this time. Your existing weddings and team access are unchanged. <a href="/contact">Contact support</a> if you would like us to reconsider.</p> : <p role="status">We’ll review your request for {request.businessName}. Once you’re approved, you can create your organization, and your first client wedding is free.</p>}
      <button type="button" className="focus-secondary" onClick={() => { setEditing(true); setConsent(false) }} disabled={busy}>Update request</button>
    </> : <>
      <p>We check each request before opening an account. We’ll use your signed-in Google email to contact you, and your phone number if you add one.</p>
      <form onSubmit={submit}>
        <label className="focus-field">Business or agency name<input value={businessName} onChange={event => setName(event.target.value)} required maxLength={120} disabled={busy} /></label>
        <label className="focus-field">Approximately how many weddings do you manage per year?
          <select value={weddingVolume} required disabled={busy} onChange={event => setVolume(event.target.value)}>
            <option value="">Choose one</option>{volumes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="focus-field">Phone or WhatsApp (optional)<input type="tel" maxLength={40} value={phone} placeholder="+91 98XXX XXXXX" disabled={busy} onChange={event => setPhone(event.target.value)} /></label>
        <label className="professional-pass-confirm"><input type="checkbox" required checked={contactConsent} disabled={busy}
          onChange={event => setConsent(event.target.checked)} /> Shaadi Planner Pro may contact me about this request.</label>
        <button type="submit" disabled={busy || !businessName.trim() || !weddingVolume || !contactConsent}>{busy ? 'Saving…' : request ? 'Update request' : 'Send request'}</button>
        {request && <button type="button" className="focus-secondary" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>}
      </form>
      <p className="professional-help">No payment required, and your first client wedding is free if you’re approved. Your request is not automatic approval. <a href="/privacy" target="_blank" rel="noreferrer">Privacy policy</a>.</p>
    </>}
    <p><strong>Joining someone else’s team?</strong> Ask the organization owner to invite your exact Google email. An invitation appears here after signing in.</p>
    <a className="focus-secondary" href="/for-wedding-planners/demo">Try the demo with a sample agency</a>
    <p><PlannerVideoLink /> · <PlannerGuideLink /></p>
  </section>
}
