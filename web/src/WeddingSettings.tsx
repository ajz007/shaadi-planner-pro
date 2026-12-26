import { useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from './Icons'
import { ErrorNotice, SavedNotice } from './Notices'
import { displayDay, displayValue, inr } from './planFormat'
import { localDate } from './studio/WeddingDate'
import type { Plan } from './Workspace'
import { useWorkspaceData } from './WorkspaceData'

// The planner's own copies of these are above; the workbook's would show what they were on the day of the import.
const live = ['Wedding Name', 'Wedding Date', 'Time Zone', 'Days Until Wedding']

/** The wedding's name and date, and what else an imported workbook said about it. */
export function WeddingSettings({ wedding, imported = [], onChanged }: { wedding: Plan['wedding']; imported?: string[][]; onChanged: () => Promise<unknown> }) {
  const { request, preview } = useWorkspaceData()
  const path = '/weddings/' + wedding.id
  const [name, setName] = useState(wedding.name)
  const [date, setDate] = useState(wedding.date)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const renamed = name.trim() !== wedding.name
  const moved = date !== wedding.date
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setSaved(''); setError('')
    const done: string[] = []
    try {
      if (renamed) { await request(path + '/name', { name: name.trim() }); done.push('Name saved.') }
      if (moved) { await request(path + '/date', { date }); done.push('Date saved, and your functions moved with it.') }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save the change.') }
    // One of the two may have been saved before the other was refused.
    if (done.length) {
      setSaved(done.join(' '))
      await onChanged().catch(() => setSaved(done.join(' ') + ' Reload the page to see it everywhere.'))
    }
    setBusy(false)
  }
  const others = imported.filter(([label, value]) => !live.includes(label) && value)
  return <>
    <form className="focus-card wedding-settings" onSubmit={event => void save(event)}>
      <h2>Name and date</h2>
      <SavedNotice>{saved}</SavedNotice>
      <ErrorNotice>{error}</ErrorNotice>
      <fieldset className="workspace-fields" disabled={busy || preview}>
        <label className="focus-field">Wedding name<input value={name} required maxLength={120} onChange={event => setName(event.target.value)} />
          <small>If the couple’s names aren’t filled in on your digital invitation, guests see this name there, and a change shows straight away.</small></label>
        {/* A date already past stays allowed while only the name changes. */}
        <label className="focus-field">Wedding date<input type="date" value={date} required min={moved ? localDate() : undefined} max={moved ? localDate(2) : undefined}
          onChange={event => setDate(event.target.value)} /></label>
        {moved && date && <div className="focus-note" role="note"><p>Moving from {displayDay(wedding.date)} to {displayDay(date)}:</p><ul>
          <li>Functions move by the same number of days and keep their times. Guests see the new date straight away.</li>
          <li>Run sheet activities, pickups, rooms, tasks, and the times people and items are needed at a function keep their old dates. Check those.</li>
          {date > wedding.date && <li>Guest links you already made still end on their old date. Guest RSVP shows when each one ends. If that is too early, replace the link there and send the new one.</li>}
          <li>WhatsApp videos you already made show the old date. Make them again.</li>
        </ul></div>}
        <p className="focus-note">Times are shown in {wedding.timeZone}.</p>
        <div className="focus-actions"><button disabled={!name.trim() || !date || (!renamed && !moved)}><Icon name="check" />{busy ? 'Saving…' : 'Save changes'}</button></div>
      </fieldset>
    </form>
    {others.length > 0 && <section className="focus-card"><h2>From your workbook</h2>
      <dl className="focus-record-details">{others.map(([label, value]) => <div key={label}><dt>{label}</dt>
        <dd>{/budget/i.test(label) && Number.isFinite(Number(value)) ? inr(Number(value) * 100) : displayValue(value)}</dd></div>)}</dl></section>}
  </>
}
