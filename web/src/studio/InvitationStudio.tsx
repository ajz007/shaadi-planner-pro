import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { useWorkspaceData } from '../WorkspaceData'
import type { Plan } from '../Workspace'
import type { GuestPage } from '../GuestWeddingPage'
import { eventIcons, iconFor, optionsFor, templateFor, withDefaults } from '../invitation/model'
import type { EventIcon, InvitationContent, InvitationDesign, InvitationEvent, SectionKey } from '../invitation/model'
import type { PreviewDraft } from '../invitation/InvitationPreview'
import type { InvitationPage } from '../invitation/types'
import { BlessingFields, ClosingFields, ContactEditor, DesignOptions, FamilyEditor, Field, PersonFields, timeFormat } from './fields'
import { Gallery } from './Gallery'
import { narrowScreen, phoneScreen, PreviewFrame, useScreen } from './PreviewFrame'
import { WhatsAppVideo } from './WhatsAppVideo'
import { WeddingDate } from './WeddingDate'
import { PhotoField } from './PhotoField'
import { MonogramEditor, StoryEditor } from './StoryEditor'
import { photoUrl } from '../invitation/photos'
import { PreviewLink, type InvitationPreviewLink } from './PreviewLink'
import { ReminderChoice, type InvitationReminder } from './ReminderChoice'
import { ShareLink, type InvitationShare } from './ShareLink'
import { InvitationPackCheckout, packReturnKey, payment } from './InvitationPackCheckout'
import { trackFunnel } from '../funnel'
import { takeFirstVideo } from '../WeddingInvitationPreview'
import './studio.css'

type Status = { live: boolean; everPublished: boolean; publishedAt?: string; savedAt?: string; unpublishedChanges: boolean }
type Settings = Status & { template: InvitationDesign; content: InvitationContent; hasMusic: boolean; musicName: string; revision: number; events: InvitationEvent[]; share?: InvitationShare; preview?: InvitationPreviewLink; reminder?: InvitationReminder
  // namesKept: the couple's names are fixed now that this paid wedding has published or made a video.
  namesKept?: boolean }
type View = 'designs' | 'edit' | 'preview' | 'publish'
// The studio's four steps. On phones they sit in a bar at the bottom of the screen, with the short names.
// The WhatsApp videos are part of Preview, before Share: previews are free, and the Invitation Pack, paid at the last step, unlocks both
// the invitation link and clean videos. With payment in the middle, the videos after it read like an extra.
const views: [View, string, string][] = [['designs', '1. Choose', 'Choose'], ['edit', '2. Personalise', 'Edit'],
  ['preview', '3. Preview', 'Preview'], ['publish', '4. Share', 'Share']]
// The made-up guest the preview greets.
const sampleGuest = 'Sharma family'
type Step = { key: string; title: string; section?: SectionKey; hint: string }

const steps: Step[] = [
  { key: 'design', title: 'Design', section: 'hero', hint: 'Palette and the touches this design offers.' },
  { key: 'couple', title: 'Couple', section: 'couple', hint: 'Names, honorifics, parents and your photo.' },
  { key: 'blessing', title: 'Blessings', section: 'blessing', hint: 'Symbols, shloka, kuldevi, elders and the invitation line.' },
  { key: 'events', title: 'Functions', section: 'events', hint: 'Icons, subtitles and attire for each function.' },
  { key: 'story', title: 'Our story', section: 'couple', hint: 'How you met and other moments.' },
  { key: 'family', title: 'Family', section: 'family', hint: 'Relatives grouped into cards.' },
  { key: 'venue', title: 'Venue & replies', section: 'venue', hint: 'Dress code and the reply-by date.' },
  { key: 'contacts', title: 'Contacts', section: 'contacts', hint: 'Who guests can call or message.' },
  { key: 'closing', title: 'Closing', section: 'closing', hint: 'The last lines and the hosts.' },
  { key: 'monogram', title: 'Monogram', section: 'closing', hint: 'Your initials in a ring at the end.' },
  { key: 'music', title: 'Music', hint: 'Background music after the opening.' },
]

// The preview shows the draft's couple photo, not the RSVP page's.
function withCouplePhoto(page: InvitationPage, photo?: InvitationContent['couplePhoto']): InvitationPage {
  return { ...page, design: { ...page.design, coverPhoto: undefined, coverPhotoUrl: photo && photoUrl(photo.name),
    coverPhotoFocus: photo && { x: photo.focusX, y: photo.focusY } } }
}

const previewKey = 'shaadi-invitation-preview'
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'
const snapshot = (settings: Settings) => JSON.stringify({ template: settings.template, content: settings.content })
const publishedTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

// The server stores a draft and a published snapshot. Organizers edit the
// draft; guests only ever see the snapshot, which changes when they publish.
function normalize(result: Settings): Settings {
  const design = templateFor(result.template?.id)
  return { ...result, content: withDefaults(result.content, result.revision),
    template: { id: design.id, version: design.version, options: optionsFor(design, result.template?.options) } }
}

// Back from paying for the Invitation Pack: true once, for this wedding.
function backFromPayment(weddingId: string) {
  try {
    if (sessionStorage.getItem(packReturnKey) !== weddingId) return false
    sessionStorage.removeItem(packReturnKey)
    return true
  } catch { return false }
}

// upgradable: a paid Invitation Pack wedding's organizer, offered the Family Pass upgrade.
export function InvitationStudio({ wedding, rsvpHref, upgradable = false, onDateChanged }: { wedding: Plan['wedding']; rsvpHref?: string; upgradable?: boolean; onDateChanged?: () => Promise<void> }) {
  const { request } = useWorkspaceData()
  const path = '/weddings/' + wedding.id + '/guest-rsvp'
  const [settings, setSettings] = useState<Settings>()
  const [page, setPage] = useState<GuestPage>()
  const [saved, setSaved] = useState('')
  const [view, setView] = useState<View>('designs')
  const [step, setStep] = useState('design')
  const [showPreview, setShowPreview] = useState(false)
  // A closed preview is taken off the page, so its music stops with it.
  const phone = useScreen(phoneScreen), narrow = useScreen(narrowScreen)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [paidNow, setPaidNow] = useState(false)
  // Just created from the invitations page: open on a free save-the-date preview.
  const [firstVideo, setFirstVideo] = useState(false)
  // The welcome note is for the first visit to the videos only.
  useEffect(() => { if (view !== 'preview') setFirstVideo(false) }, [view])
  const rootRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const messageRef = useRef<HTMLParagraphElement>(null)
  // Just published: the share link, not the message at the top, is what to look at next.
  const showShare = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([request<Settings>(path + '/invitation', undefined, controller.signal), request<GuestPage>(path + '/page', undefined, controller.signal)])
      .then(([result, guestPage]) => {
        if (controller.signal.aborted) return
        const loaded = normalize(result)
        setSettings(loaded)
        setSaved(snapshot(loaded))
        setPage(guestPage)
        // A paid Invitation Pack wedding comes here to publish and share, so it opens on Publish.
        const returned = backFromPayment(wedding.id) && wedding.paid !== false
        setPaidNow(returned)
        const first = !returned && takeFirstVideo(wedding.id)
        setFirstVideo(first)
        setView(first ? 'preview' : returned || (result.revision > 0 && wedding.plan === 'invitation' && wedding.paid !== false) ? 'publish'
          : result.revision > 0 ? 'edit' : 'designs')
        trackFunnel('studio_open')
      })
      .catch(error => { if (!controller.signal.aborted) setError(errorText(error)) })
    return () => controller.abort()
  // Only path and request reload the studio. The plan reloads whenever the window regains focus, and its
  // paid flag must not reload the draft over unsaved changes; the opening view is chosen once.
  }, [path, request]) // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = !!settings && snapshot(settings) !== saved
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { if (!payment.leaving) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // A new section: its button scrolls into view in the row, and the section starts at its top
  // when the page had scrolled past it (after "Next" at the bottom of a long section, say).
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const chip = editor.querySelector<HTMLElement>('.studio-steps [aria-current="step"]')
    const row = chip?.closest('ol')
    if (chip && row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
    if (editor.getBoundingClientRect().top < 0) editor.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [step])
  // Save and Publish sit at the bottom on phones, but their messages show at the top: bring them into view.
  useEffect(() => {
    const share = showShare.current && rootRef.current?.querySelector<HTMLElement>('.studio-share')
    showShare.current = false
    if (share) {
      // After the step's own scroll to the top of the studio, if publishing switched steps.
      const timer = window.setTimeout(() => {
        share.scrollIntoView({ block: 'center', behavior: 'smooth' })
        share.classList.add('is-new')
        window.setTimeout(() => share.classList.remove('is-new'), 2500)
      }, 50)
      return () => window.clearTimeout(timer)
    }
    const message = messageRef.current
    if (message && message.getBoundingClientRect().top < 0) message.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [error, notice])
  // The full-screen preview closes with Escape, like a dialog.
  useEffect(() => {
    if (!showPreview) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setShowPreview(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [showPreview])
  // A new step starts at the top of the studio, when the page had scrolled past it.
  useEffect(() => {
    const root = rootRef.current
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' })
  }, [view])

  const guestEvents = useMemo(() => settings?.events.filter(event => !event.familyOnly) ?? [], [settings?.events])
  const draftFor = (template: InvitationDesign): PreviewDraft => ({
    page: withCouplePhoto(page ?? { name: wedding.name, date: wedding.date, timeZone: wedding.timeZone, design: { heading: '' } },
      settings!.content.couplePhoto),
    invitation: { template, content: settings!.content, hasMusic: settings!.hasMusic, events: guestEvents },
    musicPath: '/api/workspace' + path + '/invitation/music',
    greeting: sampleGuest,
  })
  const draft = useMemo(() => settings && draftFor(settings.template), [settings, page, guestEvents]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings || !draft) return error ? <p role="alert">{error}</p> : <p role="status">Opening the invitation studio…</p>

  const content = settings.content
  const design = templateFor(settings.template.id)
  const update = (patch: Partial<Settings>) => { setNotice(''); setSettings(current => current && { ...current, ...patch }) }
  const set = (patch: Partial<InvitationContent>) => update({ content: { ...content, ...patch } })
  const setStyle = (id: string, patch: Partial<InvitationContent['events'][string]>) => {
    const current = content.events[id] ?? { icon: '' as EventIcon, subtitle: '', timeLabel: '' }
    set({ events: { ...content.events, [id]: { ...current, ...patch } } })
  }

  const reload = async () => {
    const loaded = normalize(await request<Settings>(path + '/invitation'))
    setSettings(loaded)
    setSaved(snapshot(loaded))
  }
  // Saves the draft only. Returns the new revision, or undefined on failure.
  async function saveDraft(): Promise<number | undefined> {
    const contacts = content.contacts.filter(contact => contact.name.trim() || contact.phone.trim())
    const result = await request<{ revision: number }>(path + '/invitation', {
      content: { ...content, contacts }, template: { id: settings!.template.id, options: settings!.template.options }, revision: settings!.revision,
    })
    const next = { ...settings!, revision: result.revision, content: { ...content, contacts } }
    setSettings(next)
    setSaved(snapshot(next))
    return result.revision
  }
  // Before payment: keep the draft, so the paid version is the latest one.
  async function beforeCheckout() {
    setError('')
    if (dirty) await saveDraft()
  }
  // The family's preview shows the saved draft, so there has to be one.
  async function beforePreview() {
    if (dirty || settings!.revision === 0) await saveDraft()
  }
  async function run(work: () => Promise<string>) {
    setBusy(true)
    setError('')
    setNotice('')
    try { setNotice(await work()) } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  const save = () => run(async () => {
    await saveDraft()
    await reload()
    return settings!.everPublished ? 'Draft saved. Guests keep seeing the published version until you publish.'
      : 'Draft saved. Publish when you’re ready for guests to see it.'
  })
  const change = (action: 'publish' | 'unpublish' | 'discard') => run(async () => {
    const revision = action === 'publish' && dirty ? await saveDraft() : settings!.revision
    await request(path + '/invitation/publish', { action, revision })
    if (action === 'publish') trackFunnel('invitation_published')
    await reload()
    if (action === 'publish') {
      // The first publish shows its new share link; later ones show it when it's on screen.
      showShare.current = true
      if (!settings!.everPublished) setView('publish')
    }
    return action === 'publish' ? (rsvpHref ? 'Published. Guests now see this version on their RSVP links and the share link below. Schedule links have a button that opens it.'
      : 'Published. Guests see this version on the share link below.')
      : action === 'unpublish' ? 'Hidden from guests. Their links show the simple RSVP page until you publish again.'
        : 'Unpublished changes discarded. The draft now matches what guests see.'
  })
  async function uploadMusic(file?: File) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (file && (file.size > 5 * 1024 * 1024 || !/\.mp3$/i.test(file.name))) throw new Error('Choose an MP3 file up to 5 MB.')
      const response = await fetch('/api/workspace' + path + '/invitation/music?revision=' + settings!.revision, {
        method: 'POST', body: file ?? '', headers: file ? { 'Content-Type': 'audio/mpeg', 'X-File-Name': encodeURIComponent(file.name) } : {},
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not save the music.')
      setSettings(current => current && { ...current, revision: data.revision, hasMusic: !!file, musicName: file?.name ?? '' })
      setNotice(file ? 'Music saved.' : 'Music removed.')
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  // On phones the preview opens over this page; elsewhere it gets a tab of its own.
  function seeDraft() {
    if (view !== 'designs' && window.matchMedia(phoneScreen).matches) setShowPreview(true)
    else openFullPreview()
  }
  function openStep(next: View) {
    setView(next)
    // On phones, Preview is the invitation itself, full screen.
    setShowPreview(next === 'preview' && window.matchMedia(phoneScreen).matches)
  }
  function openFullPreview() {
    try {
      localStorage.setItem(previewKey, JSON.stringify(draft))
      window.open('/invitation-preview', '_blank', 'noopener')
    } catch { setError('Could not open the preview. Allow site storage in this browser and try again.') }
  }
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) void uploadMusic(file)
  }
  const useDesign = (template: InvitationDesign) => {
    const next = templateFor(template.id)
    update({ template: { id: next.id, version: next.version, options: optionsFor(next, { ...settings.template.options, ...template.options }) } })
    setView('edit')
    setStep('design')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const current = steps.find(item => item.key === step) ?? steps[0]
  const index = steps.indexOf(current)
  const unused = current.section && !design.sections.includes(current.section)
  const canPublish = dirty || settings.unpublishedChanges || !settings.live
  // An unpaid invitation-only wedding can design and preview, not publish.
  const mayPublish = wedding.paid !== false
  // Once live, guests have the share link; a preview link still working can be turned off.
  const familyPreview = (!settings.live || settings.preview?.url) && <PreviewLink path={path} link={settings.preview} saveDraft={beforePreview}
    onChange={preview => setSettings(current => current && { ...current, preview })} />
  const reminder = settings.reminder && !mayPublish && <ReminderChoice path={path} reminder={settings.reminder}
    onChange={reminder => setSettings(current => current && { ...current, reminder })} />
  const status = !settings.everPublished ? ['Not published yet', '']
    : !settings.live ? ['Hidden from guests', '']
      : settings.unpublishedChanges || dirty ? ['Live · unpublished changes', ' is-pending'] : ['Live for guests', ' is-live']
  const checklist: [boolean, string][] = [
    [!!(content.groom.name || content.bride.name), 'The couple’s names are filled in'],
    [guestEvents.length > 0, 'At least one guest function is in the planner'],
    [content.contacts.some(contact => contact.name && contact.phone), 'A contact for guests (recommended)'],
    [!!content.rsvpBy, 'A reply-by date (recommended)'],
  ]

  // After the wedding date moves: the cover date and the functions' dates
  // come from the server again. Unsaved edits to the invitation stay.
  async function refreshDates() {
    const [result, guestPage] = await Promise.all([request<Settings>(path + '/invitation'), request<GuestPage>(path + '/page')])
    setPage(guestPage)
    setSettings(current => current && { ...current, events: result.events })
    // The date is saved; the header catches up on the next section if this fails.
    await onDateChanged?.().catch(() => undefined)
  }

  const panels: Record<string, ReactNode> = {
    design: <>
      <div className="studio-current-design">
        <div><strong>{design.name}</strong><p>{design.description}</p></div>
        <button type="button" className="focus-secondary" onClick={() => setView('designs')}>Change design</button>
      </div>
      <DesignOptions design={design} values={settings.template.options} onChange={options => update({ template: { ...settings.template, options } })} />
    </>,
    couple: <>
      <WeddingDate weddingId={wedding.id} date={page?.date ?? wedding.date} onChanged={refreshDates} />
      <PersonFields title="Groom" person={content.groom} onChange={groom => set({ groom })} />
      <PersonFields title="Bride" person={content.bride} onChange={bride => set({ bride })} />
      <label className="inv-editor-toggle"><input type="checkbox" checked={content.brideFirst} onChange={event => set({ brideFirst: event.target.checked })} />
        Show the bride first (for invitations from the bride’s family)</label>
      <PhotoField path={path} label="Couple photo" photo={content.couplePhoto} onChange={couplePhoto => set({ couplePhoto })}
        hint="It reaches guests when you publish, like the rest of the invitation." />
      {content.couplePhoto && <fieldset className="inv-editor-box">
        <legend>Show the photo</legend>
        <label className="inv-editor-toggle"><input type="radio" name="couple-photo-style" checked={content.couplePhotoStyle !== 'watermark'}
          onChange={() => set({ couplePhotoStyle: undefined })} /> In the design’s photo frame</label>
        <label className="inv-editor-toggle"><input type="radio" name="couple-photo-style" checked={content.couplePhotoStyle === 'watermark'}
          onChange={() => set({ couplePhotoStyle: 'watermark' })} /> As a soft watermark behind the opening screen, in the design’s colours</label>
      </fieldset>}
      {wedding.paid !== false && <p className="inv-editor-hint">{settings.namesKept
        ? 'The couple’s names are now fixed for this wedding. Small spelling fixes are fine.'
        : 'Once you publish or make a video, the couple’s names are fixed for this wedding. Small spelling fixes stay possible.'}</p>}
    </>,
    blessing: <BlessingFields content={content} onChange={set} />,
    events: <>
      {settings.events.length === 0 && <p>Add functions in the planner. They appear here with their date, time and venue.</p>}
      {settings.events.map(event => {
        const style = content.events[event.id]
        return <fieldset className="inv-editor-box" key={event.id}>
          <legend>{event.name}{event.familyOnly && ' · Family only'}</legend>
          <p className="inv-editor-hint">{timeFormat(event.startsAt)}{event.place && ' · ' + event.place}</p>
          <div className="inv-editor-grid">
            <label className="focus-field">Icon<select value={style?.icon ?? ''} onChange={change => setStyle(event.id, { icon: change.target.value as EventIcon })}>
              {eventIcons.map(option => <option key={option.value} value={option.value}>{option.value ? option.label : option.label + ' (' + iconFor(event) + ')'}</option>)}
            </select></label>
            <Field label="Subtitle" value={style?.subtitle ?? ''} onChange={subtitle => setStyle(event.id, { subtitle })} max={80} placeholder="followed by dinner" />
            <Field label="Time label" value={style?.timeLabel ?? ''} onChange={timeLabel => setStyle(event.id, { timeLabel })} max={60} placeholder="Shubh muhurat, 7:30 PM" />
            <Field label="Attire" value={style?.attire ?? ''} onChange={attire => setStyle(event.id, { attire })} max={80} placeholder="Shades of yellow and orange" />
          </div>
        </fieldset>
      })}
      <p className="inv-editor-hint">Each guest sees only the functions on their own link. Family-only functions don’t appear in this preview. Venue addresses and map links come from the planner’s places.</p>
    </>,
    story: <StoryEditor story={content.story ?? []} onChange={story => set({ story })} />,
    family: <FamilyEditor families={content.families} onChange={families => set({ families })} />,
    monogram: <MonogramEditor content={content} onChange={set} />,
    venue: <div className="inv-editor-grid">
      <Field label="Dress code" value={content.dressCode} onChange={dressCode => set({ dressCode })} max={200} placeholder="Festive Indian wear" />
      <Field label="Reply by" type="date" value={content.rsvpBy} onChange={rsvpBy => set({ rsvpBy })} max={10} />
    </div>,
    contacts: <ContactEditor contacts={content.contacts} onChange={contacts => set({ contacts })} />,
    closing: <ClosingFields content={content} onChange={set} />,
    music: <>
      <p>Music starts after the guest opens the invitation, with a large On/Off button. Upload only music you have the right to share,
        such as a licensed or royalty-free shehnai track. MP3, up to 5 MB. Music saves straight away.</p>
      {settings.hasMusic && <p><strong>{settings.musicName || 'Background music'}</strong></p>}
      <div className="focus-actions">
        <label className="focus-secondary inv-editor-file">{settings.hasMusic ? 'Replace music' : 'Choose an MP3'}
          <input type="file" accept="audio/mpeg,.mp3" onChange={choose} /></label>
        {settings.hasMusic && <button type="button" className="focus-secondary" onClick={() => void uploadMusic()}>Remove music</button>}
      </div>
    </>,
  }

  return <div className={'studio is-' + view} ref={rootRef}>
    <div className="studio-bar">
      <nav className="studio-tabs" aria-label="Invitation studio">
        {views.map(([key, label, short], number) =>
          <button key={key} type="button" aria-current={view === key ? 'step' : undefined} onClick={() => openStep(key)}>
            <span className="studio-tab-label">{label}</span>
            <span className="studio-tab-short" aria-hidden="true"><b>{number + 1}</b>{short}</span></button>)}
      </nav>
      <div className="studio-status">
        <span className={'studio-pill' + status[1]}>{status[0]}</span>
        {dirty && <span className="studio-unsaved">Unsaved changes</span>}
        <button type="button" className="focus-secondary studio-status-preview" onClick={openFullPreview}>Preview draft</button>
        <button type="button" className="focus-secondary" disabled={busy || !dirty} onClick={() => void save()}>{busy ? 'Working…'
          : <><span className="studio-full">Save draft</span><span className="studio-brief" aria-hidden="true">Save</span></>}</button>
        {mayPublish && <button type="button" disabled={busy || !canPublish} onClick={() => void change('publish')}>
          {settings.everPublished && settings.live ? <><span className="studio-full">Publish changes</span><span className="studio-brief" aria-hidden="true">Publish</span></>
            : 'Publish'}</button>}
      </div>
    </div>
    {(settings.revision > 0 || dirty) && view !== 'publish' && <p className="studio-draft-note">
      <strong>{dirty ? 'Unsaved changes' : settings.live && !settings.unpublishedChanges ? 'Published' : 'Saved draft'}</strong>{settings.savedAt && <> · last saved {publishedTime.format(new Date(settings.savedAt))}</>}
      {' · '}{!settings.everPublished ? 'Not published yet, so guests can’t see it.'
        : !settings.live ? 'Hidden from guests.'
          : settings.unpublishedChanges || dirty ? 'Guests see an earlier published version.' : 'Guests see this version.'}
      {view !== 'preview' && <>{' '}<button type="button" className="studio-link" onClick={seeDraft}>Open full-screen preview</button></>}
    </p>}
    {error && <p role="alert" className="studio-message" ref={messageRef}>{error}</p>}
    {notice && !error && <p role="status" className="studio-message" ref={messageRef}>{notice}</p>}
    {paidNow && <p role="status" className="studio-paid">
      <strong>Payment received. Thank you!</strong>{' '}
      {settings.everPublished ? 'Make your WhatsApp videos again for copies without the PREVIEW mark.'
        : 'Your invitation is ready: publish it below to get its share link. Then make your WhatsApp videos again: previews made before paying keep their PREVIEW mark until you do.'}</p>}

    {view === 'designs' && <Gallery current={settings.template.id} draftFor={draftFor} onUse={useDesign} />}

    {view === 'edit' && <div className={'studio-workspace' + (showPreview ? ' is-previewing' : '')}>
      <div className="studio-editor" ref={editorRef}>
        <ol className="studio-steps">
          {steps.map(item => <li key={item.key}>
            <button type="button" aria-current={item.key === step ? 'step' : undefined} onClick={() => setStep(item.key)}
              className={item.section && !design.sections.includes(item.section) ? 'is-unused' : undefined}>{item.title}</button>
          </li>)}
        </ol>
        <fieldset className="studio-panel workspace-fields" disabled={busy}>
          <legend><span>{current.title}</span><small>{current.hint}</small></legend>
          {unused && <p className="inv-editor-hint studio-unused">“{design.name}” doesn’t show this section. What you enter is kept and appears if you switch to a design that has it.</p>}
          {panels[current.key]}
          <div className="studio-step-nav">
            <button type="button" className="focus-secondary" disabled={index === 0} onClick={() => setStep(steps[index - 1].key)}>Back</button>
            {index < steps.length - 1 ? <button type="button" onClick={() => setStep(steps[index + 1].key)}>Next: {steps[index + 1].title}</button>
              : <button type="button" onClick={() => openStep('preview')}>Next: Preview</button>}
          </div>
        </fieldset>
      </div>
      <button type="button" className="studio-preview-toggle focus-secondary" aria-expanded={showPreview}
        onClick={() => setShowPreview(value => !value)}>{showPreview ? 'Close preview' : <><span className="studio-full">Show live preview</span><span className="studio-brief" aria-hidden="true">Preview</span></>}</button>
      <div className="studio-preview-column">{(showPreview || !narrow) && <PreviewFrame draft={draft} focus={current.section} sample={sampleGuest} full />}</div>
    </div>}

    {view === 'publish' && <div className="studio-publish">
      <div className="studio-publish-main">
      <section className="focus-card">
        <h2>Publish to guests</h2>
        {rsvpHref ? <p>Guests see the <strong>published</strong> version when they open their RSVP link, with their own RSVP inside.
          Saving keeps your changes in a draft that only you see, until you publish. Publishing doesn’t message anyone: share the links
          from <a href={rsvpHref}>Guest RSVP</a>.</p>
          : <p>Guests see the <strong>published</strong> version. Saving keeps your changes in a draft that only you see, until you publish.</p>}
        {!mayPublish && <p className="studio-video-note">Publishing comes with the Invitation Pack. Until then, keep designing and make
          preview videos in <button type="button" className="studio-link" onClick={() => setView('preview')}>3. Preview</button>.
          They carry a PREVIEW mark.</p>}
        <dl className="studio-state">
          <div><dt>Guests see</dt><dd>{settings.live ? 'This invitation' : 'The simple RSVP page'}</dd></div>
          <div><dt>Last published</dt><dd>{settings.publishedAt ? publishedTime.format(new Date(settings.publishedAt)) : 'Never'}</dd></div>
          <div><dt>Your draft</dt><dd>{dirty ? 'Has unsaved changes' : settings.unpublishedChanges ? 'Has changes guests don’t see yet'
            : settings.everPublished ? 'Matches what guests see' : 'Not published yet'}</dd></div>
        </dl>
        <ul className="studio-checklist">
          {checklist.map(([done, label]) => <li key={label} className={done ? 'is-done' : undefined}>
            <span className="studio-sr">{done ? 'Done: ' : 'To do: '}</span>{label}</li>)}
        </ul>
        <div className="focus-actions">
          {mayPublish && <button type="button" disabled={busy || !canPublish} onClick={() => void change('publish')}>
            {!settings.everPublished ? 'Publish invitation' : settings.live ? (canPublish ? 'Publish changes' : 'Published') : 'Publish again'}</button>}
          <button type="button" className="focus-secondary" onClick={openFullPreview}>Open full-screen preview</button>
          {rsvpHref && <a className="focus-secondary" href={rsvpHref}>Go to Guest RSVP links</a>}
        </div>
        {(settings.unpublishedChanges || settings.live) && <div className="focus-actions studio-quiet-actions">
          {settings.unpublishedChanges && !dirty && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
            if (window.confirm('Discard the changes guests haven’t seen? Your draft goes back to the published version.')) void change('discard')
          }}>Discard unpublished changes</button>}
          {settings.live && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
            if (window.confirm('Stop showing this invitation? Guests will see the simple RSVP page until you publish again.')) void change('unpublish')
          }}>Stop showing to guests</button>}
        </div>}
      </section>
      {familyPreview}
      {!mayPublish && wedding.plan === 'invitation' && <InvitationPackCheckout weddingId={wedding.id} beforeCheckout={beforeCheckout} />}
      {reminder}
      {settings.share && <ShareLink path={path} share={settings.share} live={settings.live} weddingName={wedding.name}
        onChange={share => setSettings(current => current && { ...current, share })} />}
      <section className="focus-card studio-next">
        <h2>Your WhatsApp videos</h2>
        <p>A 15-second save-the-date and a 30-second invite, made from your invitation, to send on WhatsApp.{mayPublish &&
          ' After you publish, make them again so they show what guests see.'}</p>
        <button type="button" onClick={() => setView('preview')}>Go to 3. Preview</button>
      </section>
      {upgradable && <InvitationPackCheckout weddingId={wedding.id} upgrade beforeCheckout={beforeCheckout} />}
      </div>
      <div className="studio-preview-column"><PreviewFrame draft={draft} sample={sampleGuest} /></div>
    </div>}

    {view === 'preview' && <div className={'studio-publish studio-check' + (showPreview ? ' is-previewing' : '')}>
      <div className="studio-publish-main">
      {!firstVideo && <section className="focus-card">
        <h2>Check your invitation</h2>
        <p>This is your draft, as a guest will see it. Look through every part, then ask your family or go on to Share.</p>
        <div className="focus-actions">
          <button type="button" onClick={seeDraft}>See it full screen</button>
          <button type="button" className="focus-secondary" onClick={() => setView('publish')}>Next: Share</button>
        </div>
      </section>}
      {firstVideo && <section className="focus-card studio-first-video">
        <h2>Your save-the-date is on its way</h2>
        <p>We’re making a free preview with your names and date. It takes about a minute. While you wait, or after watching it,
          personalise your invitation: functions, family and venue.</p>
        <button type="button" className="focus-secondary" onClick={() => { setFirstVideo(false); setView('edit') }}>2. Personalise your invitation</button>
      </section>}
      <WhatsAppVideo path={path} publishedAt={settings.publishedAt} weddingName={wedding.name} autoStart={firstVideo}
        invitationOnly={wedding.plan === 'invitation'} onPublish={() => setView('publish')} />
      {familyPreview}
      {!mayPublish && wedding.plan === 'invitation' && <InvitationPackCheckout weddingId={wedding.id} beforeCheckout={beforeCheckout} />}
      {reminder}
      {mayPublish && !settings.live && <section className="focus-card studio-next">
        <h2>Next: Share</h2>
        <p>Publish your invitation to get its share link. The invite video then shows what guests see.</p>
        <button type="button" onClick={() => setView('publish')}>Go to 4. Share</button>
      </section>}
      </div>
      {showPreview && <button type="button" className="studio-preview-toggle focus-secondary" onClick={() => setShowPreview(false)}>Close preview</button>}
      <div className="studio-preview-column">{(showPreview || !phone) && <PreviewFrame draft={draft} sample={sampleGuest} full />}</div>
    </div>}
  </div>
}
