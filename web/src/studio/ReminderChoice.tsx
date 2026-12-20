import { useState } from 'react'
import { useWorkspaceData } from '../WorkspaceData'

export type InvitationReminder = { enabled: boolean }

// One email about an unfinished invitation, only for organizers who tick the
// box. The server offers it while the invitation is unpaid and unpublished.
export function ReminderChoice({ path, reminder, onChange }: {
  path: string; reminder: InvitationReminder; onChange: (reminder: InvitationReminder) => void
}) {
  const { request } = useWorkspaceData()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(enabled: boolean) {
    setBusy(true)
    setError('')
    try {
      onChange(await request<InvitationReminder>(path + '/invitation/reminder', { enabled }))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change the reminder.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="focus-card studio-reminder" aria-labelledby="studio-reminder-title">
    <h2 id="studio-reminder-title">Finishing it later?</h2>
    <label className="inv-editor-toggle"><input type="checkbox" checked={reminder.enabled} disabled={busy}
      aria-describedby="studio-reminder-note" onChange={event => void save(event.target.checked)} />Email me one reminder about this invitation</label>
    <p id="studio-reminder-note" className="studio-video-note">{reminder.enabled
      ? 'We’ll write to the Google address you signed in with, about 3 days after your last change, if it’s still unfinished. Untick to cancel.'
      : 'One email to the Google address you signed in with, about 3 days after your last change. No offers.'}</p>
    {error && <p role="alert">{error}</p>}
  </section>
}
