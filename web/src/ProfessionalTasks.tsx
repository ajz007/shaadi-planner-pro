import { useState } from 'react'
import { displayDay } from './planFormat'
import { ErrorNotice } from './Notices'
import { useWorkspaceData } from './WorkspaceData'
import { Icon } from './Icons'

export type AgencyTask = { id: string; weddingId: string; weddingName: string; title: string; due: string; overdue: boolean; dueToday: boolean; revision: number; assignee: string; notJoined?: string; soon?: boolean; new?: boolean }
const byDue = (a: AgencyTask, b: AgencyTask) => (a.due || '9').localeCompare(b.due || '9') || a.weddingId.localeCompare(b.weddingId) || a.id.localeCompare(b.id)

// Tasks of several weddings that can be marked done in place. One finished on this visit stays where it was, so a slip is easy to undo.
export function useAgencyTasks(tasks: AgencyTask[], { restore, reload, showAssignee }: {
  // Puts an undone task back until the list is read again, with the version it now has.
  restore: (task: AgencyTask) => void; reload: () => void; showAssignee: boolean
}) {
  const { request: workspaceRequest, links } = useWorkspaceData()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState({ id: '', text: '' })
  const [finished, setFinished] = useState<AgencyTask[]>([])
  const isFinished = (task: AgencyTask) => finished.some(done => done.id === task.id)
  const all = [...tasks.filter(task => !isFinished(task)), ...finished].sort(byDue)
  const reset = () => { setError({ id: '', text: '' }); setFinished([]) }

  async function setDone(task: AgencyTask, done: boolean) {
    setBusy(task.id); setError({ id: '', text: '' })
    try {
      const { revision } = await workspaceRequest<{ revision: number }>('/weddings/' + encodeURIComponent(task.weddingId) + '/complete', { task: task.id, revision: task.revision, done })
      setFinished(items => [...items.filter(item => item.id !== task.id), ...(done ? [{ ...task, revision }] : [])])
      if (!done) restore({ ...task, revision })
    } catch (failure) {
      setError({ id: task.id, text: failure instanceof Error ? failure.message : 'Could not save this change.' })
    }
    setBusy('')
    reload()
  }

  const rows = (items: AgencyTask[]) => <ul className="professional-project-list">{items.map(task => <li className="professional-project-item professional-deadline" key={task.id}>
    <div><strong>{task.title}</strong><p><a href={links.wedding + encodeURIComponent(task.weddingId) + '/family-responsibilities'}>{task.weddingName}</a>{showAssignee && ' · ' + (task.assignee || (task.notJoined ? task.notJoined + ', not joined' : 'No owner'))}</p></div>
    <div className="professional-deadline-actions">
      <span className={task.overdue && !isFinished(task) ? 'professional-deadline-late' : ''}>{isFinished(task) ? 'Done · ' : task.overdue ? 'Overdue · ' : task.dueToday ? 'Today · ' : ''}{task.due ? displayDay(task.due) : 'No due date'}</span>
      <button type="button" className="focus-secondary" disabled={busy !== ''} onClick={() => void setDone(task, !isFinished(task))}>
        {!isFinished(task) && <Icon name="check" />}{isFinished(task) ? 'Undo' : 'Mark done'}<span className="focus-sr-only"> {task.title}</span></button>
    </div>
    {/* Beside the task: the top of the list can be far off a phone's screen. */}
    {error.id === task.id && <div className="professional-deadline-error"><ErrorNotice>{error.text}</ErrorNotice></div>}
  </li>)}</ul>
  return { all, rows, reset }
}
