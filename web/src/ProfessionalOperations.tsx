import { useEffect, useState } from 'react'
import { workspaceRequest } from './WorkspaceData'
import { EmptyNotice, ErrorNotice, LoadingNotice } from './Notices'
import { displayDay as displayDate, dueSoonDays } from './financeLinks'
import './professional-phase2.css'

type Project = { id: string; name: string; date: string; open: number; overdue: number; dueSoon: number; unassigned: number; nextEvents: number; past: boolean; guests: number; confirmed: number; awaiting: number; unknown: number; team: string; money: boolean; duesLate: number; duesSoon: number; duesUndated: number }
type Task = { id: string; weddingId: string; weddingName: string; title: string; due: string; overdue: boolean; dueToday: boolean; revision: number; assignee: string }
type Event = { id: string; weddingId: string; weddingName: string; name: string; startsAt: string; localStart: string; timeZone: string }
type Due = { id: string; weddingId: string; weddingName: string; vendor: string; category: string; label: string; due: string; left: number; late: boolean; dueToday: boolean }
type Operations = { projects: Project[]; tasks: Task[]; events: Event[]; dues: Due[] }
const inr = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100)
const openWedding = (id: string) => '/#workspace/' + encodeURIComponent(id)
const vendorPayments = (id: string, show: string) => openWedding(id) + '/vendor-payments?show=' + show

export function ProfessionalOperations({ organizationId, revision }: { organizationId: string; revision: number }) {
  const [data, setData] = useState<Operations>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [projectFilter, setProjectFilter] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState('')
  const [taskError, setTaskError] = useState({ id: '', text: '' })
  // Tasks finished on this visit stay where they were, so a slip is easy to undo.
  const [finished, setFinished] = useState<Task[]>([])
  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<Operations>('/professional/organizations/' + encodeURIComponent(organizationId) + '/operations' + (projectFilter ? '?project=' + encodeURIComponent(projectFilter) : ''), undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(failure => { if (!controller.signal.aborted) { setData(undefined); setError(failure instanceof Error ? failure.message : 'Could not load operations.') } })
    // The list stays while it is checked again, so returning to this tab doesn't lose the place in it.
    const focused = () => setRefresh(value => value + 1)
    window.addEventListener('focus', focused)
    return () => { controller.abort(); window.removeEventListener('focus', focused) }
  }, [organizationId, revision, refresh, projectFilter])
  const projects = (data?.projects ?? []).filter(project => !projectFilter || project.id === projectFilter)
  const isFinished = (task: Task) => finished.some(done => done.id === task.id)
  const open = data?.tasks.filter(task => !isFinished(task)) ?? []
  const tasks = [...open, ...finished].filter(task => !projectFilter || task.weddingId === projectFilter)
    .sort((a, b) => a.due.localeCompare(b.due) || a.weddingId.localeCompare(b.weddingId) || a.id.localeCompare(b.id))
  const events = (data?.events ?? []).filter(event => !projectFilter || event.weddingId === projectFilter)
  const dues = data?.dues ?? []
  const seesMoney = projects.some(project => project.money)
  const owed = (field: 'duesLate' | 'duesSoon' | 'duesUndated') => projects.reduce((total, project) => total + project[field], 0)
  const sum = (field: 'overdue' | 'dueSoon' | 'unassigned' | 'nextEvents' | 'guests' | 'awaiting') => projects.filter(project => !(project.past && (field === 'guests' || field === 'awaiting'))).reduce((count, project) => count + project[field], 0)

  const overdue = tasks.filter(task => task.overdue)
  const soon = tasks.filter(task => !task.overdue)
  const query = search.trim().toLocaleLowerCase()
  const weddings = projects.filter(project => project.name.toLocaleLowerCase().includes(query))
  const current = weddings.filter(project => !project.past), past = weddings.filter(project => project.past)
  const reload = () => { setError(''); setTaskError({ id: '', text: '' }); setFinished([]); setRefresh(value => value + 1) }

  async function setDone(task: Task, done: boolean) {
    setBusy(task.id); setTaskError({ id: '', text: '' })
    try {
      const { revision } = await workspaceRequest<{ revision: number }>('/weddings/' + encodeURIComponent(task.weddingId) + '/complete', { task: task.id, revision: task.revision, done })
      setFinished(items => [...items.filter(item => item.id !== task.id), ...(done ? [{ ...task, revision }] : [])])
      // Until the list is read again, an undone task keeps the version it now has.
      if (!done) setData(current => current && { ...current, tasks: [...current.tasks.filter(item => item.id !== task.id), { ...task, revision }] })
    } catch (failure) {
      setTaskError({ id: task.id, text: failure instanceof Error ? failure.message : 'Could not save this change.' })
    }
    setBusy('')
    setRefresh(value => value + 1)
  }

  const taskRows = (items: Task[]) => <ul className="professional-project-list">{items.map(task => <li className="professional-project-item professional-deadline" key={task.id}>
    <div><strong>{task.title}</strong><p><a href={openWedding(task.weddingId) + '/family-responsibilities'}>{task.weddingName}</a> · {task.assignee || 'No owner'}</p></div>
    <div className="professional-deadline-actions">
      <span className={task.overdue && !isFinished(task) ? 'professional-deadline-late' : ''}>{isFinished(task) ? 'Done · ' : task.overdue ? 'Overdue · ' : task.dueToday ? 'Today · ' : ''}{displayDate(task.due)}</span>
      <button type="button" className="focus-secondary" disabled={busy !== ''} onClick={() => void setDone(task, !isFinished(task))}>
        {isFinished(task) ? 'Undo' : 'Mark done'}<span className="focus-sr-only"> {task.title}</span></button>
    </div>
    {/* Beside the task: the top of the list can be far off a phone's screen. */}
    {taskError.id === task.id && <div className="professional-deadline-error"><ErrorNotice>{taskError.text}</ErrorNotice></div>}
  </li>)}</ul>
  const weddingRows = (items: Project[]) => items.length > 0 && <ul className="professional-project-list">{items.map(project => <li className="professional-project-item" key={project.id}>
    <div className="professional-project-summary"><div><h4><a href={openWedding(project.id)}>{project.name}</a></h4><p>{displayDate(project.date)}</p></div>
      <a className="focus-secondary" href={openWedding(project.id)}>Open wedding</a></div>
    <p className="professional-workload">{project.open} open · {project.overdue > 0 ? <strong className="professional-deadline-late">{project.overdue} overdue</strong> : '0 overdue'} · {project.dueSoon} due soon · {project.nextEvents} upcoming events</p>
    <p className="professional-workload">{project.guests === 0 ? <a href={openWedding(project.id) + '/guests'}>Add the guest list</a> : <>{project.guests} guests · {project.confirmed} confirmed · {project.awaiting > 0 ? <a href={openWedding(project.id) + '/guests?rsvp=awaiting'}>{project.awaiting} awaiting reply</a> : 'none awaiting reply'}{project.unknown > 0 && ' · ' + project.unknown + ' with no RSVP status'}</>}</p>
    {project.duesLate + project.duesSoon > 0 && <p className="professional-workload"><a href={vendorPayments(project.id, 'due')}>Vendor payments</a>: {project.duesLate > 0 && <strong className="professional-deadline-late">{inr(project.duesLate)} late</strong>}{project.duesLate > 0 && project.duesSoon > 0 && ' · '}{project.duesSoon > 0 && inr(project.duesSoon) + ' due in ' + dueSoonDays + ' days'}</p>}
    {project.team && <p className="professional-workload">Team: {project.team}</p>}
  </li>)}</ul>

  return <section className="focus-card professional-operations">
    <div className="professional-projects-header">
      <div><h2>Dashboard</h2><p>What needs attention across your active weddings.</p></div>
      <button type="button" className="focus-secondary" onClick={reload}>Refresh</button>
    </div>
    <ErrorNotice onRetry={data ? undefined : reload}>{error}</ErrorNotice>
    {!data && !error && <LoadingNotice>Loading your weddings…</LoadingNotice>}
    {data && (data.projects.length === 0 ? <EmptyNotice>No active projects to show. Only weddings available to you appear here.</EmptyNotice> : <>
      {data.projects.length > 1 && <label className="focus-field professional-dashboard-filter">Show<select value={projectFilter} onChange={event => { setData(undefined); setProjectFilter(event.target.value) }}>
        <option value="">All active weddings</option>{data.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>}
      <div className="professional-operation-stats">
        <div className={sum('overdue') ? 'professional-overdue' : ''}><strong>{sum('overdue')}</strong><span>Overdue tasks</span></div>
        <div><strong>{sum('dueSoon')}</strong><span>Due today / next 7 days</span></div>
        <div><strong>{sum('unassigned')}</strong><span>Tasks with no owner</span></div>
        <div><strong>{sum('nextEvents')}</strong><span>Events in next 14 days</span></div>
        <div><strong>{sum('guests')}</strong><span>Guests</span></div>
        <div><strong>{sum('awaiting')}</strong><span>Guests awaiting reply</span></div>
      </div>
      <h3>Overdue</h3>
      {overdue.length ? taskRows(overdue) : <EmptyNotice>Nothing is overdue.</EmptyNotice>}
      <h3>Due today and in the next 7 days</h3>
      {soon.length ? taskRows(soon) : <EmptyNotice>{data.tasks.length === 50 ? 'Only the first 50 deadlines are listed, and all of them are overdue.' : 'No tasks are due in the next 7 days.'}</EmptyNotice>}
      {data.tasks.length === 50 && <p className="professional-help">Showing the first 50 deadlines. Open individual weddings for all tasks.</p>}
      {seesMoney && <>
        <h3>Vendor payments due</h3>
        {owed('duesLate') + owed('duesSoon') > 0 ? <p className="professional-workload">{owed('duesLate') > 0 && <><strong className="professional-deadline-late">{inr(owed('duesLate'))} late</strong> · </>}{inr(owed('duesSoon'))} due in the next {dueSoonDays} days</p>
          : <EmptyNotice>No vendor payments are late or due in the next {dueSoonDays} days.</EmptyNotice>}
        {dues.length > 0 && <ul className="professional-project-list">{dues.map(due => <li className="professional-project-item professional-deadline" key={due.id}>
          <div><strong>{due.vendor || due.category || 'Vendor'} · {inr(due.left)}</strong><p><a href={vendorPayments(due.weddingId, 'due')}>{due.weddingName}</a>{due.label && ' · ' + due.label}</p></div>
          <span className={due.late ? 'professional-deadline-late' : ''}>{due.late ? 'Late · ' : due.dueToday ? 'Today · ' : ''}{displayDate(due.due)}</span>
        </li>)}</ul>}
        {dues.length === 50 && <p className="professional-help">Showing the first 50 payments. The totals include all of them.</p>}
        {owed('duesUndated') > 0 && <p className="professional-help">{inr(owed('duesUndated'))} more is owed with no due date. Add a final due date or payment stages to the contract to see it here.</p>}
      </>}
      <h3>Active weddings</h3>
      {projects.length > 1 && <label className="focus-field">Find a wedding<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Wedding name" /></label>}
      {weddings.length === 0 && <EmptyNotice>No weddings match this search.</EmptyNotice>}
      {weddings.length > 0 && current.length === 0 && <EmptyNotice>No upcoming weddings here.</EmptyNotice>}
      {weddingRows(current)}
      {past.length > 0 && <details className="focus-completed"><summary>{past.length} past {past.length === 1 ? 'wedding' : 'weddings'}</summary>{weddingRows(past)}</details>}
      <h3>Events in the next 14 days</h3>
      {events.length === 0 ? <EmptyNotice>No events in the next 14 days.</EmptyNotice> :
        <ul className="professional-project-list">{events.map(event => <li className="professional-project-item professional-deadline" key={event.id}>
          <div><strong>{event.name}</strong><p><a href={openWedding(event.weddingId)}>{event.weddingName}</a></p></div>
          <span>{displayDate(event.localStart.slice(0, 10))} · {event.localStart.slice(11)}<small className="professional-event-zone">{event.timeZone}</small></span>
        </li>)}</ul>}
      {data.events.length === 50 && <p className="professional-help">Showing the next 50 events. Open individual weddings for all events.</p>}
      <p className="professional-help">Dates use each venue's time zone. Finished tasks and refunded or expired weddings are left out. Staff see only the weddings assigned to them. No owner means nobody who can open the wedding has the task.</p>
    </>)}
  </section>
}
