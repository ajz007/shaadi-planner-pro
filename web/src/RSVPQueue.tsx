import { useEffect, useRef, useState } from 'react'
import type { Plan } from './Workspace'
import type { Request } from './WorkspaceData'
import { whatsappShare } from './WorkspaceGuestPage'
import { linkEnded, rsvpGreeting, whatsappContacts } from './RSVPHousehold'
import type { Household, RSVPLink } from './RSVPHousehold'
import { ErrorNotice, LoadingNotice, SavedNotice } from './Notices'

const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'
const count = (total: number) => total + (total === 1 ? ' household' : ' households')
// After this many failures in a row something is wrong with more than one household.
const failureLimit = 3

type Pair = { guestId: string; functionId: string }

// What a new link would invite a household to: the chosen functions, without
// guests who declined or pairs that already have an invitation.
function newPairs(household: Household, functionIds: string[]): Pair[] {
  const taken = new Set(household.invitations.map(row => row.guestId + ':' + row.functionId))
  return household.guests.filter(guest => guest.rsvp !== 'Declined').flatMap(guest => functionIds.map(functionId => ({ guestId: guest.id, functionId })))
    .filter(pair => !taken.has(pair.guestId + ':' + pair.functionId))
}

// Creates the missing links in one go, then offers them one household at a time.
export function RSVPQueue({ path, request, wedding, functions, households, addresses, onAddress, onSent, reload }: {
  path: string; request: Request; wedding: Plan['wedding']; functions: Plan['functions']; households: Household[]
  addresses: Record<string, string>; onAddress: (link: string, url: string, version: number) => void; onSent: (link: RSVPLink) => void; reload: () => Promise<void>
}) {
  const open = functions.filter(fn => !fn.familyOnly)
  const [excluded, setExcluded] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [result, setResult] = useState<{ created: number; keys: string[] }>()
  const [failed, setFailed] = useState<{ key: string; text: string }[]>([])
  const [queue, setQueue] = useState<{ links: string[]; total: number; reminder: boolean }>()
  const stopped = useRef(false)
  // Leaving the page stops after the household being created; the rest stay without a link.
  useEffect(() => { stopped.current = false; return () => { stopped.current = true } }, [])

  const chosen = open.filter(fn => !excluded.includes(fn.id)).map(fn => fn.id)
  const missing = households.filter(household => household.stage === 'none' && newPairs(household, open.map(fn => fn.id)).length > 0)
  const ready = missing.map(household => ({ household, invitations: newPairs(household, chosen) })).filter(({ invitations }) => invitations.length > 0)
  const sendable = (reminder: boolean) => households.flatMap(household => household.links.filter(link => !linkEnded(link) && !!link.sentAt === reminder &&
    household.invitations.some(row => row.linkId === link.id && !row.hiddenFromGuest && row.status === 'pending')).map(link => ({ household, link })))
  const unsent = sendable(false), waiting = sendable(true)
  // A household that replied or was sent its link meanwhile drops out by itself.
  const left = queue ? queue.links.flatMap(id => (queue.reminder ? waiting : unsent).filter(({ link }) => link.id === id)) : []

  // A link whose answer got lost on the way was still created, and the reloaded list shows it.
  const linked = (key: string) => households.some(household => household.key === key && household.stage !== 'none')
  const failures = failed.filter(failure => !linked(failure.key)).map(failure => failure.text)
  const created = result ? Math.max(result.created, result.keys.filter(linked).length) : 0

  async function createAll() {
    stopped.current = false
    setResult(undefined); setFailed([]); setProgress({ done: 0, total: ready.length })
    const failed: { key: string; text: string }[] = [], keys: string[] = []
    let created = 0, inARow = 0
    for (const { household, invitations } of ready) {
      if (stopped.current || inARow === failureLimit) break
      keys.push(household.key)
      try {
        const link = await request<{ id: string; url: string }>(path, { invitations })
        onAddress(link.id, link.url, 1)
        created++
        inARow = 0
      } catch (error) {
        failed.push({ key: household.key, text: household.label + ': ' + message(error) })
        inARow++
      }
      setProgress({ done: created + failed.length, total: ready.length })
    }
    try { await reload() } catch { failed.push({ key: '', text: 'Refresh the page to see the latest links.' }) }
    setFailed(failed)
    setResult({ created, keys })
    setProgress(undefined)
  }
  const start = (reminder: boolean) => {
    const links = (reminder ? waiting : unsent).map(({ link }) => link.id)
    setResult(undefined); setFailed([]); setQueue({ links, total: links.length, reminder })
  }

  if (queue) return <section className="focus-card rsvp-queue" aria-label="Send one by one">
    <div className="focus-heading"><h2>{queue.reminder ? 'Send reminders' : 'Send invitations'}</h2>
      <button type="button" className="focus-secondary" onClick={() => setQueue(undefined)}>{left.length ? 'Stop for now' : 'Close'}</button></div>
    {left.length ? <QueueItem key={left[0].link.id} {...left[0]} position={queue.total - left.length + 1} total={queue.total} reminder={queue.reminder} path={path} request={request}
      wedding={wedding} address={addresses[left[0].link.id] ?? ''} onAddress={onAddress} onSent={onSent} reload={reload}
      onNext={() => setQueue(current => current && { ...current, links: current.links.filter(id => id !== left[0].link.id) })} />
      : <p role="status">That’s everyone on this list.{unsent.length > 0 && ' ' + count(unsent.length) + ' still not marked as sent.'}</p>}
  </section>

  if (!missing.length && !unsent.length && !waiting.length && !created && !failures.length) return null
  return <section className="focus-card rsvp-queue" aria-label="Invite everyone">
    <h2>Invite everyone</h2>
    {missing.length > 0 && <>
      <p>{count(missing.length)} {missing.length === 1 ? 'has' : 'have'} no RSVP link yet. Create them together, then send each one on WhatsApp.</p>
      <fieldset className="rsvp-queue-functions" disabled={!!progress}><legend>Invite them to</legend>
        {open.map(fn => <label key={fn.id}><input type="checkbox" checked={!excluded.includes(fn.id)}
          onChange={event => setExcluded(ids => event.target.checked ? ids.filter(id => id !== fn.id) : [...ids, fn.id])} /> {fn.name}</label>)}
      </fieldset>
      <p className="focus-note">Guests marked Declined are left out.{open.length < functions.length && ' Family-only functions are left out too: add those on a household’s own card.'}</p>
    </>}
    {progress && <p role="status">Creating links: {progress.done} of {progress.total}</p>}
    <SavedNotice>{created > 0 && 'Links created for ' + count(created) + '. None has been sent yet.'}</SavedNotice>
    {failures.length > 0 && <ErrorNotice>{failures.slice(0, 5).join(' ')}{failures.length > 5 && ' And ' + (failures.length - 5) + ' more.'}</ErrorNotice>}
    <div className="focus-actions">
      {unsent.length > 0 && !progress && <button type="button" onClick={() => start(false)}>Send {unsent.length} one by one</button>}
      {missing.length > 0 && !progress && <button type="button" className={unsent.length ? 'focus-secondary' : undefined} disabled={!ready.length} onClick={() => void createAll()}>
        Create links for {count(ready.length)}</button>}
      {progress && <button type="button" className="focus-secondary" onClick={() => { stopped.current = true }}>Stop</button>}
      {waiting.length > 0 && !progress && <button type="button" className="focus-secondary" onClick={() => start(true)}>Remind {waiting.length} waiting</button>}
    </div>
  </section>
}

function QueueItem({ household, link, position, total, reminder, path, request, wedding, address, onAddress, onSent, reload, onNext }: {
  household: Household; link: RSVPLink; position: number; total: number; reminder: boolean; path: string; request: Request; wedding: Plan['wedding']
  address: string; onAddress: (link: string, url: string, version: number) => void; onSent: (link: RSVPLink) => void; reload: () => Promise<void>; onNext: () => void
}) {
  const contacts = whatsappContacts(household.guests)
  const [chosen, setChosen] = useState('')
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // The link version that could not be marked as sent.
  const [refused, setRefused] = useState<number>()
  const [attempt, setAttempt] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const number = contacts.some(([digits]) => digits === chosen) ? chosen : contacts[0]?.[0] ?? ''
  useEffect(() => { heading.current?.focus() }, [])
  // The address is ready before the tap, because phones block a WhatsApp chat opened after a wait.
  useEffect(() => {
    setOpened(false)
    if (address) return
    const controller = new AbortController()
    request<{ id: string; url: string }>(path + '/links/' + link.id, { action: 'resend', revision: link.revision }, controller.signal)
      .then(next => { if (!controller.signal.aborted) onAddress(link.id, next.url, link.revision) })
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)) })
    return () => controller.abort()
  }, [address, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  async function sent() {
    setBusy(true); setError(''); setRefused(undefined)
    try {
      await request(path + '/links/' + link.id, { action: 'sent', revision: link.revision })
    } catch (failure) {
      setError(message(failure)); setRefused(link.revision)
      await reload().catch(() => {})
      setBusy(false)
      return
    }
    onSent(link)
    // Saved, so move on even if the list can't be read again just now.
    await reload().catch(() => {})
    onNext()
  }
  return <>
    <p role="status">{position} of {total}</p>
    <h3 ref={heading} tabIndex={-1}>{household.label}</h3>
    <p>{household.guests.map(guest => guest.name).join(', ')}</p>
    {contacts.length > 1 ? <label className="focus-field">Send on WhatsApp to<select value={number} onChange={event => setChosen(event.target.value)}>
      {contacts.map(([digits, name]) => <option key={digits} value={digits}>{name} · +{digits}</option>)}
    </select></label>
      : <p className="focus-note">{number ? 'WhatsApp opens the chat with ' + contacts[0][1] + ' on +' + number + '.'
        : 'No mobile number with a clear country code is saved for this household, so WhatsApp asks who to send to.'}</p>}
    {!address && !error && <LoadingNotice>Getting the link…</LoadingNotice>}
    <ErrorNotice onRetry={address ? undefined : () => { setError(''); void reload().catch(() => {}).then(() => setAttempt(value => value + 1)) }}>{error && refused !== undefined && refused !== link.revision
      ? 'Someone replaced this link while it was open here, so it isn’t marked as sent. Open WhatsApp again to send the new one.' : error}</ErrorNotice>
    <div className="focus-actions">
      {address && <a className={opened ? 'focus-secondary' : 'package-button'} href={whatsappShare(rsvpGreeting(link.label, wedding.name, reminder), address, number)}
        target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>{opened ? 'Open WhatsApp again' : 'Open in WhatsApp'}</a>}
      {address && <button type="button" className={opened ? undefined : 'focus-secondary'} disabled={busy} onClick={() => void sent()}>{busy ? 'Saving…' : 'Sent, next'}</button>}
      <button type="button" className="focus-secondary" disabled={busy} onClick={onNext}>Skip</button>
    </div>
  </>
}
