import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Plan } from './Workspace'
import type { Guest } from './WorkspaceGuests'
import { shownDate } from './WorkspaceGuests'
import { whatsappDigits } from './GuestSearch'
import { whatsappShare } from './WorkspaceGuestPage'
import { formatDay, weddingDay } from './GuestWeddingPage'
import type { GuestPage } from './GuestWeddingPage'
import { RSVPShare } from './RSVPShare'
import { Icon } from './Icons'

export type ReplyStatus = 'pending' | 'attending' | 'declined'
export type OrganizerInvitation = {
  id: string; guest: string; function: string; startsAt: string; status: ReplyStatus; revision: number
  linkId: string; functionId: string; guestId: string; replySource?: string; repliedAt?: string; hiddenFromGuest?: boolean
}
export type RSVPLink = { id: string; label: string; expiresAt: string; revokedAt: string | null; sentAt: string | null; revision: number }
export type FollowUp = { id: string; revision: number; values: string[]; guestLinks?: Record<number, string> }
export type LinkAction = 'revoke' | 'replace' | 'sent' | 'unsent' | 'resend'
// What a household is waiting on. The app cannot see a message leave WhatsApp,
// so the server records a link as sent once an organizer says so or a guest replies through it.
export type Stage = 'none' | 'unsent' | 'stopped' | 'waiting' | 'replied'
export type Household = {
  key: string; label: string; guests: Guest[]; invitations: OrganizerInvitation[]; links: RSVPLink[]; followUps: FollowUp[]; stage: Stage
}

export const statusLabels: Record<ReplyStatus, string> = { pending: 'Awaiting reply', attending: 'Attending', declined: 'Declined' }
export const stageLabels: Record<Stage, string> = {
  none: 'No link yet', unsent: 'Not marked as sent', stopped: 'Link stopped', waiting: 'Waiting for reply', replied: 'All replied',
}
export const dateTime = (zone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
export const linkEnded = (link: RSVPLink) => link.revokedAt ? 'Revoked' : new Date(link.expiresAt).getTime() <= Date.now() ? 'Expired' : ''

// One entry for each number, so a family sharing a phone is offered it once.
export const whatsappContacts = (guests: Guest[]) => [...new Map(guests.flatMap(guest => {
  const number = whatsappDigits(guest.phone)
  return number ? [[number, guest.name] as const] : []
}).reverse()).entries()].reverse()
export const rsvpGreeting = (label: string, wedding: string, reminder: boolean) => reminder
  ? 'Hi ' + label + '! A gentle reminder to reply to your invitation to ' + wedding + ' and share your arrival plans.'
  : 'Hi ' + label + '! Please RSVP and share your arrival plans for ' + wedding + '.'

export function householdStage(invitations: OrganizerInvitation[], links: RSVPLink[]): Stage {
  const shared = invitations.filter(row => !row.hiddenFromGuest)
  if (!shared.length) return 'none'
  const waitingOn = links.filter(link => shared.some(row => row.linkId === link.id && row.status === 'pending'))
  if (!waitingOn.length) return 'replied'
  if (waitingOn.some(link => linkEnded(link))) return 'stopped'
  return waitingOn.every(link => link.sentAt) ? 'waiting' : 'unsent'
}

function InvitationPicker({ guests, functions, timeZone, existing }: {
  guests: Guest[]; functions: Plan['functions']; timeZone: string; existing: OrganizerInvitation[]
}) {
  const alreadyInvited = new Set(existing.filter(row => !row.hiddenFromGuest).map(row => row.guestId + ':' + row.functionId))
  const days = new Map<string, Plan['functions']>()
  for (const fn of functions) {
    const date = weddingDay(fn.startsAt, timeZone)
    const events = days.get(date) ?? []
    events.push(fn)
    days.set(date, events)
  }
  const available = functions.flatMap(fn => guests.map(guest => ({ key: guest.id + ':' + fn.id, familyOnly: !!fn.familyOnly })))
    .filter(pair => !alreadyInvited.has(pair.key))
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const checked = (key: string, familyOnly: boolean) => overrides[key] ?? !familyOnly
  const selected = available.filter(pair => checked(pair.key, pair.familyOnly))
  function toggle(keys: string[], checked: boolean) {
    setOverrides(current => ({ ...current, ...Object.fromEntries(keys.map(key => [key, checked])) }))
  }
  return <div className="rsvp-functions">
    <p><strong>{guests.map(guest => guest.name).join(', ')}</strong></p>
    {available.length < guests.length * functions.length && <p>Guests already invited to a function stay on their existing household link.</p>}
    {functions.some(fn => fn.familyOnly) && <p>Family-only functions start unchecked. To include one, select its guests under <strong>Adjust by guest or function</strong>.</p>}
    {functions.some(fn => !fn.familyOnly) && <fieldset className="rsvp-picker-days"><legend>Guest functions by day</legend>
      {[...days].sort(([left], [right]) => left.localeCompare(right)).map(([date, allEvents]) => {
        const events = allEvents.filter(fn => !fn.familyOnly)
        if (!events.length) return null
        const pairs = events.flatMap(fn => guests.map(guest => guest.id + ':' + fn.id)).filter(key => !alreadyInvited.has(key))
        const count = pairs.filter(key => checked(key, false)).length
        return <label className="rsvp-picker-day" key={date}>
          <input type="checkbox" checked={pairs.length > 0 && count === pairs.length} disabled={!pairs.length}
            ref={node => { if (node) node.indeterminate = count > 0 && count < pairs.length }}
            onChange={event => toggle(pairs, event.target.checked)} />
          <span><strong>{formatDay(date)}</strong><small>{events.map(fn => fn.name).join(' · ')}</small></span>
        </label>
      })}
    </fieldset>}
    {available.length > 0 && <details className="rsvp-picker-details"><summary>Adjust by guest or function</summary>
      {[...days].sort(([left], [right]) => left.localeCompare(right)).map(([date, events]) =>
        <details key={date}><summary>{formatDay(date)}</summary>
          {events.map(fn => <fieldset key={fn.id}><legend>{fn.name}{fn.familyOnly && ' · Family only'}</legend>
            <div className="rsvp-choices">{guests.map(guest => {
              const key = guest.id + ':' + fn.id
              return <label key={key}><input type="checkbox" checked={alreadyInvited.has(key) || checked(key, !!fn.familyOnly)} disabled={alreadyInvited.has(key)}
                onChange={event => toggle([key], event.target.checked)} /> {guest.name}{alreadyInvited.has(key) && ' (invited)'}</label>
            })}</div>
          </fieldset>)}
        </details>)}
    </details>}
    {selected.map(({ key, familyOnly }) => <input key={key} type="hidden" name="invitations" value={key + (familyOnly ? ':family' : '')} />)}
    <p role="status">{selected.length} {selected.length === 1 ? 'invitation' : 'invitations'} selected
      {selected.some(pair => pair.familyOnly) && ' · Includes family-only functions'}</p>
    {!available.length && <p>Everyone already has invitations for these functions.</p>}
    {selected.length > 1000 && <p>Select up to 1,000 guest and function combinations per link.</p>}
    <button disabled={!selected.length || selected.length > 1000}>Create RSVP link</button>
  </div>
}

function LinkPanel({ link, invitations, guests, address, wedding, design, busy, notice, onChange, onCopied, onCopyFailed }: {
  link: RSVPLink; invitations: OrganizerInvitation[]; guests: Guest[]; address: string; wedding: Plan['wedding']; design?: GuestPage; busy: boolean; notice: ReactNode
  onChange: (action: LinkAction) => void; onCopied: () => void; onCopyFailed: () => void
}) {
  const [scope, setScope] = useState('')
  const ended = linkEnded(link)
  const shared = invitations.filter(row => !row.hiddenFromGuest)
  const url = !ended && shared.length && address ? address + (scope ? '?' + scope : '') : ''
  const days = [...new Set(shared.map(row => weddingDay(row.startsAt, wedding.timeZone)))].sort()
  const events = [...new Map(shared.map(row => [row.functionId, row.function])).entries()]
  const when = dateTime(wedding.timeZone)
  const replied = shared.filter(row => row.replySource === 'guest').length
  const contacts = whatsappContacts(guests)
  const [chosen, setChosen] = useState('')
  const number = contacts.some(([digits]) => digits === chosen) ? chosen : contacts[0]?.[0] ?? ''
  const waiting = shared.some(row => row.status === 'pending')
  const reminder = !!link.sentAt && waiting
  const greeting = rsvpGreeting(link.label, wedding.name, reminder)
  return <div className="rsvp-link">
    <ol className="rsvp-steps" aria-label="Link progress">
      <li data-done={!ended || undefined}><strong>Link created</strong><small>{ended || 'Works until ' + when.format(new Date(link.expiresAt))}</small></li>
      <li data-done={!!link.sentAt || undefined}><strong>Sent to the household</strong><small>{link.sentAt ? 'Shared by ' + when.format(new Date(link.sentAt)) : 'Not marked as sent'}</small></li>
      <li data-done={(shared.length > 0 && shared.every(row => row.status !== 'pending')) || undefined}><strong>Replies received</strong>
        <small>{shared.filter(row => row.status !== 'pending').length} of {shared.length}{replied > 0 && ' · ' + replied + ' from guests'}</small></li>
    </ol>
    {invitations.some(row => row.hiddenFromGuest) && <p className="focus-note">Family-only invitations are hidden on this link. Select those guests and functions explicitly to share them on a new link.</p>}
    {url ? <>
      <label className="focus-field">Open the invitation on<select value={scope} onChange={event => setScope(event.target.value)}>
        <option value="">All invited events</option>
        {days.map(day => <option key={day} value={'day=' + day}>{day}</option>)}
        {events.map(([id, name]) => <option key={id} value={'function=' + id}>{name}</option>)}
      </select></label>
      <label className="focus-field">Private link<input readOnly value={url} onFocus={event => event.target.select()} /></label>
      {contacts.length > 1 ? <label className="focus-field">Send on WhatsApp to<select value={number} onChange={event => setChosen(event.target.value)}>
        {contacts.map(([digits, name]) => <option key={digits} value={digits}>{name} · +{digits}</option>)}
      </select></label>
        : <p className="focus-note">{number ? 'WhatsApp opens the chat with ' + contacts[0][1] + ' on +' + number + '.'
          : 'No mobile number with a clear country code is saved for this household, so WhatsApp asks who to send to.'}</p>}
    </> : !ended && shared.length > 0 && <p className="focus-note">Replacing the link stops the address they already have. Replies are kept.</p>}
    <div className="focus-actions">
      {url && <>
        <a className={waiting ? 'package-button' : 'focus-secondary'} href={whatsappShare(greeting, url, number)}
          target="_blank" rel="noreferrer">{reminder ? 'Send reminder on WhatsApp' : 'Send on WhatsApp'}</a>
        <button type="button" className="focus-secondary" onClick={() => {
          if (navigator.clipboard) void navigator.clipboard.writeText(url).then(onCopied).catch(onCopyFailed)
          else onCopyFailed()
        }}>Copy link</button>
        <a className="focus-secondary" href={url} target="_blank" rel="noreferrer">Preview as guest</a>
      </>}
      {!url && !ended && shared.length > 0 && <button type="button" className={waiting ? undefined : 'focus-secondary'} disabled={busy} onClick={() => onChange('resend')}>
        {link.sentAt ? 'Send again' : 'Get the link to send'}</button>}
      {!ended && shared.length > 0 && (link.sentAt
        ? <button type="button" className="focus-secondary" disabled={busy} onClick={() => onChange('unsent')}>Mark as not sent</button>
        : <button type="button" className="focus-secondary" disabled={busy} onClick={() => onChange('sent')}>Mark as sent</button>)}
      {shared.length > 0 && <button type="button" className="focus-secondary" disabled={busy} onClick={() => onChange('replace')}>Replace link</button>}
      {!ended && <button type="button" className="focus-secondary" disabled={busy} onClick={() => onChange('revoke')}>Revoke link</button>}
    </div>
    {notice}
    {url && design && <RSVPShare page={design} household={link.label} address={url} number={number} />}
  </div>
}

function FollowUpForm({ guests, people, record, busy, onSave, onCancel }: {
  guests: Guest[]; people: { id: string; name: string }[]; record?: FollowUp; busy: boolean
  onSave: (body: object) => void; onCancel: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return <form className="focus-draft" onSubmit={(event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    // Last contact and any other recorded columns stay as they are.
    const values = Object.fromEntries((record?.values ?? []).map((value, index) => [index, value]).filter(([index]) => Number(index) >= 4))
    for (const index of [4, 5, 7, 8]) values[index] = String(form.get(String(index)) ?? '').trim()
    onSave({ values, guestLinks: { 0: String(form.get('contact')) }, placeId: '', revision: record?.revision ?? 0 })
  }}>
    <h4 ref={heading} tabIndex={-1}>{record ? 'Edit follow-up' : 'Add a follow-up'}</h4>
    <fieldset className="workspace-fields" disabled={busy}>
      <div className="focus-form-grid">
        <label className="focus-field">Contact<select name="contact" required defaultValue={record?.guestLinks?.[0] ?? guests[0]?.workbookId}>
          {guests.map(guest => <option key={guest.id} value={guest.workbookId}>{guest.name}</option>)}
        </select></label>
        <label className="focus-field">Next step<input name="7" maxLength={500} autoComplete="off" defaultValue={record?.values[7]} /></label>
        <label className="focus-field">Follow up on<input type="date" name="4" defaultValue={record?.values[4]} /></label>
        <label className="focus-field">Who will call<input name="5" maxLength={500} list="rsvp-people" autoComplete="off" defaultValue={record?.values[5]} /></label>
      </div>
      <datalist id="rsvp-people">{people.map(person => <option key={person.id} value={person.name} />)}</datalist>
      <label className="focus-field">Notes<textarea name="8" rows={2} maxLength={500} defaultValue={record?.values[8]} /></label>
      <div className="focus-actions"><button><Icon name="check" />{busy ? 'Saving…' : 'Save follow-up'}</button>
        <button type="button" className="focus-secondary" onClick={onCancel}>Cancel</button></div>
    </fieldset>
  </form>
}

export const followUpText = (record: FollowUp) =>
  [record.values[4] && shownDate(record.values[4]), record.values[5], record.values[7]].filter(Boolean).join(' · ') || 'No date or next step yet'

export function RSVPHousehold({ household, wedding, functions, people, design, addresses, matching, busy, notice, noticeLink, startOpen, functionsHref, followUpHref, onCreate, onLink, onReply, onFollowUp, onCopy }: {
  household: Household; wedding: Plan['wedding']; functions: Plan['functions']; people: { id: string; name: string }[]; design?: GuestPage
  addresses: Record<string, string>; matching: OrganizerInvitation[]; busy: boolean; notice: ReactNode; noticeLink: string; startOpen: boolean
  functionsHref: string; followUpHref: string
  onCreate: (invitations: { guestId: string; functionId: string; includeFamilyOnly: boolean }[]) => void
  onLink: (link: RSVPLink, action: LinkAction) => void
  onReply: (row: OrganizerInvitation, status: string) => void
  onFollowUp: (record: FollowUp | undefined, body: object) => Promise<boolean>
  onCopy: (link: RSVPLink, copied: boolean) => void
}) {
  const [open, setOpen] = useState(startOpen)
  const [editing, setEditing] = useState<string>()
  const { label, guests, invitations, links, followUps, stage } = household
  const shared = invitations.filter(row => !row.hiddenFromGuest)
  const count = (status: ReplyStatus) => shared.filter(row => row.status === status).length
  const when = dateTime(wedding.timeZone)
  const covered = new Set(shared.map(row => row.guestId + ':' + row.functionId)).size
  const canInvite = functions.length > 0 && covered < guests.length * functions.length
  const lastReply = shared.map(row => row.repliedAt ?? '').sort().at(-1)
  const known = new Set(followUps.map(record => record.id))
  const record = editing && known.has(editing) ? followUps.find(item => item.id === editing) : undefined
  return <article className="focus-card rsvp-household">
    <div className="focus-heading"><h3>{label}</h3><span className="focus-chip" data-stage={stage}>{stageLabels[stage]}</span></div>
    {(guests.length > 1 || guests[0]?.name !== label) && <p>{guests.map(guest => guest.name).join(', ')}</p>}
    <dl className="focus-record-details guest-arrangements">
      <div><dt>Invited to</dt><dd>{[...new Set(shared.map(row => row.function))].join(', ') || 'No functions yet'}</dd></div>
      {shared.length > 0 && <div><dt>Replies</dt><dd>
        <span>{(['attending', 'pending', 'declined'] as const).filter(status => count(status)).map(status => count(status) + ' ' + statusLabels[status].toLowerCase()).join(' · ')}</span>
        {lastReply && <small>Latest {when.format(new Date(lastReply))}</small>}</dd></div>}
      <div><dt>Follow-up</dt><dd>{followUps.length ? followUps.map(item => <span key={item.id}>{followUpText(item)}</span>) : 'None'}</dd></div>
      {matching.length > 0 && <div><dt>Matches</dt><dd>{matching.map(row => <span key={row.id}>{row.guest} · {row.function}</span>)}</dd></div>}
    </dl>
    <details className="guest-more" open={open} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open) }}>
      <summary>{shared.length ? 'Replies, link and follow-up' : 'Create link or follow-up'}<span className="focus-sr-only"> for {label}</span></summary>
      {open && <>
        {invitations.length > 0 && <section><h4>Replies by function</h4>
          {invitations.map(row => <div className="focus-item" key={row.id}>
            <span><strong>{row.guest}</strong><small>{row.function}{row.hiddenFromGuest && ' · Hidden from guest link'}{row.replySource && ' · ' + row.replySource + ' reply'}
              {row.repliedAt && ' · ' + when.format(new Date(row.repliedAt))}</small></span>
            <label className="focus-field">Record reply<select value={row.status} disabled={busy || row.hiddenFromGuest} aria-label={'Reply for ' + row.guest + ', ' + row.function}
              onChange={event => onReply(row, event.target.value)}>{Object.entries(statusLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
          </div>)}
        </section>}
        {links.length > 0 && <section><h4>{links.length > 1 ? 'RSVP links' : 'RSVP link'}</h4>
          {links.map(link => <LinkPanel key={link.id} link={link} invitations={invitations.filter(row => row.linkId === link.id)} guests={guests} address={addresses[link.id] ?? ''}
            wedding={wedding} design={design} busy={busy} notice={link.id === noticeLink && notice} onChange={action => onLink(link, action)} onCopied={() => onCopy(link, true)} onCopyFailed={() => onCopy(link, false)} />)}
        </section>}
        {!functions.length && <p><a href={functionsHref}>Add a wedding function</a> to collect replies.</p>}
        {canInvite && <form onSubmit={event => {
          event.preventDefault()
          onCreate(new FormData(event.currentTarget).getAll('invitations').map(value => {
            const [guestId, functionId, audience] = String(value).split(':')
            return { guestId, functionId, includeFamilyOnly: audience === 'family' }
          }))
        }}>
          <h4>{shared.length ? 'Invite to more functions' : 'Create an RSVP link'}</h4>
          <p className="focus-note">One private link for this household. Guests reply and send arrival plans without signing in. Creating it does not send it.</p>
          <fieldset className="workspace-fields" disabled={busy}><InvitationPicker key={covered} guests={guests} functions={functions} timeZone={wedding.timeZone} existing={invitations} /></fieldset>
        </form>}
        <section><h4>Follow-up</h4>
          {followUps.map(item => <div className="focus-item" key={item.id}><span><strong>{followUpText(item)}</strong>
            <small>{[guests.find(guest => guest.workbookId === item.guestLinks?.[0])?.name, item.values[6] && 'Last contact ' + shownDate(item.values[6]), item.values[8]].filter(Boolean).join(' · ')}</small></span>
            <button type="button" className="focus-secondary" disabled={busy} onClick={() => setEditing(item.id)}>Edit<span className="focus-sr-only"> follow-up for {label}</span></button></div>)}
          {editing ? <FollowUpForm key={editing} guests={guests} people={people} record={record} busy={busy} onCancel={() => setEditing(undefined)}
            onSave={body => void onFollowUp(record, body).then(saved => { if (saved) setEditing(undefined) })} />
            : <div className="focus-actions"><button type="button" className="focus-secondary" disabled={busy} onClick={() => setEditing('new')}>Add follow-up<span className="focus-sr-only"> for {label}</span></button>
              <a href={followUpHref}>All follow-ups</a></div>}
        </section>
      </>}
    </details>
    {notice && !(open && links.some(link => link.id === noticeLink)) && <div className="rsvp-notice">{notice}</div>}
  </article>
}
