import { useEffect, useState } from 'react'
import { workspaceRequest } from './WorkspaceData'
import './professional-phase2.css'

type Project = { id: string; name: string; date: string; open: number; overdue: number; dueSoon: number; unassigned: number; nextEvents: number }
type Task = { id: string; weddingId: string; weddingName: string; title: string; due: string; overdue: boolean }
type Event = { id: string; weddingId: string; weddingName: string; name: string; startsAt: string; localStart: string; timeZone: string }
type Operations = { projects: Project[]; tasks: Task[]; events: Event[] }
const openWedding = (id: string) => '/#workspace/' + encodeURIComponent(id)
const displayDate = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))

export function ProfessionalOperations({ organizationId, revision }: { organizationId: string; revision: number }) {
  const [data, setData] = useState<Operations>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [projectFilter, setProjectFilter] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    void workspaceRequest<Operations>('/professional/organizations/' + encodeURIComponent(organizationId) + '/operations' + (projectFilter ? '?project=' + encodeURIComponent(projectFilter) : ''), undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setError('') } })
      .catch(failure => { if (!controller.signal.aborted) { setData(undefined); setError(failure instanceof Error ? failure.message : 'Could not load operations.') } })
    const focused = () => { setData(undefined); setRefresh(value => value + 1) }
    window.addEventListener('focus', focused)
    return () => { controller.abort(); window.removeEventListener('focus', focused) }
  }, [organizationId, revision, refresh, projectFilter])
  const projects = (data?.projects ?? []).filter(project => !projectFilter || project.id === projectFilter)
  const tasks = (data?.tasks ?? []).filter(task => !projectFilter || task.weddingId === projectFilter)
  const events = (data?.events ?? []).filter(event => !projectFilter || event.weddingId === projectFilter)
  const sum = (field: 'open' | 'overdue' | 'dueSoon' | 'unassigned' | 'nextEvents') => projects.reduce((count, project) => count + project[field], 0)

  return <section className="focus-card professional-operations">
    <div className="professional-projects-header">
      <div><h2>Operations dashboard</h2><p>Live tasks and upcoming events across your active wedding projects.</p></div>
      <button type="button" className="focus-secondary" onClick={() => { setData(undefined); setError(''); setRefresh(value => value + 1) }}>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading wedding operations…</p>}
    {data && <>
      {data.projects.length === 0 ? <p>No active projects to show. Only weddings available to you appear here.</p> : <>
        <label className="focus-field">Wedding<select value={projectFilter} onChange={event => { setData(undefined); setProjectFilter(event.target.value) }}>
          <option value="">All active weddings</option>{data.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select></label>
        <div className="professional-operation-stats">
          <div><strong>{sum('open')}</strong><span>Open tasks</span></div>
          <div className={sum('overdue') ? 'professional-overdue' : ''}><strong>{sum('overdue')}</strong><span>Overdue</span></div>
          <div><strong>{sum('dueSoon')}</strong><span>Due today / next 7 days</span></div>
          <div><strong>{sum('unassigned')}</strong><span>No active assignee</span></div>
          <div><strong>{sum('nextEvents')}</strong><span>Events in next 14 days</span></div>
        </div>
        <h3>Project workload</h3>
        <ul className="professional-project-list">{projects.map(project => <li className="professional-project-item" key={project.id}>
          <div className="professional-project-summary"><div><h3><a href={openWedding(project.id)}>{project.name}</a></h3><p>{displayDate(project.date)}</p></div>
            <a className="focus-secondary" href={openWedding(project.id)}>Open wedding</a></div>
          <p className="professional-workload">{project.open} open · <strong>{project.overdue} overdue</strong> · {project.dueSoon} due soon · {project.unassigned} without active assignee · {project.nextEvents} upcoming events</p>
        </li>)}</ul>
        <h3>Overdue &amp; upcoming deadlines</h3>
        {tasks.length === 0 ? <p>No matching deadlines in the displayed list.</p> :
          <ul className="professional-project-list">{tasks.map(task => <li className="professional-project-item professional-deadline" key={task.id}>
            <div><strong>{task.title}</strong><p><a href={openWedding(task.weddingId)}>{task.weddingName}</a></p></div>
            <span className={task.overdue ? 'professional-deadline-late' : ''}>{task.overdue ? 'Overdue · ' : ''}{displayDate(task.due)}</span>
          </li>)}</ul>}
        {data.tasks.length === 50 && <p className="professional-help">Showing the first 50 matching deadlines. Open individual weddings for all tasks.</p>}
        <h3>Next 14 days · events</h3>
        {events.length === 0 ? <p>No matching upcoming events in the displayed list.</p> :
          <ul className="professional-project-list">{events.map(event => <li className="professional-project-item professional-deadline" key={event.id}>
            <div><strong>{event.name}</strong><p><a href={openWedding(event.weddingId)}>{event.weddingName}</a></p></div>
            <span>{displayDate(event.localStart.slice(0, 10))} · {event.localStart.slice(11)}<small className="professional-event-zone">{event.timeZone}</small></span>
          </li>)}</ul>}
        {data.events.length === 50 && <p className="professional-help">Showing the next 50 matching events. Open individual weddings for all events.</p>}
        <p className="professional-help">Dates use each venue's time zone. Completed tasks, refunded or expired weddings, and projects outside your organization assignments are excluded (owners see all active organization projects). No active assignee means no assigned person with current wedding membership.</p>
      </>}
    </>}
  </section>
}
