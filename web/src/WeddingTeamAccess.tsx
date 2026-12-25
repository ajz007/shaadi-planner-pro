import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PlanningSection } from './FocusPages'
import { useWorkspaceData } from './WorkspaceData'
import type { ImportedSection } from './WorkspaceImport'
import { Icon } from './Icons'

export type FinanceAccess = 'none' | 'view' | 'edit'
type TeamMember = { personId: string; name: string; financeAccess: FinanceAccess; canInviteFamily: boolean }

function MemberAccess({ member, path }: { member: TeamMember; path: string }) {
  const { request } = useWorkspaceData()
  const [saved, setSaved] = useState(member.financeAccess)
  const [selection, setSelection] = useState(member.financeAccess)
  const [savedInviteAccess, setSavedInviteAccess] = useState(member.canInviteFamily)
  const [inviteAccess, setInviteAccess] = useState(member.canInviteFamily)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      const changes: { financeAccess?: FinanceAccess; canInviteFamily?: boolean } = {}
      if (selection !== saved) changes.financeAccess = selection
      if (inviteAccess !== savedInviteAccess) changes.canInviteFamily = inviteAccess
      await request(path + '/' + member.personId, changes)
      setSaved(selection)
      setSavedInviteAccess(inviteAccess)
      setFeedback('Access updated.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not update access.')
    } finally {
      setBusy(false)
    }
  }

  return <form className="focus-item" onSubmit={event => void save(event)}>
    <div>
      <label className="focus-field"><strong>{member.name}</strong>
        <span>Budget &amp; vendors access</span>
        <select aria-label={'Budget & vendors access for ' + member.name} value={selection} disabled={busy}
          onChange={event => { setSelection(event.target.value as FinanceAccess); setError(''); setFeedback('') }}>
          <option value="none">No access</option>
          <option value="view">View only</option>
          <option value="edit">Can edit</option>
        </select>
      </label>
      <label><input type="checkbox" checked={inviteAccess} disabled={busy}
        aria-label={'Allow ' + member.name + ' to invite family members'}
        onChange={event => { setInviteAccess(event.target.checked); setError(''); setFeedback('') }} /> Invite family members</label>
      {feedback && <small role="status">{feedback}</small>}
      {error && <small role="alert">{error}</small>}
    </div>
    <button type="submit" className="focus-secondary" disabled={busy || (selection === saved && inviteAccess === savedInviteAccess)}
      aria-label={'Save access for ' + member.name}><Icon name="check" />{busy ? 'Saving…' : 'Save access'}</button>
  </form>
}

export function WeddingTeamAccess({ weddingId }: { weddingId: string }) {
  const { request } = useWorkspaceData()
  const path = '/weddings/' + weddingId + '/team-access'
  const [members, setMembers] = useState<TeamMember[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void request<TeamMember[]>(path, undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) setMembers(data)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load the wedding team.')
    })
    return () => controller.abort()
  }, [path, request])

  return <section className="focus-card">
    <h2>Wedding team</h2>
    <p>Choose which co-organizers can access Budget &amp; vendors or invite family members to this wedding. Invite links expire after 24 hours.</p>
    {error ? <p role="alert">{error}</p> : !members ? <p role="status">Loading co-organizers…</p>
      : members.length === 0 ? <p>Co-organizers appear here after they accept their invite.</p>
      : members.map(member => <MemberAccess key={member.personId} member={member} path={path} />)}
  </section>
}

export function EmergencyContacts({ wedding, workbookView }: {
  wedding: { id: string; name: string }; workbookView: boolean
}) {
  const { request } = useWorkspaceData()
  const [contacts, setContacts] = useState<ImportedSection | null>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void request<ImportedSection | null>('/weddings/' + wedding.id + '/emergency-contacts', undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setContacts(data) })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load emergency contacts.')
      })
    return () => controller.abort()
  }, [request, wedding.id])

  if (error) return <p role="alert">{error}</p>
  if (contacts === undefined) return <p role="status">Loading emergency contacts…</p>
  if (!contacts?.rows.length) return <p>No emergency contacts have been imported for this wedding.</p>
  return <>
    <p className="focus-note">View only. These contacts came from the wedding workbook.</p>
    <PlanningSection section="Emergency Contacts" table={{ columns: contacts.columns, rows: contacts.rows.map(row => row.values) }}
      weddingName={wedding.name} workbookView={workbookView} />
  </>
}
