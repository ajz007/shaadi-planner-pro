import { useEffect, useState } from 'react'
import { EmptyNotice, ErrorNotice, LoadingNotice } from './Notices'
import { useAgencyTasks } from './ProfessionalTasks'
import type { AgencyTask } from './ProfessionalTasks'
import { useWorkspaceData } from './WorkspaceData'
import './professional-phase2.css'
import { Icon } from './Icons'

// Everything one person has to do across the agency's weddings. New tasks come first until they say they've seen them.
export function ProfessionalMyWork({ organizationId, onAlertsChange }: { organizationId: string; onAlertsChange: (alerts: { late?: number; new: number }) => void }) {
  const { request: workspaceRequest } = useWorkspaceData()
  const path = '/professional/organizations/' + encodeURIComponent(organizationId) + '/my-work'
  const [data, setData] = useState<{ tasks: AgencyTask[]; more: boolean }>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<{ tasks: AgencyTask[]; more: boolean }>(path, undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return
      setData(result); setError('')
      // New tasks come first, so the 200 listed hold them all. Late ones may be cut off, and then keep their count.
      onAlertsChange({ new: result.tasks.filter(task => task.new).length, ...!result.more && { late: result.tasks.filter(task => task.overdue).length } })
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load your tasks.') })
    const again = () => setRefresh(value => value + 1)
    window.addEventListener('focus', again)
    return () => { controller.abort(); window.removeEventListener('focus', again) }
  }, [path, refresh]) // eslint-disable-line react-hooks/exhaustive-deps
  const { all, rows, reset } = useAgencyTasks(data?.tasks ?? [], {
    restore: task => setData(current => current && { ...current, tasks: [...current.tasks.filter(item => item.id !== task.id), task] }),
    reload: () => setRefresh(value => value + 1), showAssignee: false,
  })
  const unseen = all.filter(task => task.new)
  async function seen() {
    setBusy(true); setError('')
    try {
      await workspaceRequest(path + '/seen', { tasks: unseen.map(task => task.id) })
      reset()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save this change.') }
    setBusy(false)
    setRefresh(value => value + 1)
  }
  const known = all.filter(task => !task.new)
  const groups = [['Overdue', known.filter(task => task.overdue)], ['Due today and in the next 7 days', known.filter(task => task.soon)],
    ['Later', known.filter(task => task.due && !task.overdue && !task.soon)], ['No due date', known.filter(task => !task.due)]] as const
  return <section className="focus-card professional-operations">
    <div className="professional-projects-header">
      <div><h2>My work</h2><p>Your open tasks across all your active weddings.</p></div>
      <button type="button" className="focus-secondary" onClick={() => { setError(''); reset(); setRefresh(value => value + 1) }}><Icon name="refresh" />Refresh</button>
    </div>
    <ErrorNotice onRetry={data ? undefined : () => { setError(''); setRefresh(value => value + 1) }}>{error}</ErrorNotice>
    {!data && !error && <LoadingNotice>Loading your tasks…</LoadingNotice>}
    {data && all.length === 0 && <EmptyNotice>Nothing is assigned to you right now.</EmptyNotice>}
    {unseen.length > 0 && <section className="professional-new-tasks" aria-label="New for you">
      <div className="professional-projects-header"><div><h3>New for you</h3><p>Assigned to you since you last checked.</p></div>
        <button type="button" disabled={busy} onClick={() => void seen()}>Got it</button></div>
      {rows(unseen)}
    </section>}
    {groups.map(([title, items]) => items.length > 0 && <div key={title}><h3>{title}</h3>{rows(items)}</div>)}
    {data?.more && <p className="professional-help">Showing your first 200 tasks.</p>}
  </section>
}
