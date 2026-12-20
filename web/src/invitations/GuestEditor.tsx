import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { defaultContent, firstName, optionsFor, templateFor, templates } from '../invitation/model'
import type { InvitationContent, InvitationDesign, InvitationPerson, SectionKey } from '../invitation/model'
import type { PreviewDraft } from '../invitation/InvitationPreview'
import { askToSave, guestFunctionId, invitationStartKey, readInvitationStart, saveInvitationStart, type GuestEdits, type InvitationStart } from '../invitationStart'
import { trackFunnel } from '../funnel'
import { Gallery } from '../studio/Gallery'
import { PreviewFrame } from '../studio/PreviewFrame'
import { BlessingFields, ClosingFields, DesignOptions, FamilyEditor, Field, PersonFields } from '../studio/fields'
import sample from '../invitation/sample-wedding.json'
import '../studio/studio.css'
import './guest-editor.css'

type Step = { key: string; title: string; section?: SectionKey; hint: string }
const steps: Step[] = [
  { key: 'couple', title: 'Couple', section: 'hero', hint: 'Names, parents and the wedding date.' },
  { key: 'function', title: 'Function', section: 'events', hint: 'The main function and where it is. Add the others after you save.' },
  { key: 'blessing', title: 'Blessings', section: 'blessing', hint: 'Symbols, shloka, kuldevi, elders and the invitation line.' },
  { key: 'family', title: 'Family', section: 'family', hint: 'Relatives grouped into cards.' },
  { key: 'closing', title: 'Closing', section: 'closing', hint: 'The last lines and the hosts.' },
  { key: 'design', title: 'Design', section: 'hero', hint: 'Palette and the touches this design offers.' },
]
const maxName = 56

type Work = { template: string; date: string; edits: GuestEdits }

// What the visitor left here, or a new invitation in the design they chose.
function opening(): Work {
  const start = readInvitationStart()
  const template = templates.find(item => item.id === start?.template) ?? templates.find(item => item.id === 'royal-scroll') ?? templates[0]
  const base = defaultContent()
  const content = { ...base, ...start?.edits?.content }
  // Names typed on the invitations page since then win.
  const named = (person: InvitationPerson, name = ''): InvitationPerson => name && name !== person.name ? { ...person, name, shortName: '' } : person
  content.bride = named({ ...base.bride, ...content.bride }, start?.bride)
  content.groom = named({ ...base.groom, ...content.groom }, start?.groom)
  return { template: template.id, date: start?.date ?? '', edits: {
    function: 'Wedding', functionTime: '20:00', timeSet: false, venue: '', ...start?.edits, content,
    options: optionsFor(template, start?.edits?.options ?? (start?.palette ? { palette: start.palette } : {})),
  } }
}

function stored({ template, date, edits }: Work): InvitationStart {
  return { bride: edits.content.bride.name.trim(), groom: edits.content.groom.name.trim(), date, template, design: templateFor(template).name,
    palette: typeof edits.options.palette === 'string' ? edits.options.palette : '', edits }
}

// The invitation editor on the public site. It needs no account: the draft
// stays in this browser until the visitor signs in to save it. Photos, music,
// videos, more functions and links come after that, in the studio.
export function GuestEditor() {
  const [work, setWork] = useState(opening)
  const [view, setView] = useState<'designs' | 'edit'>('edit')
  const [step, setStep] = useState('couple')
  const [showPreview, setShowPreview] = useState(false)
  const [error, setError] = useState('')
  const [kept, setKept] = useState(true)
  const root = useRef<HTMLDivElement>(null)
  const message = useRef<HTMLParagraphElement>(null)
  const { edits, date } = work
  const content = edits.content
  const design = templateFor(work.template)

  useEffect(() => {
    document.title = 'Make your wedding invitation | ShaadiPlannerPro'
    askToSave(false) // They came back to keep editing.
  }, [])
  useEffect(() => { setKept(saveInvitationStart(stored(work))) }, [work])
  useEffect(() => { if (error) message.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [error])
  useEffect(() => {
    if (root.current && root.current.getBoundingClientRect().top < 0) root.current.scrollIntoView({ block: 'start' })
  }, [view, step])

  const update = (patch: Partial<Work>) => {
    setError('')
    trackFunnel('guest_edit')
    setWork(current => ({ ...current, ...patch }))
  }
  const edit = (patch: Partial<GuestEdits>) => update({ edits: { ...edits, ...patch } })
  const set = (patch: Partial<InvitationContent>) => edit({ content: { ...content, ...patch } })
  const person = (next: InvitationPerson) => ({ ...next, name: next.name.slice(0, maxName) })

  const draftFor = (template: InvitationDesign): PreviewDraft => {
    const name = (who: InvitationPerson) => who.shortName || firstName(who)
    const names = [name(content.groom), name(content.bride)]
    if (content.brideFirst) names.reverse()
    const day = date || sample.page.date
    const style = content.events[guestFunctionId] ?? { icon: '' as const, subtitle: '', timeLabel: '' }
    return {
      page: { name: names.filter(Boolean).join(' & ') || 'Your names', date: day, timeZone: 'Asia/Kolkata', design: { heading: '' } } as PreviewDraft['page'],
      invitation: { template, hasMusic: false, content: { ...content, contacts: [],
        events: { [guestFunctionId]: { ...style, timeLabel: style.timeLabel || (edits.timeSet ? '' : 'Time to be announced') } } },
        events: [{ id: guestFunctionId, name: edits.function.trim() || 'Wedding', startsAt: day + 'T' + (edits.functionTime || '20:00') + ':00+05:30',
          place: edits.venue.trim(), address: '', mapUrl: '' }] },
      musicPath: '', greeting: 'Sharma family',
    }
  }
  const draft = useMemo(() => draftFor({ id: design.id, version: design.version, options: edits.options }), [work]) // eslint-disable-line react-hooks/exhaustive-deps

  function save() {
    const missing = !content.bride.name.trim() || !content.groom.name.trim() ? 'Add both names to save your invitation.'
      : !date ? 'Add the wedding date to save your invitation.' : ''
    if (missing || !edits.function.trim() || !edits.functionTime) {
      setView('edit')
      setStep(missing ? 'couple' : 'function')
      setShowPreview(false)
      setError(missing || 'Add the function’s name and time to save your invitation.')
      return
    }
    if (!saveInvitationStart(stored(work))) {
      setError('This browser isn’t letting us keep your invitation while you sign in. Allow site storage, or try another browser.')
      return
    }
    trackFunnel('guest_save')
    askToSave(true)
    window.location.assign('/#workspace/setup')
  }
  function startAgain() {
    if (!window.confirm('Clear this invitation from your browser and start again?')) return
    try { localStorage.removeItem(invitationStartKey) } catch { /* It is replaced below. */ }
    setWork(opening())
    setStep('couple')
    setView('designs')
  }

  const current = steps.find(item => item.key === step) ?? steps[0]
  const index = steps.indexOf(current)
  const unused = current.section && !design.sections.includes(current.section)
  const panels: Record<string, ReactNode> = {
    couple: <>
      <label className="focus-field">Wedding date<input type="date" value={date} onChange={event => update({ date: event.target.value })} /></label>
      <PersonFields title="Bride" person={content.bride} onChange={bride => set({ bride: person(bride) })} />
      <PersonFields title="Groom" person={content.groom} onChange={groom => set({ groom: person(groom) })} />
      <label className="inv-editor-toggle"><input type="checkbox" checked={content.brideFirst} onChange={event => set({ brideFirst: event.target.checked })} />
        Show the bride first (for invitations from the bride’s family)</label>
    </>,
    function: <div className="inv-editor-grid">
      <Field label="Function" value={edits.function} onChange={value => edit({ function: value })} max={120} placeholder="Wedding" />
      <Field label="Start time (India time)" type="time" value={edits.functionTime} onChange={functionTime => edit({ functionTime, timeSet: true })} max={5}
        hint={edits.timeSet ? undefined : 'Guests read “Time to be announced” until you choose one.'} />
      <Field label="Venue" value={edits.venue} onChange={venue => edit({ venue })} max={200} placeholder="Rosewood Gardens, Udaipur" />
      <Field label="Dress code" value={content.dressCode} onChange={dressCode => set({ dressCode })} max={200} placeholder="Festive Indian wear" />
    </div>,
    blessing: <BlessingFields content={content} onChange={set} />,
    family: <FamilyEditor families={content.families} onChange={families => set({ families })} />,
    closing: <ClosingFields content={content} onChange={set} />,
    design: <>
      <div className="studio-current-design">
        <div><strong>{design.name}</strong><p>{design.description}</p></div>
        <button type="button" className="focus-secondary" onClick={() => setView('designs')}>Change design</button>
      </div>
      <DesignOptions design={design} values={edits.options} onChange={options => edit({ options })} />
    </>,
  }

  return <main className="focus guest-editor">
    <header className="guest-editor-head">
      <a className="guest-editor-brand" href="/invitations">← Invitations</a>
      <h1>Make your invitation</h1>
      <p>{kept ? 'No sign-in needed. Your changes stay in this browser until you save them to your account.'
        : 'This browser isn’t keeping your changes. Allow site storage so they aren’t lost.'}
        {' '}<button type="button" className="guest-editor-link" onClick={startAgain}>Start again</button></p>
    </header>
    <div className={'studio is-' + view} ref={root}>
      <div className="studio-bar">
        <nav className="studio-tabs" aria-label="Make your invitation">
          {([['designs', '1. Choose a design', 'Design'], ['edit', '2. Personalise', 'Edit']] as const).map(([key, label, short], number) =>
            <button key={key} type="button" aria-current={view === key ? 'step' : undefined} onClick={() => setView(key)}>
              <span className="studio-tab-label">{label}</span>
              <span className="studio-tab-short" aria-hidden="true"><b>{number + 1}</b>{short}</span></button>)}
        </nav>
        <div className="studio-status"><button type="button" onClick={save}>Save my invitation</button></div>
      </div>
      {error && <p role="alert" className="studio-message" ref={message}>{error}</p>}
      {view === 'designs' && <Gallery current={design.id} draftFor={draftFor} onUse={next => {
        const template = templateFor(next.id)
        update({ template: template.id, edits: { ...edits, options: optionsFor(template, { ...edits.options, ...next.options }) } })
        setView('edit')
      }} />}
      {view === 'edit' && <div className={'studio-workspace' + (showPreview ? ' is-previewing' : '')}>
        <div className="studio-editor">
          <ol className="studio-steps">{steps.map(item => <li key={item.key}>
            <button type="button" aria-current={item.key === current.key ? 'step' : undefined} onClick={() => setStep(item.key)}
              className={item.section && !design.sections.includes(item.section) ? 'is-unused' : undefined}>{item.title}</button></li>)}</ol>
          <fieldset className="studio-panel workspace-fields">
            <legend><span>{current.title}</span><small>{current.hint}</small></legend>
            {unused && <p className="inv-editor-hint studio-unused">“{design.name}” doesn’t show this section. What you enter is kept and appears if you switch to a design that has it.</p>}
            {panels[current.key]}
            <div className="studio-step-nav">
              <button type="button" className="focus-secondary" disabled={index === 0} onClick={() => setStep(steps[index - 1].key)}>Back</button>
              {index < steps.length - 1 ? <button type="button" onClick={() => setStep(steps[index + 1].key)}>Next: {steps[index + 1].title}</button>
                : <button type="button" onClick={save}>Save my invitation</button>}
            </div>
          </fieldset>
          <p className="guest-editor-next">Save it free with Google to add your other functions, photos and music, watch your WhatsApp videos, and send your family a preview.</p>
        </div>
        <button type="button" className="studio-preview-toggle focus-secondary" aria-expanded={showPreview} onClick={() => setShowPreview(value => !value)}>
          {showPreview ? 'Close preview' : <><span className="studio-full">Show live preview</span><span className="studio-brief" aria-hidden="true">Preview</span></>}</button>
        <div className="studio-preview-column"><PreviewFrame draft={draft} focus={current.section} /></div>
      </div>}
    </div>
  </main>
}
