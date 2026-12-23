import { useEffect, useState } from 'react'
import { workspaceRequest } from './WorkspaceData'
import { EmptyNotice, ErrorNotice, LoadingNotice } from './Notices'
import './professional-phase2.css'

type Project = { id: string; name: string; date: string; open: number; overdue: number; dueSoon: number; unassigned: number; nextEvents: number }
type Task = { id: string; weddingId: string; weddingName: string; title: string; due: string; overdue: boolean; dueToday: boolean; assignee: string }
type Event = { id: string; weddingId: string; weddingName: string; name: string; startsAt: string; localStart: string; timeZone: string }
type Operations = { projects: Project[]; tasks: Task[]; events: Event[] }
const openWedding = (id: string) => '/#workspace/' + encodeURIComponent(id)
const displayDate = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))

export function ProfessionalOperations({ organizationId, revision }: { organizationId: string; revision: number }) {
  const [data, setData] = useState<Operations>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [projectFilter, setProjectFilter] = useState('')
  const [search, setSearch] = useState('')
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
  const tasks = (data?.tasks ?? []).filter(task => !projectFilter || task.weddingId === projectFilter)
  const events = (data?.events ?? []).filter(event => !projectFilter || event.weddingId === projectFilter)
  const sum = (field: 'overdue' | 'dueSoon' | 'unassigned' | 'nextEvents') => projects.reduce((count, project) => count + project[field], 0)

  const overdue = tasks.filter(task => task.overdue)
  const soon = tasks.filter(task => !task.overdue)
  const query = search.trim().toLocaleLowerCase()
  const weddings = projects.filter(project => project.name.toLocaleLowerCase().includes(query))
  const reload = () => { setError(''); setRefresh(value => value + 1) }

  const taskRows = (items: Task[]) => <ul className="professional-project-list">{items.map(task => <li className="professional-project-item professional-deadline" key={task.id}>
    <div><strong>{task.title}</strong><p><a href={openWedding(task.weddingId) + '/family-responsibilities'}>{task.weddingName}</a> · {task.assignee || 'No active assignee'}</p></div>
    <span className={task.overdue ? 'professional-deadline-late' : ''}>{task.overdue ? 'Overdue · ' : task.dueToday ? 'Today · ' : ''}{displayDate(task.due)}</span>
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
        <div><strong>{sum('unassigned')}</strong><span>No active assignee</span></div>
        <div><strong>{sum('nextEvents')}</strong><span>Events in next 14 days</span></div>
      </div>
      <h3>Overdue</h3>
      {overdue.length ? taskRows(overdue) : <EmptyNotice>Nothing is overdue.</EmptyNotice>}
      <h3>Due today and in the next 7 days</h3>
      {soon.length ? taskRows(soon) : <EmptyNotice>{data.tasks.length === 50 ? 'Only the first 50 deadlines are listed, and all of them are overdue.' : 'No tasks are due in the next 7 days.'}</EmptyNotice>}
      {data.tasks.length === 50 && <p className="professional-help">Showing the first 50 deadlines. Open individual weddings for all tasks.</p>}
      <h3>Active weddings</h3>
      {projects.length > 1 && <label className="focus-field">Find a wedding<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Wedding name" /></label>}
      {weddings.length === 0 && <EmptyNotice>No weddings match this search.</EmptyNotice>}
      <ul className="professional-project-list">{weddings.map(project => <li className="professional-project-item" key={project.id}>
        <div className="professional-project-summary"><div><h4><a href={openWedding(project.id)}>{project.name}</a></h4><p>{displayDate(project.date)}</p></div>
          <a className="focus-secondary" href={openWedding(project.id)}>Open wedding</a></div>
        <p className="professional-workload">{project.open} open · {project.overdue > 0 ? <strong className="professional-deadline-late">{project.overdue} overdue</strong> : '0 overdue'} · {project.dueSoon} due soon · {project.nextEvents} upcoming events</p>
      </li>)}</ul>
      <h3>Events in the next 14 days</h3>
      {events.length === 0 ? <EmptyNotice>No events in the next 14 days.</EmptyNotice> :
        <ul className="professional-project-list">{events.map(event => <li className="professional-project-item professional-deadline" key={event.id}>
          <div><strong>{event.name}</strong><p><a href={openWedding(event.weddingId)}>{event.weddingName}</a></p></div>
          <span>{displayDate(event.localStart.slice(0, 10))} · {event.localStart.slice(11)}<small className="professional-event-zone">{event.timeZone}</small></span>
        </li>)}</ul>}
      {data.events.length === 50 && <p className="professional-help">Showing the next 50 events. Open individual weddings for all events.</p>}
      <p className="professional-help">Dates use each venue's time zone. Completed tasks, refunded or expired weddings, and projects outside your organization assignments are excluded (owners see all active organization projects). No active assignee means no assigned person with current wedding membership.</p>
    </>)}
  </section>
}
