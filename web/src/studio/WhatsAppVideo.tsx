import { useCallback, useEffect, useRef, useState } from 'react'
import { useWorkspaceData } from '../WorkspaceData'
import { trackFunnel } from '../funnel'
import { templates } from '../invitation/model'
import { thumbnailFor } from './designs'

type Kind = 'save-the-date' | 'invite'
type Language = 'english' | 'hindi' | 'tamil' | 'telugu'
type Video = { kind: Kind; language: Language; status: 'rendering' | 'ready' | 'failed'; progress: number; hasFile: boolean; bytes: number; requestedAt: string; finishedAt?: string; watermarked?: boolean; templateId?: string }
// paid is false for an unpaid invitation-only wedding: its videos are watermarked previews of the draft.
// drafted: the invitation has been started, so a save-the-date can be made before publishing.
// saveTheDateDesign is empty when the save-the-date uses the invitation's design.
type State = { enabled: boolean; published: boolean; drafted?: boolean; paid?: boolean; invitationDesign?: string; saveTheDateDesign?: string; videos: Video[] }

const kinds: { kind: Kind; title: string; hint: string }[] = [
  { kind: 'save-the-date', title: 'Save-the-date', hint: '15 seconds · the design opening, then the couple and the date. Send it early: it only needs your names and date.' },
  { kind: 'invite', title: 'Invitation', hint: '30 seconds · your whole invitation, then a reminder to reply' },
]
const languages: { value: Language; label: string }[] = [
  { value: 'english', label: 'English' }, { value: 'hindi', label: 'हिंदी' }, { value: 'tamil', label: 'தமிழ்' }, { value: 'telugu', label: 'తెలుగు' },
]
const busy = (video?: Video) => video?.status === 'rendering'
const designName = (id?: string) => templates.find(template => template.id === id)?.name ?? 'your design'
const sizeLabel = (bytes: number) => (bytes / 1048576).toFixed(1) + ' MB'

// Vertical MP4s made from the published invitation, for WhatsApp chats,
// Status and Instagram. A worker renders them in the background; this panel
// asks for a video, polls until it is ready, then plays, downloads or shares it.
// Renders run on AWS Lambda and usually take under a minute.
// autoStart: make the save-the-date at once, if there isn't one yet (a wedding just created from the invitations page).
export function WhatsAppVideo({ path, publishedAt, weddingName, invitationOnly = false, onPublish, autoStart = false }: {
  path: string; publishedAt?: string; weddingName: string; invitationOnly?: boolean; onPublish?: () => void; autoStart?: boolean
}) {
  const { request } = useWorkspaceData()
  const [state, setState] = useState<State>()
  const preview = state?.paid === false
  const [language, setLanguage] = useState<Language>('english')
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState<Kind>()
  const [starting, setStarting] = useState<Kind>()
  const [reused, setReused] = useState<Kind>()
  // Videos fetched for sharing, by kind and finish time, and a kind whose file is ready but whose share sheet didn't open.
  const shareFiles = useRef(new Map<string, File>())
  const [shareReady, setShareReady] = useState<Kind>()
  const [savingDesign, setSavingDesign] = useState(false)
  const base = path + '/videos'
  const autoStarted = useRef(false)

  const load = useCallback(async (signal?: AbortSignal) => {
    const next = await request<State>(base, undefined, signal)
    setState(next)
    return next
  }, [base, request])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(next => {
      const last = next.videos.find(video => video.kind === 'invite') ?? next.videos[0]
      if (last) setLanguage(last.language)
      // The same conditions as the Make video button for a save-the-date: switched on, and a draft or published invitation.
      if (autoStart && !autoStarted.current && next.enabled && (next.published || next.paid === false || next.drafted)
        && !next.videos.some(video => video.kind === 'save-the-date')) {
        autoStarted.current = true
        void make('save-the-date')
      }
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load videos.') })
    return () => controller.abort()
  }, [load])

  // Poll while a video is being made.
  const pending = state?.videos.some(busy)
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(() => { load().catch(() => undefined) }, 4000)
    return () => clearInterval(timer)
  }, [pending, load])

  async function make(kind: Kind) {
    setError('')
    setReused(undefined)
    setStarting(kind)
    try {
      const reply = await request<{ reused?: boolean }>(base, { kind, language })
      if (reply?.reused) setReused(kind)
      else trackFunnel('video_render')
      await load()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not start the video.') }
    finally { setStarting(undefined) }
  }

  async function chooseDesign(templateId: string) {
    setError('')
    setSavingDesign(true)
    try {
      await request(base + '/design', { templateId })
      setState(current => current && { ...current, saveTheDateDesign: templateId })
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save the design.') }
    finally { setSavingDesign(false) }
  }

  const fileURL = (video: Video, mode?: 'download' | 'share') => '/api/workspace' + base + '/' + video.kind +
    '?v=' + encodeURIComponent(video.finishedAt ?? video.requestedAt) + (mode ? '&' + mode + '=1' : '')

  // On phones, share the MP4 itself so WhatsApp gets a playable video. A phone opens the share sheet only
  // within a few seconds of the tap, and a video can take longer to fetch on mobile data: then the file is
  // kept, and the next tap shares it at once.
  async function share(video: Video) {
    setError('')
    const key = video.kind + ':' + (video.finishedAt ?? video.requestedAt)
    let file = shareFiles.current.get(key)
    // Kept from an earlier tap: a refusal now is the phone's answer, not a slow fetch.
    const kept = Boolean(file)
    setSharing(video.kind)
    try {
      if (!file) {
        try {
          const response = await fetch(fileURL(video, 'share'))
          if (!response.ok) throw new Error()
          const name = (weddingName.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'wedding') + '-' + video.kind + '.mp4'
          file = new File([await response.blob()], name, { type: 'video/mp4' })
        } catch {
          setError('Couldn’t load the video. Check your connection and try again.')
          return
        }
        shareFiles.current.set(key, file)
      }
      if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) throw new Error('unsupported')
      await navigator.share({ files: [file] })
      setShareReady(undefined)
    } catch (failure) {
      const name = failure instanceof DOMException ? failure.name : ''
      if (name === 'AbortError') setShareReady(undefined)
      else if (name === 'NotAllowedError' && !kept) setShareReady(video.kind)
      else {
        setShareReady(undefined)
        setError('Sharing didn’t work on this device. Download the video and send it from WhatsApp.')
      }
    } finally { setSharing(undefined) }
  }
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File([''], 'test.mp4', { type: 'video/mp4' })] })

  return <section className="focus-card studio-video" aria-labelledby="studio-video-title">
    <p className="studio-video-badge">{preview ? 'Free preview' : invitationOnly ? 'Included with your Invitation Pack' : 'Included with your Family Pass'}</p>
    <h2 id="studio-video-title">WhatsApp videos</h2>
    {preview || invitationOnly ? <>
      {/* When the PREVIEW mark goes: the three stages, with this wedding's marked. */}
      <ol className="studio-video-steps" aria-label="How your videos work">
        <li className={preview ? 'is-current' : 'is-done'} aria-current={preview ? 'step' : undefined}>
          <strong>Watch free previews</strong>
          <span>Make both videos to see how your design moves. Previews carry a PREVIEW mark and can’t be downloaded.</span></li>
        <li className={preview ? undefined : 'is-done'}>
          <strong>Get the Invitation Pack</strong>
          <span>{preview ? 'One payment for this wedding, below, covers your invitation link and both videos. It takes the mark away.' : 'Done. New videos have no PREVIEW mark.'}</span></li>
        <li className={preview ? undefined : 'is-current'} aria-current={preview ? undefined : 'step'}>
          <strong>Make them again, ready to send</strong>
          <span>Download them or share straight to WhatsApp. Videos made before the pack keep their mark until you make them again.</span></li>
      </ol>
      <p>The save-the-date only needs your names and date, so it can go out first, in this design or another one. The invite video shows
        {preview ? ' your draft for now, and your published invitation once you have the pack.' : ' your invitation as guests see it, once it’s published.'}</p>
    </> : <p>Vertical videos for WhatsApp chats, Status and Instagram. The invitation video shows your published invitation; the
      save-the-date can go out first, in the same design or another one, so guests don’t get the same film twice.</p>}
    {!state ? <p role="status">{error || 'Loading videos…'}</p> : !state.enabled
      ? <p className="studio-video-note">WhatsApp videos aren’t switched on yet. They’ll appear here soon.</p>
      : !state.published && !preview && !state.drafted
      ? <p className="studio-video-note">Add your names in the invitation studio first. The videos use them.</p>
      : <>
        {/* Bought the pack after making previews: those keep their mark until they're made again. */}
        {!preview && state.videos.some(video => video.hasFile && video.watermarked) && <p className="studio-video-remake" role="status">
          <strong>Make your videos again to remove the PREVIEW mark.</strong> Videos made before the Invitation Pack are previews.
          Tap “Make again without the mark” on each one for a clean copy you can download and share.</p>}
        <label className="focus-field studio-video-language">Closing card language
          <select value={language} onChange={event => setLanguage(event.target.value as Language)}>
            {languages.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <small>{preview ? 'The video shows your saved draft, then a closing card in this language.'
            : 'The invitation video shows your invitation as guests see it. Both end with a closing card in this language.'}</small>
        </label>
        <div className="studio-video-grid">
          {kinds.map(({ kind, title, hint }) => {
            const video = state.videos.find(item => item.kind === kind)
            // Paid weddings' invitation videos film the published invitation.
            const waiting = kind === 'invite' && !preview && !state.published
            const design = kind === 'save-the-date' && state.saveTheDateDesign || state.invitationDesign
            const otherDesign = Boolean(video?.hasFile && video.templateId && design && video.templateId !== design)
            const outdated = !preview && !otherDesign && video?.finishedAt && publishedAt && new Date(publishedAt) > new Date(video.finishedAt)
            // A preview made before paying stays watermarked until it is made again.
            const sendable = video?.hasFile && !preview && !video.watermarked
            // Paid, with a preview made before: making it again is the next step, so it's the main button.
            const remake = Boolean(!preview && video?.hasFile && video.watermarked)
            return <article key={kind} className="studio-video-item" data-kind={kind}>
              <h3>{title}</h3>
              <p className="studio-video-hint">{hint}</p>
              {kind === 'save-the-date' && <label className="focus-field studio-video-design">Design
                <span>
                  {thumbnailFor(design ?? '') && <img src={thumbnailFor(design ?? '')} alt="" width={39} height={84} />}
                  <select value={state.saveTheDateDesign ?? ''} disabled={savingDesign || busy(video)} onChange={event => void chooseDesign(event.target.value)}>
                    <option value="">Same as your invitation ({designName(state.invitationDesign)})</option>
                    {templates.filter(template => template.id !== state.invitationDesign).map(template =>
                      <option key={template.id} value={template.id}>{template.name}</option>)}
                  </select>
                </span>
              </label>}
              {video?.hasFile && <video className="studio-video-player" src={fileURL(video)} controls playsInline preload="metadata" />}
              {busy(video) && <p className="studio-video-status" role="status"><span className="studio-video-spinner" aria-hidden="true" />
                Making your video{video && video.progress > 0 ? ' · ' + Math.round(video.progress * 100) + '%' : ''}. This usually takes under a minute.</p>}
              {video?.status === 'failed' && <p className="studio-video-status" role="alert">We couldn’t make this video. Try again.</p>}
              {waiting && <p className="studio-video-status">Publish the invitation to make this video. It shows what guests see.
                {onPublish && <> <button type="button" className="studio-link" onClick={onPublish}>Go to 4. Publish & send</button></>}</p>}
              {otherDesign && !busy(video) && <p className="studio-video-status">Made with {designName(video?.templateId)}. Make it again to use {designName(design)}.</p>}
              {outdated && !remake && !busy(video) && <p className="studio-video-status">Made before your latest publish. Make it again to include the changes.</p>}
              {shareReady === kind && <p className="studio-video-status" role="status">Your video is ready. Tap “Ready: tap to share” to open WhatsApp.</p>}
              {reused === kind && !busy(video) && <p className="studio-video-status" role="status">Nothing has changed since this video was made, so here it is again.</p>}
              {preview && video?.hasFile && !busy(video) && <p className="studio-video-status">Remove the PREVIEW mark: it’s included in your
                Invitation Pack, with your invitation link.</p>}
              {!preview && video?.hasFile && video.watermarked && !busy(video) && <p className="studio-video-status">This is your preview, with the PREVIEW mark. Make it again for a clean video to send.</p>}
              <div className="focus-actions">
                <button type="button" className={video?.hasFile && !remake ? 'focus-secondary' : undefined} disabled={waiting || busy(video) || starting === kind} onClick={() => void make(kind)}>
                  {busy(video) || starting === kind ? 'Making…' : remake ? 'Make again without the mark' : video?.hasFile ? 'Make again' : 'Make video'}</button>
                {sendable && <a className={canShareFiles ? 'focus-secondary' : undefined} href={fileURL(video, 'download')}>
                  Download · {sizeLabel(video.bytes)}</a>}
                {sendable && canShareFiles && <button type="button" disabled={sharing === kind} onClick={() => void share(video)}>
                  {sharing === kind ? 'Getting the video…' : shareReady === kind ? 'Ready: tap to share' : 'Share to WhatsApp'}</button>}
              </div>
            </article>
          })}
        </div>
        <p className="inv-editor-hint">{preview ? 'After you change the draft, save it and make the video again.'
          : 'After you change the invitation, publish and make the video again.'}</p>
      </>}
    {error && state && <p role="alert">{error}</p>}
  </section>
}
