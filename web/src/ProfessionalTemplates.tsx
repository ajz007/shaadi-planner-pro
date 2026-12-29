import { useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import type { ProfessionalWedding } from './ProfessionalProjects'
import './professional-phase2.css'
import { Icon } from './Icons'

export type ProfessionalTemplateSummary = {
  id: string; name: string; revision: number; functionCount: number; taskCount: number
}
type TemplateFunction = { name: string; dayOffset: number; time: string; duration: number | null; familyOnly: boolean }
type TemplateTask = { title: string; dueOffset: number | null; functionIndex: number | null }
type TemplateBody = { functions: TemplateFunction[]; tasks: TemplateTask[] }
type Template = { id: string; name: string; revision: number; contents: TemplateBody }
type Props = {
  organizationId: string; weddings: ProfessionalWedding[]; templates: ProfessionalTemplateSummary[]; busy: boolean
  mutate: (action: () => Promise<void>, message: string) => Promise<void>
}
const blank = (): Template => ({ id: '', name: '', revision: 0, contents: { functions: [], tasks: [] } })
const numeric = (value: string) => value === '' ? null : Number(value)

export function ProfessionalTemplates({ organizationId, weddings, templates, busy, mutate }: Props) {
  const { request: workspaceRequest } = useWorkspaceData()
  const [draft, setDraft] = useState<Template | null>(null)
  const [source, setSource] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const root = '/professional/organizations/' + encodeURIComponent(organizationId)
  const path = root + '/templates'
  const sources = weddings.filter(wedding => !wedding.exportOnly)

  function open(next: Template) { setDraft(next); setReviewed(false) }
  function changeFunction(index: number, patch: Partial<TemplateFunction>) {
    setDraft(current => current && ({ ...current, contents: { ...current.contents,
      functions: current.contents.functions.map((item, i) => i === index ? { ...item, ...patch } : item),
    } }))
  }
  function changeTask(index: number, patch: Partial<TemplateTask>) {
    setDraft(current => current && ({ ...current, contents: { ...current.contents,
      tasks: current.contents.tasks.map((item, i) => i === index ? { ...item, ...patch } : item),
    } }))
  }
  function removeFunction(index: number) {
    setDraft(current => current && ({ ...current, contents: {
      functions: current.contents.functions.filter((_, i) => i !== index),
      tasks: current.contents.tasks.map(task => ({ ...task, functionIndex:
        task.functionIndex === null || task.functionIndex === index ? null :
          task.functionIndex > index ? task.functionIndex - 1 : task.functionIndex })),
    } }))
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !reviewed || busy) return
    void mutate(async () => {
      await workspaceRequest(path + (draft.id ? '/' + encodeURIComponent(draft.id) : ''), {
        name: draft.name, revision: draft.revision, contents: draft.contents, reviewed: true,
      })
      setDraft(null); setReviewed(false)
    }, 'Reusable template saved.')
  }

  return <section className="focus-card professional-templates">
    <div className="professional-projects-header">
      <div><h2>Reusable wedding templates</h2><p>Save event timing and task checklists to reuse for new clients.</p></div>
      {!draft && <button type="button" disabled={busy} onClick={() => open(blank())}><Icon name="add" />New template</button>}
    </div>
    {!draft && <>
      {sources.length > 0 && <div className="professional-project-create">
        <label className="focus-field">Start from an existing organization wedding<select value={source} disabled={busy} onChange={event => setSource(event.target.value)}>
          <option value="">Select wedding</option>{sources.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <button type="button" className="focus-secondary" disabled={busy || !sources.some(item => item.id === source)} onClick={() => void mutate(async () => {
          const contents = await workspaceRequest<TemplateBody>(root + '/weddings/' + encodeURIComponent(source) + '/template-draft')
          open({ ...blank(), contents })
        }, 'Draft loaded. Review the event and task names before saving.')}>Load structure for review</button>
      </div>}
      <h3>Saved templates ({templates.length})</h3>
      {templates.length === 0 ? <p>No saved templates. Create a reusable checklist or start from an existing wedding.</p> :
        <ul className="professional-project-list">{templates.map(template => <li className="professional-project-item professional-template-summary" key={template.id}>
          <div><h3>{template.name}</h3><p>{template.functionCount} events · {template.taskCount} tasks</p></div>
          <div className="professional-action-row">
            <button type="button" className="focus-secondary" disabled={busy} onClick={() => void mutate(async () => {
              open(await workspaceRequest<Template>(path + '/' + encodeURIComponent(template.id)))
            }, 'Template opened.')}>Edit</button>
            <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
              if (window.confirm('Delete this template? Weddings previously created from it will not change.')) {
                void mutate(async () => {
                  await workspaceRequest(path + '/' + encodeURIComponent(template.id) + '/remove', { revision: template.revision })
                }, 'Reusable template deleted.')
              }
            }}>Delete</button>
          </div>
        </li>)}</ul>}
    </>}
    {draft && <form className="professional-template-editor" onSubmit={save}>
      <p className="professional-pilot-note">Review all event and task names. Remove or replace client names, phone numbers, venues, and any other client-specific information in the text before saving. Only the fields below are saved. Guests, payments, people, links, assignees and task completion are never copied.</p>
      <fieldset disabled={busy}>
        <label className="focus-field">Template name<input maxLength={120} required value={draft.name}
          onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Two-day Hindu wedding" /></label>
        <p className="professional-help">Date offsets are relative to the new wedding date: -1 means the day before, 0 means the wedding day, and 1 means the day after. Event times use the new venue time zone.</p>
        <div className="professional-projects-header"><h3>Events ({draft.contents.functions.length}/40)</h3>
          <button type="button" className="focus-secondary" disabled={busy || draft.contents.functions.length >= 40} onClick={() => setDraft({
            ...draft, contents: { ...draft.contents, functions: [...draft.contents.functions, { name: '', dayOffset: 0, time: '18:00', duration: null, familyOnly: false }] },
          })}>Add event</button></div>
        {draft.contents.functions.map((item, index) => <div className="professional-template-row" key={index}>
          <label className="focus-field">Event name<input required maxLength={120} value={item.name} onChange={event => changeFunction(index, { name: event.target.value })}/></label>
          <div className="professional-template-fields">
            <label className="focus-field">Day offset<input type="number" min={-730} max={730} step={1} required value={item.dayOffset}
              onChange={event => changeFunction(index, { dayOffset: Number(event.target.value) })}/></label>
            <label className="focus-field">Local time<input type="time" required value={item.time} onChange={event => changeFunction(index, { time: event.target.value })}/></label>
            <label className="focus-field">Duration (minutes)<input type="number" min={1} max={1440} step={1} value={item.duration ?? ''}
              onChange={event => changeFunction(index, { duration: numeric(event.target.value) })}/></label>
          </div>
          <div className="professional-template-row-footer"><label className="professional-pass-confirm"><input type="checkbox" checked={item.familyOnly}
            onChange={event => changeFunction(index, { familyOnly: event.target.checked })}/>Family-only event</label>
            <button type="button" className="focus-secondary" onClick={() => removeFunction(index)}>Remove event</button></div>
        </div>)}
        <div className="professional-projects-header"><h3>Tasks ({draft.contents.tasks.length}/200)</h3>
          <button type="button" className="focus-secondary" disabled={busy || draft.contents.tasks.length >= 200} onClick={() => setDraft({
            ...draft, contents: { ...draft.contents, tasks: [...draft.contents.tasks, { title: '', dueOffset: null, functionIndex: null }] },
          })}>Add task</button></div>
        {draft.contents.tasks.map((item, index) => <div className="professional-template-row" key={index}>
          <label className="focus-field">Task title<input required maxLength={240} value={item.title} onChange={event => changeTask(index, { title: event.target.value })}/></label>
          <div className="professional-project-fields">
            <label className="focus-field">Due day offset (optional)<input type="number" min={-730} max={730} step={1} value={item.dueOffset ?? ''}
              onChange={event => changeTask(index, { dueOffset: numeric(event.target.value) })}/></label>
            <label className="focus-field">Related event<select value={item.functionIndex ?? ''} onChange={event => changeTask(index, { functionIndex: numeric(event.target.value) })}>
              <option value="">None</option>{draft.contents.functions.map((f, i) => <option key={i} value={i}>{f.name || 'Unnamed event'}</option>)}
            </select></label>
          </div>
          <button type="button" className="focus-secondary" onClick={() => setDraft({ ...draft, contents: {
            ...draft.contents, tasks: draft.contents.tasks.filter((_, i) => i !== index),
          } })}>Remove task</button>
        </div>)}
        <label className="professional-pass-confirm"><input type="checkbox" required checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>
          I reviewed this structure and removed any client-specific details.</label>
        <div className="professional-action-row">
          <button type="submit" disabled={busy || !reviewed || !draft.name.trim() || draft.contents.functions.length + draft.contents.tasks.length === 0}><Icon name="check" />Save template</button>
          <button type="button" className="focus-secondary" onClick={() => {
            if (window.confirm('Discard unsaved template changes?')) setDraft(null)
          }}>Cancel</button>
        </div>
      </fieldset>
    </form>}
    <p className="professional-help">Choose a saved template when creating a new wedding in Projects. Changes or deletion of a template never modify existing weddings.</p>
  </section>
}
