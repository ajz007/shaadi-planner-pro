import { useState } from 'react'

export type TeamInvitation = { id: string; name: string; email?: string; expiresAt?: string }

export const invitationExpired = (expiresAt?: string) => !!expiresAt && new Date(expiresAt).getTime() <= Date.now()

export function invitationExpiry(expiresAt?: string) {
  if (!expiresAt) return ''
  const date = new Date(expiresAt)
  if (!Number.isFinite(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(date) + ' IST'
}

// Ways to pass an invitation on by hand: nothing here sends one.
export function InvitationShare({ email, expiresAt, subject, message, busy }: {
  email?: string; expiresAt?: string; subject: string; message: string; busy: boolean
}) {
  const [status, setStatus] = useState('')
  const [manual, setManual] = useState(false)
  const expiry = invitationExpiry(expiresAt)
  async function copy() {
    try { await navigator.clipboard.writeText(message); setStatus('Invitation message copied.'); setManual(false) }
    catch { setManual(true); setStatus('Select and copy the invitation text below.') }
  }
  // An addressed mail draft, not an automated invitation send. The workspace
  // link is generic and contains neither an invitation identifier nor a token.
  const draft = 'mailto:' + encodeURIComponent(email || '') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(message)
  return <div className="professional-invite-sharing">
    <small>Not sent yet unless you shared it.{expiry && ' Expires ' + expiry + '.'}</small>
    <div className="professional-invite-share-actions">
      <button className="focus-secondary" type="button" onClick={() => void copy()} disabled={busy}>Copy invitation</button>
      <a className="focus-secondary" href={'https://wa.me/?text=' + encodeURIComponent(message)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
      {email && <a className="focus-secondary" href={draft}>Open email draft</a>}
    </div>
    {status && <small role="status">{status}</small>}
    {manual && <textarea aria-label="Invitation message" readOnly rows={5} value={message} onFocus={event => event.target.select()} />}
  </div>
}

export function ProfessionalInvitationShare({ invite, organization, busy }: { invite: TeamInvitation; organization: string; busy: boolean }) {
  const url = new URL('/#professional', window.location.origin).href
  const expiry = invitationExpiry(invite.expiresAt)
  const message = `You've been invited to join ${organization} on Shaadi Planner Pro. Open ${url} and sign in with the Google email this invitation was addressed to (${invite.email || 'your invited email'}). In Professional workspace, accept the team invitation.${expiry ? ' Invitation expires ' + expiry + '.' : ''} Wedding access is assigned separately by your organization owner.`
  return <InvitationShare email={invite.email} expiresAt={invite.expiresAt} subject={'Join ' + organization + ' on Shaadi Planner Pro'} message={message} busy={busy} />
}
