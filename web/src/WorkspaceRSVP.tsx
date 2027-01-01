import { dayAndTime, displayDay } from './planFormat'
import { useEffect, useRef, useState } from 'react'
import type { Plan } from './Workspace'
import type { Guest } from './WorkspaceGuests'
import { localDay, rsvpGroupKey } from './WorkspaceGuests'
import { useWorkspaceData } from './WorkspaceData'
import { WorkspaceGuestPage } from './WorkspaceGuestPage'
import { weddingDay } from './GuestWeddingPage'
import type { GuestPage, GuestTravel } from './GuestWeddingPage'
import { RSVPHousehold, householdStage, stageLabels, statusLabels } from './RSVPHousehold'
import type { FollowUp, Household, LinkAction, OrganizerInvitation, RSVPLink, Stage } from './RSVPHousehold'
import { RSVPQueue } from './RSVPQueue'
import { RSVPWhatsApp } from './RSVPWhatsApp'
import { EmptyNotice, ErrorNotice, HintNotice, LoadingNotice, SavedNotice } from './Notices'
import { Icon } from './Icons'

type OrganizerData = { links: RSVPLink[]; invitations: OrganizerInvitation[]; travel: GuestTravel[] }
const pageSize = 40
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'

function exportCounts(rows: (string | number)[][]) {
  const csv = rows.map(row => row.map(value => {
    if (typeof value === 'number') return String(value)
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'wedding-function-headcounts.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function WorkspaceRSVP({ wedding, functions, people, invitationHref, guestsHref, functionsHref, followUpHref, initialHousehold }: {
  wedding: Plan['wedding']; functions: Plan['functions']; people: { id: string; name: string }[]
  invitationHref: string; guestsHref: string; functionsHref: string; followUpHref: string; initialHousehold: string
}) {
  const { request, preview } = useWorkspaceData()
  const weddingPath = '/weddings/' + wedding.id
  const path = weddingPath + '/guest-rsvp'
  const followUpPath = weddingPath + '/logistics/rsvp-follow-up'
  const [data, setData] = useState<OrganizerData>()
  const [savedDesign, setSavedDesign] = useState<GuestPage>()
  const [guests, setGuests] = useState<Guest[]>([])
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [links, setLinks] = useState<Record<string, string>>({})
  // The link version each address belongs to. A newer version that didn't come from this
  // page may mean someone replaced the link, and then its address no longer opens.
  const linkVersions = useRef<Record<string, number>>({})
  function keepAddress(link: string, url: string, version: number) {
    linkVersions.current[link] = version
    setLinks(current => ({ ...current, [link]: url }))
  }
  const [search, setSearch] = useState('')
  const [view, setView] = useState<Stage | 'due' | ''>('')
  const [functionFilter, setFunctionFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [householdFilter, setHouseholdFilter] = useState(initialHousehold)
  const [limit, setLimit] = useState(pageSize)
  const listHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (initialHousehold) listHeading.current?.focus()
  }, [initialHousehold])
  const [busy, setBusy] = useState(false)
  // Which household the last action was for, so its result shows on that card.
  const [noticeAt, setNoticeAt] = useState('')
  // The link it was for, if any: its result shows under that link's buttons instead of floating over them.
  const [noticeLink, setNoticeLink] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [hint, setHint] = useState('')
  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }

  async function load(signal?: AbortSignal) {
    const [data, guests, followUps] = await Promise.all([request<OrganizerData>(path, undefined, signal),
      request<Guest[]>(weddingPath + '/guests', undefined, signal), request<FollowUp[]>(followUpPath, undefined, signal)])
    if (signal?.aborted) return
    const replaced = data.links.filter(link => link.revision > (linkVersions.current[link.id] ?? Infinity)).map(link => link.id)
    if (replaced.length) {
      for (const link of replaced) delete linkVersions.current[link]
      setLinks(current => Object.fromEntries(Object.entries(current).filter(([link]) => !replaced.includes(link))))
    }
    setData(data)
    setGuests(guests)
    setFollowUps(followUps)
  }
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).catch(error => { if (!controller.signal.aborted) setError(message(error)) })
    return () => controller.abort()
  }, [path, request, attempt])

  function notify(at: string, { feedback = '', hint = '', error = '', link = '' }: { feedback?: string; hint?: string; error?: string; link?: string }) {
    setNoticeAt(at)
    setNoticeLink(link)
    setFeedback(feedback)
    setHint(hint)
    setError(error)
  }
  // On a card the saved message floats over the replies, so it clears itself. Errors stay.
  useEffect(() => {
    if (!feedback || !noticeAt || noticeLink) return
    const timer = window.setTimeout(() => setFeedback(''), 6000)
    return () => window.clearTimeout(timer)
  }, [feedback, noticeAt, noticeLink])
  // Runs one change, then reloads. The operation returns what to say when it worked.
  async function perform(at: string, operation?: () => Promise<string>) {
    setBusy(true)
    notify(at, {})
    let done = ''
    try {
      if (operation) done = await operation()
      setFeedback(done)
      await load()
      return true
    } catch (error) {
      setError(done ? 'The change was saved. Refresh the page to see the latest records.' : message(error))
      return !!done
    } finally { setBusy(false) }
  }
  async function change(at: string, link: RSVPLink, action: LinkAction) {
    if (action === 'revoke' && !window.confirm('Revoke this RSVP link? Guests will lose access.')) return
    if (action === 'replace' && !window.confirm('Replace this RSVP link? The previous address will stop working.')) return
    await perform(at, async () => {
      setNoticeLink(link.id)
      const result = await request<{ id: string; url: string } | undefined>(path + '/links/' + link.id, { action, revision: link.revision })
      if (action === 'resend') keepAddress(link.id, result?.url ?? '', link.revision)
      else if (action === 'revoke' || action === 'replace') keepAddress(link.id, result?.url ?? '', link.revision + 1)
      else if (link.id in linkVersions.current) linkVersions.current[link.id] = link.revision + 1
      return { revoke: 'RSVP link revoked.', replace: 'New RSVP link created. It has not been sent yet.', sent: 'Marked as sent.', unsent: 'Marked as not sent.',
        resend: link.sentAt ? 'Ready to send again. The link they already have still works.' : 'Ready to send.' }[action]
    })
  }

  const replies = data?.invitations ?? []
  const totals = functions.map(fn => {
    const invited = replies.filter(row => row.functionId === fn.id && !row.hiddenFromGuest)
    return [fn.name, dayAndTime(wedding.timeZone).format(new Date(fn.startsAt)), invited.length,
      ...(['attending', 'pending', 'declined'] as const).map(status => invited.filter(row => row.status === status).length)]
  })
  const headings = ['Function', 'Starts', 'Invited', 'Attending', 'Awaiting reply', 'Declined']
  const days = [...new Set(functions.map(fn => weddingDay(fn.startsAt, wedding.timeZone)))].sort()
  const toApply = data?.travel.filter(row => !row.applied).length ?? 0

  const groups = new Map<string, Guest[]>()
  for (const guest of guests) groups.set(rsvpGroupKey(guest), [...groups.get(rsvpGroupKey(guest)) ?? [], guest])
  const invitationsByGuest = new Map<string, OrganizerInvitation[]>()
  for (const row of replies) invitationsByGuest.set(row.guestId, [...invitationsByGuest.get(row.guestId) ?? [], row])
  const households: Household[] = [...groups].map(([key, members]) => {
    const invitations = members.flatMap(guest => invitationsByGuest.get(guest.id) ?? [])
    const householdLinks = (data?.links ?? []).filter(link => invitations.some(row => row.linkId === link.id))
    const contacts = new Set(members.map(guest => guest.workbookId))
    return { key, label: members[0].household.trim() || members[0].name, guests: members, invitations, links: householdLinks,
      followUps: followUps.filter(record => contacts.has(record.guestLinks?.[0] ?? '')), stage: householdStage(invitations, householdLinks) }
  }).sort((a, b) => a.label.localeCompare(b.label))
  const today = localDay(wedding.timeZone)
  const isDue = (household: Household) => household.followUps.some(record => record.values[4] && record.values[4] <= today)
  const inView = (household: Household, view: Stage | 'due' | '') => !view || (view === 'due' ? isDue(household) : household.stage === view)
  const summary = ([['', 'All'], ['none', stageLabels.none], ['unsent', stageLabels.unsent], ['stopped', stageLabels.stopped],
    ['waiting', stageLabels.waiting], ['replied', stageLabels.replied], ['due', 'Follow-up due']] as const)
    .map(([value, label]) => ({ value, label, count: households.filter(household => inView(household, value)).length }))
    .filter(({ value, count }) => !value || count > 0 || value === view)
  const matching = (household: Household) => functionFilter || statusFilter ? household.invitations.filter(row =>
    (!functionFilter || row.functionId === functionFilter) && (!statusFilter || row.status === statusFilter)) : []
  const wanted = search.trim().toLowerCase()
  const visible = households.filter(household => inView(household, view) && (!householdFilter || household.key === householdFilter) &&
    (!wanted || [household.label, ...household.guests.map(guest => guest.name)].some(name => name.toLowerCase().includes(wanted))) &&
    (!(functionFilter || statusFilter) || matching(household).length > 0))
  const filtering = !!(search || view || functionFilter || statusFilter || householdFilter)
  const notices = <>
    <ErrorNotice onRetry={data ? undefined : retry}>{error}</ErrorNotice>
    <SavedNotice>{feedback}</SavedNotice>
    <HintNotice>{hint}</HintNotice>
  </>
  // A change can move the household out of the list being looked at.
  const noticeOnCard = visible.slice(0, limit).some(household => household.key === noticeAt)

  return <div className="workspace-rsvp">
    <p>Invite each household to its functions, send the link, then follow replies in one place. Replies also update each guest’s RSVP in the Guest List.</p>
    {!data && !error && <LoadingNotice>Loading guest RSVPs…</LoadingNotice>}
    {!noticeOnCard && notices}
    <details className="focus-card guest-page-editor">
      <summary>Invitation design and shared schedule</summary>
      <WorkspaceGuestPage path={path} wedding={wedding} functions={functions} onSavedDesign={setSavedDesign} invitationHref={invitationHref} />
    </details>
    <details className="focus-card guest-page-editor">
      <summary>Headcounts by function</summary>
      <button className="focus-secondary" disabled={!data || busy} onClick={() => void perform('')}><Icon name="refresh" />Refresh replies</button>
      {data && functions.length > 0 && <>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Function headcounts"><table className="imported-records">
          <thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{totals.map((row, index) => <tr key={functions[index].id}>{row.map((value, column) => <td key={headings[column]}>{value}</td>)}</tr>)}</tbody>
        </table></div>
        <button className="focus-secondary" onClick={() => exportCounts([headings, ...totals])}><Icon name="download" />Download headcounts CSV</button>
        <details><summary>Confirmed guests by day</summary>
          {days.map(day => {
            const attending = new Set(replies.filter(row => !row.hiddenFromGuest && row.status === 'attending' &&
              weddingDay(row.startsAt, wedding.timeZone) === day).map(row => row.guestId))
            return <p key={day}>{displayDay(day)} · {attending.size} {attending.size === 1 ? 'guest' : 'guests'}</p>
          })}
        </details>
      </>}
    </details>
    {!!data?.travel.length && <details className="focus-card guest-page-editor">
      <summary>Arrival plans from guests{toApply > 0 && ' · ' + toApply + ' to check'}</summary>
      <p>Check each reply, then apply it: the guest’s dates, arrival place, pickup and accommodation answers go into the Guest List,
        where the pickup and room plans use them. Answers the guest left blank keep what you have.</p>
      {data.travel.map(row => <div className="focus-item" key={row.guestId}><span><strong>{row.guest}</strong>
        <small>{[row.arrivalDate ? 'Arrives ' + displayDay(row.arrivalDate) : 'Date pending', row.arrivalTime, row.arrivalPlace && 'At ' + row.arrivalPlace, row.departureDate && 'Leaves ' + displayDay(row.departureDate),
          'Pickup ' + (row.pickup || 'pending'), 'Accommodation ' + (row.stay || 'pending')].filter(Boolean).join(' · ')}</small>
        {row.updatedAt && <small>Updated {dayAndTime(wedding.timeZone).format(new Date(row.updatedAt))}</small>}</span>
        <span className="focus-actions">
          {row.applied ? <small>Applied to the Guest List</small>
            : <button type="button" className="focus-secondary" disabled={busy || preview} onClick={() => void perform('', async () => {
              await request(path + '/travel/' + row.guestId, { revision: row.revision })
              return row.guest + '’s travel plans are in the Guest List.'
            })}>Apply to guest</button>}
          <a href={guestsHref + (guestsHref.includes('?') ? '&' : '?') + 'guest=' + encodeURIComponent(row.guest)}>Review guest</a>
        </span>
      </div>)}
    </details>}
    {data && <section className="rsvp-households"><h2 ref={listHeading} tabIndex={-1}>Households</h2>
      {!guests.length && <EmptyNotice>No guests yet. <a href={guestsHref}>Add guests to the Guest List</a> to invite them.</EmptyNotice>}
      {!preview && <RSVPWhatsApp key={'whatsapp-' + wedding.id} path={path} request={request} timeZone={wedding.timeZone} households={households} reload={() => load()} />}
      {!preview && <RSVPQueue key={wedding.id} path={path} request={request} wedding={wedding} functions={functions} households={households} addresses={links}
        onAddress={keepAddress} onSent={link => { if (link.id in linkVersions.current) linkVersions.current[link.id] = link.revision + 1 }} reload={() => load()} />}
      {guests.length > 0 && <>
        <div className="guest-summary" role="group" aria-label="Households by RSVP stage">
          {summary.map(({ value, label, count }) => <button type="button" className="focus-secondary" key={value} aria-pressed={view === value}
            onClick={() => { setView(value); setLimit(pageSize) }}><strong>{count}</strong> {label}</button>)}
        </div>
        <div className="focus-card focus-filters">
          <label className="focus-field">Find household or guest<input type="search" value={search} autoComplete="off" onChange={event => setSearch(event.target.value)} /></label>
          <label className="focus-field">Function<select value={functionFilter} onChange={event => setFunctionFilter(event.target.value)}>
            <option value="">All functions</option>{functions.map(fn => <option key={fn.id} value={fn.id}>{fn.name}</option>)}
          </select></label>
          <label className="focus-field">Reply status<select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value="">All replies</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <div className="filter-summary"><p role="status">{visible.length} of {households.length} households{householdFilter && ' · Opened from RSVP Follow-up'}</p>
            <button type="button" className="focus-secondary" disabled={!filtering} onClick={() => {
              setSearch(''); setView(''); setFunctionFilter(''); setStatusFilter(''); setHouseholdFilter('')
            }}>Clear filters</button></div>
        </div>
        {!visible.length && <EmptyNotice>No households match these filters.</EmptyNotice>}
        <div className="focus-record-grid">{visible.slice(0, limit).map(household => <RSVPHousehold key={household.key} household={household}
          wedding={wedding} functions={functions} people={people} design={savedDesign} addresses={links} matching={matching(household)} busy={busy}
          notice={noticeAt === household.key && (error || feedback || hint) && notices} noticeLink={noticeLink} startOpen={household.key === initialHousehold} functionsHref={functionsHref} followUpHref={followUpHref}
          onCreate={invitations => void perform(household.key, async () => {
            const result = await request<{ id: string; url: string }>(path, { invitations })
            keepAddress(result.id, result.url, 1)
            setNoticeLink(result.id)
            return 'RSVP link created. It has not been sent yet.'
          })}
          onLink={(link, action) => void change(household.key, link, action)}
          onReply={(row, status) => void perform(household.key, async () => {
            await request<void>(path + '/replies/' + row.id, { status, revision: row.revision })
            return 'Reply saved for ' + row.guest + '.'
          })}
          onFollowUp={(record, body) => perform(household.key, async () => {
            await request(followUpPath + '/' + (record?.id ?? 'new'), body)
            return 'Follow-up saved.'
          })}
          onCopy={(link, copied) => notify(household.key, copied ? { link: link.id, feedback: 'RSVP link copied. Mark it as sent once you have shared it.' } : { link: link.id, hint: 'Select and copy the private link above.' })} />)}</div>
        {visible.length > limit && <button type="button" className="focus-secondary" onClick={() => setLimit(count => count + pageSize)}>
          Show {Math.min(pageSize, visible.length - limit)} more households</button>}
      </>}
    </section>}
  </div>
}
