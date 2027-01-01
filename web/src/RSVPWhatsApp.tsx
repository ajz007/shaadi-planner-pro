import { dayAndTime } from './planFormat'
import { useEffect, useRef, useState } from 'react'
import type { Request } from './WorkspaceData'
import type { Household } from './RSVPHousehold'
import { ErrorNotice, SavedNotice } from './Notices'

export type WhatsAppMessage = {
  linkId: string; kind: 'invite' | 'reminder'; to: string; phone: string; issue?: string; at: string; remind?: boolean
  status: 'queued' | 'sending' | 'unknown' | 'sent' | 'delivered' | 'read' | 'failed' | 'cancelled'
}
type Recipient = { linkId: string; label: string; to: string; phone: string; issue?: string }
type Status = { enabled: boolean; recipients?: Recipient[]; messages?: WhatsAppMessage[] }

const labels: Record<WhatsAppMessage['status'], string> = {
  queued: 'Waiting to go', sending: 'Sending', unknown: 'Not sure it arrived', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Not delivered', cancelled: 'Stopped',
}
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'
const households = (total: number) => total + (total === 1 ? ' household' : ' households')

// Sends invitations from the business's WhatsApp number, with buttons to reply.
// It shows only when the server has this on for the signed-in organizer.
export function RSVPWhatsApp({ path, request, timeZone, households: all, reload }: {
  path: string; request: Request; timeZone: string; households: Household[]; reload: () => Promise<void>
}) {
  const [status, setStatus] = useState<Status>()
  const [skipped, setSkipped] = useState<string[]>([])
  const [consent, setConsent] = useState(false)
  const [remind, setRemind] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const latest = useRef(reload)
  latest.current = reload
  const endpoint = path + '/whatsapp'
  // Links created, sent or answered on this page change who can be messaged.
  const version = all.flatMap(household => household.links.map(link => link.id + link.revision + (link.sentAt ?? '') + (link.revokedAt ?? '')))
    .concat(all.flatMap(household => household.guests.map(guest => guest.phone ?? ''))).join('|')
  useEffect(() => {
    const controller = new AbortController()
    // Sending by hand still works when this can't be read, so it just stays hidden.
    request<Status>(endpoint, undefined, controller.signal).then(next => { if (!controller.signal.aborted) setStatus(next) }).catch(() => {})
    return () => controller.abort()
  }, [endpoint, request, version])
  const moving = !!status?.messages?.some(row => row.status === 'queued' || row.status === 'sending')
  // While messages are leaving, show what happens to them and any replies.
  useEffect(() => {
    if (!moving) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      request<Status>(endpoint).then(next => {
        setStatus(next)
        if (!next.messages?.some(row => row.status === 'queued' || row.status === 'sending')) void latest.current().catch(() => {})
      }).catch(() => {})
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [moving, endpoint, request])

  if (!status?.enabled) return null
  const recipients = status.recipients ?? [], messages = status.messages ?? []
  const ready = recipients.filter(row => !row.issue), unreachable = recipients.filter(row => row.issue)
  const chosen = ready.filter(row => !skipped.includes(row.linkId))
  const name = (link: string) => all.find(household => household.links.some(row => row.id === link))?.label ?? 'Household'
  const count = (status: WhatsAppMessage['status']) => messages.filter(row => row.status === status).length
  const waiting = count('queued'), reminding = messages.some(row => row.remind)
  const when = dayAndTime(timeZone)

  async function run(operation: () => Promise<string>) {
    setBusy(true); setError(''); setFeedback('')
    try {
      setFeedback(await operation())
      setStatus(await request<Status>(endpoint))
    } catch (failure) { setError(message(failure)) } finally { setBusy(false) }
  }
  const send = () => void run(async () => {
    const result = await request<{ queued: number; skipped: number }>(endpoint, { links: chosen.map(row => row.linkId), consent, remind })
    setConsent(false)
    return households(result.queued) + ' will get the invitation shortly, between 9 am and 8 pm.' +
      (result.skipped ? ' ' + households(result.skipped) + ' changed meanwhile and ' + (result.skipped === 1 ? 'was' : 'were') + ' left out.' : '')
  })
  const stop = () => {
    if (!window.confirm('Stop messages that haven’t gone out, and all automatic reminders for this wedding?')) return
    void run(async () => {
      const { cancelled } = await request<{ cancelled: number }>(endpoint + '/stop', {})
      return cancelled ? 'Stopped ' + cancelled + (cancelled === 1 ? ' message' : ' messages') + ' and all reminders.' : 'Reminders are off.'
    })
  }

  return <section className="focus-card rsvp-queue rsvp-whatsapp" aria-label="Send from our WhatsApp number">
    <h2>Send with reply buttons</h2>
    <p>We send the invitation from the Shaadi Planner Pro WhatsApp number. Guests tap <strong>Yes, all of us</strong>, <strong>Can’t come</strong> or <strong>Choose functions</strong>, and their answer is saved here.</p>
    <ErrorNotice>{error}</ErrorNotice>
    <SavedNotice>{feedback}</SavedNotice>
    {ready.length > 0 && <form onSubmit={event => { event.preventDefault(); send() }}>
      <details><summary>{households(chosen.length)} to message</summary>
        <div className="rsvp-whatsapp-list">{ready.map(row => <label key={row.linkId}><input type="checkbox" checked={!skipped.includes(row.linkId)} disabled={busy}
          onChange={event => setSkipped(ids => event.target.checked ? ids.filter(id => id !== row.linkId) : [...ids, row.linkId])} />
          <span>{row.label}<small>{row.to} · +{row.phone}</small></span></label>)}</div>
      </details>
      <label className="rsvp-whatsapp-choice"><input type="checkbox" checked={remind} disabled={busy} onChange={event => setRemind(event.target.checked)} />
        <span>Remind families who haven’t replied, after 3 days and again 4 days later</span></label>
      <label className="rsvp-whatsapp-choice"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} />
        <span>These guests have agreed to get messages about this wedding on WhatsApp</span></label>
      <div className="focus-actions"><button disabled={busy || !consent || !chosen.length}>{busy ? 'Saving…' : 'Send to ' + households(chosen.length)}</button></div>
    </form>}
    {unreachable.length > 0 && <details><summary>{households(unreachable.length)} can’t be messaged</summary>
      <ul>{unreachable.map(row => <li key={row.linkId}>{row.label}: {row.issue}</li>)}</ul>
      <p className="focus-note">Correct the number in the Guest List, or send their link yourself below.</p></details>}
    {!recipients.length && !messages.length && <p className="focus-note">Create RSVP links below first. Households with a link appear here.</p>}
    {messages.length > 0 && <>
      <p role="status">{(Object.keys(labels) as WhatsAppMessage['status'][]).filter(count).map(status => count(status) + ' ' + labels[status].toLowerCase()).join(' · ')}</p>
      <details><summary>What happened to each message</summary>
        <ul>{[...messages].sort((left, right) => name(left.linkId).localeCompare(name(right.linkId))).map(row => <li key={row.linkId}>
          <strong>{name(row.linkId)}</strong>: {row.kind === 'reminder' && 'Reminder '}{row.kind === 'reminder' ? labels[row.status].toLowerCase() : labels[row.status]} · {row.to} · {when.format(new Date(row.at))}
          {row.issue && <small>{row.issue}.{row.status === 'failed' && ' Send their link yourself below, or try again here.'}</small>}
          {row.status === 'unknown' && <small>Check with the family before sending the link again.</small>}
        </li>)}</ul></details>
      {(waiting > 0 || reminding) && <div className="focus-actions"><button type="button" className="focus-secondary" disabled={busy} onClick={stop}>Stop messages and reminders</button></div>}
    </>}
  </section>
}
