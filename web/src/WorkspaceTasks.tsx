import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Plan, Task } from './Workspace'
import { EmptyNotice } from './Notices'
import { localDay, shownDate } from './WorkspaceGuests'
import { useWorkspaceData } from './WorkspaceData'
import { Icon } from './Icons'

type View = '' | 'overdue' | 'unassigned'

// Tasks with the reader's own first, then what needs someone, then each teammate's.
// update answers whether the change was saved.
export function WorkspaceTasks({ plan, busy, preview, workbookView, update, inviteHref }: {
  plan: Plan; busy: boolean; preview: boolean; workbookView: boolean
  update: (action: string, body: object) => Promise<boolean>; inviteHref?: string
}) {
  const { wedding, people, functions, tasks } = plan
  const { links } = useWorkspaceData()
  const organizer = wedding.role !== 'family'
  const today = localDay(wedding.timeZone)
  const [view, setView] = useState<View>('')
  // Tasks finished on this visit stay where they were, so a slip is easy to undo.
  const [finished, setFinished] = useState<string[]>([])

  const isOverdue = (task: Task) => !task.done && !!task.due && task.due < today
  const inView = (task: Task) => view === 'overdue' ? isOverdue(task) : view === 'unassigned' ? !task.done && !task.assignee : true
  const listed = tasks.filter(task => inView(task) || (task.done && finished.includes(task.id)))
  const mine = listed.filter(task => task.assignee === wedding.personId)
  const help = listed.filter(task => task.claimable && !task.assignee && !task.done)
  const unassigned = organizer ? listed.filter(task => !task.assignee && !help.includes(task)) : []
  const open = tasks.filter(task => !task.done).length
  const count = (items: Task[]) => {
    const overdue = items.filter(isOverdue).length
    return items.filter(task => !task.done).length + ' open' + (overdue ? ' · ' + overdue + ' overdue' : '')
  }
  const team = !organizer ? [] : people.filter(person => person.id !== wedding.personId)
    .map(person => ({ person, items: listed.filter(task => task.assignee === person.id) })).filter(({ items }) => items.length)
    .sort((a, b) => b.items.filter(isOverdue).length - a.items.filter(isOverdue).length || a.person.name.localeCompare(b.person.name))
  const views: [View, string, number][] = [['', 'Open', open], ['overdue', 'Overdue', tasks.filter(isOverdue).length],
    ['unassigned', 'No owner', tasks.filter(task => !task.done && !task.assignee).length]]

  const withAccess = (person?: Plan['people'][number]) => !person ? 'Unknown person' : person.name + (organizer && !preview && !person.joined ? ', not joined' : '')
  const ownerName = (task: Task) => !task.assignee ? 'No owner' : task.assignee === wedding.personId ? 'You'
    : withAccess(people.find(person => person.id === task.assignee))
  const status = (task: Task) => {
    const [state, label] = task.done ? ['done', 'Done'] : isOverdue(task) ? ['overdue', 'Overdue'] : task.due === today ? ['today', 'Due today'] : ['open', 'Open']
    return <span className="focus-chip" data-task={state}>{label}</span>
  }
  const due = (task: Task) => task.due ? 'Due ' + shownDate(task.due) : 'No due date'

  async function setDone(task: Task, done: boolean) {
    if (await update('complete', { task: task.id, revision: task.revision, done })) {
      setFinished(ids => done ? [...ids, task.id] : ids.filter(id => id !== task.id))
    }
  }

  const action = (task: Task, claim: boolean) => {
    const about = <span className="focus-sr-only"> {task.title}</span>
    return claim ? <button type="button" disabled={busy || preview} className="focus-secondary" onClick={() => void update('claim', { task: task.id })}>I’ll do it{about}</button>
      : <button type="button" disabled={busy || preview} className="focus-secondary" onClick={() => void setDone(task, !task.done)}>
        {!task.done && <Icon name="check" />}{!task.done ? 'Mark done' : finished.includes(task.id) ? 'Undo' : 'Reopen'}{about}</button>
  }
  const reassign = (task: Task) => organizer && !preview && !task.done && <details className="focus-completed">
    <summary>{task.assignee ? 'Reassign' : 'Assign'}<span className="focus-sr-only"> {task.title}</span></summary>
    <form key={task.revision} onSubmit={event => {
      event.preventDefault()
      void update('reassign', { task: task.id, revision: task.revision, assignee: String(new FormData(event.currentTarget).get('assignee') ?? '') || null })
    }}>
      <label className="focus-field">Assign to<select name="assignee" defaultValue={task.assignee ?? ''} disabled={busy}>
        <option value="">No owner</option>{people.map(person => <option key={person.id} value={person.id}>
          {person.name}{person.id === wedding.personId ? ' (me)' : !preview && !person.joined ? ', not joined' : ''}</option>)}
      </select></label>
      <button disabled={busy} className="focus-secondary"><Icon name="check" />Save owner</button>
    </form>
  </details>
  // What finishing a task changed: the open count, and the client's page when the task is one of its milestones.
  const outcome = (task: Task) => task.done && finished.includes(task.id) && <p className="task-outcome" role="status">
    {open === 0 ? 'Nothing left open.' : open + (open === 1 ? ' task' : ' tasks') + ' still open.'}
    {task.shared && ' Your client’s shared progress shows this as complete.'}
    {task.shared && wedding.role === 'owner' && wedding.organization && <> <a href={links.agency + '?organization=' + encodeURIComponent(wedding.organization.id) + '&client=' + encodeURIComponent(wedding.id)}>Check your message to them</a></>}</p>

  const rows = (items: Task[], label: string, claim = false) => workbookView
    ? <div className="table-scroll" tabIndex={0} role="region" aria-label={label + ' table'}>
      <table className="imported-records"><thead><tr><th>Task</th><th>Status</th><th>Due</th><th>Owner</th><th>Action</th></tr></thead>
        <tbody>{items.map(task => <tr key={task.id}><td>{task.title}{task.shared && <small> · Shared with your client</small>}{outcome(task)}</td><td>{status(task)}</td><td>{task.due && shownDate(task.due)}</td><td>{ownerName(task)}</td>
          <td>{action(task, claim)}{reassign(task)}</td></tr>)}</tbody></table>
    </div>
    : <ul className="task-list">{items.map(task => <li key={task.id} className={task.done ? 'is-done' : undefined}>
      <div>
        <h3>{task.title}</h3>
        <p>{status(task)} <strong>{ownerName(task)}</strong> · {due(task)}</p>
        {(task.function || task.shared) && <p>{[functions.find(event => event.id === task.function)?.name, task.shared && 'Shared with your client'].filter(Boolean).join(' · ')}</p>}
        {outcome(task)}
      </div>
      <div className="task-actions">{action(task, claim)}{reassign(task)}</div>
    </li>)}</ul>

  // Open tasks, with the finished ones folded away underneath.
  const list = (items: Task[], label: string, claim = false) => {
    const current = items.filter(task => !task.done || finished.includes(task.id)), past = items.filter(task => !current.includes(task))
    return <>
      {current.length > 0 && rows(current, label, claim)}
      {past.length > 0 && <details className="focus-completed"><summary>{past.length} done</summary>{rows(past, label + ', done')}</details>}
    </>
  }
  const card = (title: string, items: Task[], content: ReactNode) => <section className="focus-card" aria-label={title}>
    <div className="focus-heading"><h2>{title}</h2><span className="focus-chip">{count(items)}</span></div>{content}</section>

  return <div className="task-sections">
    {organizer && <div className="guest-summary" role="group" aria-label="Tasks to show">{views.map(([value, label, total]) =>
      <button type="button" className="focus-secondary" key={value} aria-pressed={view === value} onClick={() => setView(value)}><strong>{total}</strong> {label}</button>)}</div>}
    {view !== 'unassigned' && card('My tasks', mine, <>
      {!mine.some(task => !task.done || finished.includes(task.id)) && <EmptyNotice>{view ? 'None of yours are overdue.' : 'Nothing open for you.'}</EmptyNotice>}
      {list(mine, 'My tasks')}</>)}
    {help.length > 0 && card('Help needed', help, list(help, 'Help needed', true))}
    {unassigned.length > 0 && card('No owner yet', unassigned, list(unassigned, 'No owner yet'))}
    {view === 'unassigned' && !help.length && !unassigned.length && <EmptyNotice>Every open task has an owner.</EmptyNotice>}
    {team.map(({ person, items }) => <div key={person.id}>{card(person.name, items, <>
      {!person.joined && !preview && items.some(task => !task.done) && <p className="task-not-joined">{person.name} doesn’t have access to this wedding, so can’t see these tasks.
        {inviteHref && <>{' '}<a href={inviteHref}>Invite</a></>}</p>}
      {list(items, person.name)}</>)}</div>)}
  </div>
}
