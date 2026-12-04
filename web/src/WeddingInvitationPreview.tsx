import { useState } from 'react'
import { defaultContent, defaultTemplateId, optionsFor, templateFor, templates } from './invitation/model'
import { PreviewFrame } from './studio/PreviewFrame'
import './studio/studio.css'

// template and palette are set when the visitor chose a design on the public
// invitations page; the wedding is then created with that design.
type Draft = { bride: string; groom: string; date: string; function: string; functionTime: string; template: string; palette: string }
type ChangeDraft = (key: keyof Draft, value: string) => void

const emptyDraft: Draft = { bride: '', groom: '', date: '', function: 'Wedding', functionTime: '', template: '', palette: '' }

// The public invitations page keeps the visitor's choice here until they have
// signed in. It is the only part of the draft stored before sign-in.
export const invitationStartKey = 'shaadi-invitation-start'
export type InvitationStart = { bride: string; groom: string; date: string; template: string; palette: string }

// Reads the landing page's choice, keeping only what this build still knows:
// a design that exists and one of its palettes.
function readStart(): Partial<Draft> {
  try {
    const start = JSON.parse(localStorage.getItem(invitationStartKey) ?? 'null') as Partial<InvitationStart> | null
    if (!start || typeof start.template !== 'string') return {}
    const template = templates.find(item => item.id === start.template)
    if (!template) return {}
    const palette = template.options.find(option => option.key === 'palette')
    const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : ''
    const chosen: Partial<Draft> = {
      template: template.id,
      palette: palette?.type === 'choice' && palette.choices.some(choice => choice.value === start.palette) ? String(start.palette) : '',
    }
    // Names and date fill in only what the visitor typed on the landing page.
    if (text(start.bride, 56)) chosen.bride = text(start.bride, 56)
    if (text(start.groom, 56)) chosen.groom = text(start.groom, 56)
    if (/^\d{4}-\d{2}-\d{2}$/.test(text(start.date, 10))) chosen.date = text(start.date, 10)
    return chosen
  } catch { return {} }
}

export function useWeddingDraft(accountId: string) {
  const storageKey = 'shaadi-family-preview:' + accountId
  const [draft, setDraft] = useState<Draft>(() => {
    let saved: Partial<Draft> = {}
    let start = '', applied = ''
    try {
      saved = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}') ?? {}
      start = localStorage.getItem(invitationStartKey) ?? ''
      applied = sessionStorage.getItem(storageKey + ':start') ?? ''
    } catch { /* Start empty. */ }
    // Each choice made on the landing page applies once. After that, this
    // tab's own edits win, so reloading setup doesn't undo them.
    const fresh = Boolean(start) && start !== applied
    const merged = { ...emptyDraft, ...saved, ...(fresh ? readStart() : {}) }
    if (fresh) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(merged))
        sessionStorage.setItem(storageKey + ':start', start)
      } catch { /* Storage may be disabled. */ }
    }
    return merged
  })
  const valid = Boolean(draft.bride.trim() && draft.groom.trim() && draft.date && draft.function.trim() && draft.functionTime)

  function change(key: keyof Draft, value: string) {
    const next = { ...draft, [key]: value }
    setDraft(next)
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Storage may be disabled. */ }
  }

  function clear() {
    try {
      sessionStorage.removeItem(storageKey)
      sessionStorage.removeItem(storageKey + ':start')
      localStorage.removeItem(invitationStartKey)
    } catch { /* Storage may be disabled. */ }
  }

  return { draft, valid, change, clear }
}

export function WeddingDetailsFields({ draft, change }: { draft: Draft; change: ChangeDraft }) {
  return <>
    <label className="focus-field">Bride's name<input value={draft.bride} maxLength={56} required onChange={e => change('bride', e.target.value)} /></label>
    <label className="focus-field">Groom's name<input value={draft.groom} maxLength={56} required onChange={e => change('groom', e.target.value)} /></label>
    <label className="focus-field">Wedding date<input type="date" value={draft.date} required onChange={e => change('date', e.target.value)} /></label>
    <label className="focus-field">First function<input value={draft.function} maxLength={120} required onChange={e => change('function', e.target.value)} /></label>
    <label className="focus-field">Start time (India time)<input type="time" value={draft.functionTime} required onChange={e => change('functionTime', e.target.value)} /></label>
  </>
}

export function WeddingInvitationPreview({ draft, valid, change }: { draft: Draft; valid: boolean; change: ChangeDraft }) {
  const [preview, setPreview] = useState(false)
  const template = templateFor(draft.template || defaultTemplateId)
  const content = defaultContent()
  content.bride.name = draft.bride.trim()
  content.groom.name = draft.groom.trim()
  const name = content.bride.name + ' & ' + content.groom.name

  return <>
    <p>Enter a few details to see how your invitation could look.</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (valid) setPreview(current => !current)
    }}>
      <fieldset className="workspace-fields">
        <WeddingDetailsFields draft={draft} change={(key, value) => {
          change(key, value)
          setPreview(false)
        }} />
        <div className="focus-actions"><button disabled={!valid}>{preview ? 'Hide invitation' : 'Show invitation'}</button></div>
      </fieldset>
    </form>
    {preview && valid && <PreviewFrame label="Your sample wedding invitation" draft={{
      page: { name, date: draft.date, timeZone: 'Asia/Kolkata', design: { heading: name } },
      invitation: {
        template: { id: template.id, version: template.version, options: optionsFor(template, draft.palette ? { palette: draft.palette } : {}) }, content, hasMusic: false,
        events: [{ id: 'first-function', name: draft.function, startsAt: draft.date + 'T' + draft.functionTime + ':00+05:30', place: '', address: '', mapUrl: '' }],
      },
      musicPath: '',
    }} />}
  </>
}

export function WorkspaceWeddingPreview({ accountId }: { accountId: string }) {
  const { draft, valid, change } = useWeddingDraft(accountId)
  return <WeddingInvitationPreview draft={draft} valid={valid} change={change} />
}
