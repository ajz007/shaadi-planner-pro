import { useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from '../WorkspaceData'

// The range the server accepts: today to two years ahead (India time is close enough to refuse early in the browser).
export function localDate(yearsAhead = 0) {
  const date = new Date()
  date.setFullYear(date.getFullYear() + yearsAhead)
  const pad = (value: number) => String(value).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

const dateLabel = (date: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))

// The wedding date, shown on the invitation's cover and in the videos. Moving
// it moves every function by the same number of days, at the same times.
export function WeddingDate({ weddingId, date, onChanged }: { weddingId: string; date: string; onChanged: (date: string) => Promise<void> | void }) {
  const { request, preview } = useWorkspaceData()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(date)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!value || value === date) { setEditing(false); return }
    setBusy(true)
    setMessage('')
    try {
      await request('/weddings/' + weddingId + '/date', { date: value })
      await onChanged(value)
      setEditing(false)
      setMessage('Date changed. Your functions moved with it. Make your WhatsApp videos again to show the new date.')
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : 'The date could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  return <fieldset className="inv-editor-box studio-wedding-date">
    <legend>Wedding date</legend>
    {!editing ? <p><strong>{date ? dateLabel(date) : 'Not set'}</strong>{' '}
      {!preview && <button type="button" className="studio-link" onClick={() => { setValue(date); setMessage(''); setEditing(true) }}>Change date</button>}</p>
      : <form onSubmit={event => void save(event)}>
        <label className="focus-field">New wedding date<input type="date" value={value} min={localDate()} max={localDate(2)} required onChange={event => setValue(event.target.value)} />
          <small>Your functions move by the same number of days and keep their times. Guests see the new date straight away.</small></label>
        <div className="focus-actions">
          <button type="button" className="focus-secondary" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
          <button disabled={busy || !value}>{busy ? 'Saving…' : 'Save date'}</button>
        </div>
      </form>}
    {message && <p role="status" className="inv-editor-hint">{message}</p>}
  </fieldset>
}
