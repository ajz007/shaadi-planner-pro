import { useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { ProfessionalInvitationShare, invitationExpired, invitationExpiry } from './ProfessionalInvitationShare'
import type { TeamInvitation } from './ProfessionalInvitationShare'
import { calendarToday } from './ProfessionalProjects'
import type { ProfessionalWedding } from './ProfessionalProjects'

type Staff = { accountId: string; name: string }
const names = (people: string[]) => new Intl.ListFormat('en-IN').format(people)

export function ProfessionalTeam({ path, organization, staff, invitations, weddings, busy, mutate, onAssign }: {
  path: string; organization: string; staff: Staff[]; invitations: TeamInvitation[]; weddings: ProfessionalWedding[]; busy: boolean
  mutate: (action: () => Promise<void>, message: string) => Promise<void>; onAssign: () => void
}) {
  const { request: workspaceRequest } = useWorkspaceData()
  const [email, setEmail] = useState('')
  // Finished and refunded weddings don't count as work someone has.
  const live = weddings.filter(wedding => !wedding.exportOnly && wedding.date >= calendarToday(wedding.timeZone))
  const team = staff.map(member => ({ ...member, weddings: live.filter(wedding => wedding.assignedStaff?.includes(member.accountId)).map(wedding => wedding.name) }))
  const unassigned = team.filter(member => !member.weddings.length)
  const pending = invitations.filter(item => !invitationExpired(item.expiresAt)), expired = invitations.filter(item => invitationExpired(item.expiresAt))

  const inviteStaff = (address: string, done: string) => mutate(async () => {
    await workspaceRequest(path + '/invitations', { email: address })
    setEmail(current => current === address ? '' : current)
  }, done)
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void inviteStaff(email, 'Invitation saved, but not sent. Copy it, share it on WhatsApp or open an email draft below.')
  }
  const withdraw = (item: TeamInvitation) => <button className="focus-secondary" type="button" disabled={busy} aria-label={'Withdraw invitation for ' + item.email}
    onClick={() => void mutate(async () => {
      await workspaceRequest(path + '/invitations/' + encodeURIComponent(item.id) + '/revoke', {})
    }, 'Invitation withdrawn.')}>Withdraw</button>

  return <section className="focus-card professional-team">
    <h2>Team</h2>
    {unassigned.length > 0 && <div className="professional-unassigned-summary"><p><strong>{names(unassigned.map(member => member.name))}</strong> {unassigned.length === 1 ? 'has' : 'have'} no upcoming wedding.</p>
      {live.length > 0 && <button type="button" className="focus-secondary" onClick={onAssign}>Assign in Projects</button>}</div>}
    <h3>Invite someone</h3>
    <dl className="professional-invite-scope">
      <div><dt>Role</dt><dd>Staff</dd></div>
      <div><dt>Weddings</dt><dd>None until you assign them in Projects</dd></div>
      <div><dt>On an assigned wedding</dt><dd>Plans as a co-organizer. Starts without finance or permission to invite family</dd></div>
    </dl>
    <form onSubmit={invite} className="professional-invite-form">
      <label className="focus-field">Staff Google email<input placeholder="name@example.com" type="email" value={email}
        onChange={event => setEmail(event.target.value)} required maxLength={254} /></label>
      <button type="submit" disabled={busy || !email.trim()}>Invite staff</button>
    </form>
    <p className="professional-help">We don’t email the invitation: you share it yourself after saving. Only that verified Google email can accept it, within seven days.</p>
    {pending.length > 0 && <><h3>Pending invitations ({pending.length})</h3>
      <ul className="professional-team-list">{pending.map(item => <li key={item.id}>
        <div className="professional-invite-address"><strong>{item.email}</strong><ProfessionalInvitationShare invite={item} organization={organization} busy={busy} /></div>
        {withdraw(item)}
      </li>)}</ul></>}
    {expired.length > 0 && <><h3>Expired invitations ({expired.length})</h3>
      <ul className="professional-team-list">{expired.map(item => <li key={item.id}>
        <div className="professional-invite-address"><strong>{item.email}</strong><small>Expired {invitationExpiry(item.expiresAt)}</small></div>
        <div className="professional-invite-share-actions"><button type="button" className="focus-secondary" disabled={busy} aria-label={'Renew invitation for ' + item.email}
          onClick={() => void inviteStaff(item.email ?? '', 'Invitation renewed for seven days, but not sent. Share it below.')}>Renew</button>{withdraw(item)}</div>
      </li>)}</ul></>}
    <h3>Accepted, on your team ({staff.length})</h3>
    {staff.length === 0 && <p>No staff members yet.</p>}
    <ul className="professional-team-list">{[...unassigned, ...team.filter(member => member.weddings.length)].map(member => <li key={member.accountId}>
      <div><strong>{member.name}</strong>
        {member.weddings.length ? <small>{member.weddings.join(', ')}</small> : <small className="professional-unassigned">No upcoming wedding assigned</small>}</div>
      <button className="focus-secondary" type="button" disabled={busy} aria-label={'Remove ' + member.name}
        onClick={() => {
          if (window.confirm('Remove this staff member? Access granted by organization project assignments will be revoked. Independently granted wedding access will not change.')) {
            void mutate(async () => {
              await workspaceRequest(path + '/staff/' + encodeURIComponent(member.accountId) + '/remove', {})
            }, 'Staff member removed.')
          }
        }}>Remove</button>
    </li>)}</ul>
  </section>
}
