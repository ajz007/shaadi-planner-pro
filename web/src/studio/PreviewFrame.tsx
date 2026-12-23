import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { PreviewDraft, PreviewMessage, StudioMessage } from '../invitation/InvitationPreview'
import type { SectionKey } from '../invitation/model'

export type Device = 'phone' | 'desktop' | 'video'
type Outgoing = StudioMessage extends infer M ? M extends StudioMessage ? Omit<M, 'source'> : never : never
const devices: Record<Device, { width: number; height: number; label: string }> = {
  phone: { width: 390, height: 820, label: 'Phone' },
  desktop: { width: 1280, height: 800, label: 'Desktop' },
  video: { width: 390, height: 820, label: 'Video' },
}

// Matches the phone layout in studio.css.
export const phoneScreen = '(max-width: 760px)'
// Up to this width the editor's preview is closed until asked for.
export const narrowScreen = '(max-width: 1100px)'
export function useScreen(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const screen = window.matchMedia(query)
    const change = () => setMatches(screen.matches)
    change()
    screen.addEventListener('change', change)
    return () => screen.removeEventListener('change', change)
  }, [query])
  return matches
}

// The live preview runs the real guest page inside an iframe. Designs use
// full-screen openings, lock scrolling and bring their own fonts and styles,
// so they need their own document; the iframe gets the draft by postMessage.
// With video, a third "Video" view shows it in place of the page (the public
// /invitations page passes the design's sample video). onDevice reports the
// chosen view, so a page can give the desktop preview more room.
// sample names the guest the greeting is made for, so nobody takes it for a real one.
// full gives the page the whole space on phones, without a drawn phone around it.
export function PreviewFrame({ draft, focus, label = 'Live preview', video, onDevice, sample, full = false }: {
  draft: PreviewDraft; focus?: SectionKey; label?: string; video?: ReactNode; onDevice?: (device: Device) => void; sample?: string; full?: boolean
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const ready = useRef(false)
  const [device, setDevice] = useState<Device>('phone')
  const [scale, setScale] = useState(1)
  const size = devices[device]
  const [phone, setPhone] = useState(() => window.matchMedia(phoneScreen).matches)
  useEffect(() => {
    const screen = window.matchMedia(phoneScreen)
    const change = () => { ready.current = false; setPhone(screen.matches) }
    screen.addEventListener('change', change)
    return () => screen.removeEventListener('change', change)
  }, [])
  const fills = full && phone

  const send = (message: Outgoing) => {
    if (ready.current) frame.current?.contentWindow?.postMessage({ source: 'shaadi-studio', ...message }, window.location.origin)
  }

  useEffect(() => {
    const receive = (event: MessageEvent<PreviewMessage>) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.source !== 'shaadi-preview') return
      ready.current = true
      send({ type: 'draft', draft })
      // A preview opened partway through the steps shows the section being edited. The first step keeps the opening.
      if (focus && focus !== 'hero') send({ type: 'focus', section: focus })
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  })

  // Typing updates the preview after a short pause instead of on every key.
  useEffect(() => {
    const timer = window.setTimeout(() => send({ type: 'draft', draft }), 200)
    return () => clearTimeout(timer)
  }, [draft]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focus) send({ type: 'focus', section: focus }) }, [focus]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const element = stage.current
    if (!element) return
    const fit = () => setScale(Math.min(1, element.clientWidth / size.width, (window.innerHeight - 220) / size.height))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    window.addEventListener('resize', fit)
    return () => { observer.disconnect(); window.removeEventListener('resize', fit) }
  }, [size.width, size.height])

  const sampleNote = sample && <p className="studio-sample">“{sample}” is a sample name. Each guest sees their own.</p>
  const replay = <button type="button" className="focus-secondary" onClick={() => send({ type: 'replay' })}>Replay opening</button>

  if (fills) return <section className="studio-preview is-full" aria-label={label}>
    <div className="studio-preview-bar">{sampleNote}{replay}</div>
    <iframe key="full" ref={frame} src="/invitation-preview?embed" title={label} />
  </section>
  return <section className="studio-preview" aria-label={label}>
    <div className="studio-preview-bar">
      <div className="studio-segmented" role="group" aria-label="Preview size">
        {(Object.keys(devices) as Device[]).filter(key => key !== 'video' || video).map(key => <button key={key} type="button" aria-pressed={device === key}
          onClick={() => { ready.current = false; setDevice(key); onDevice?.(key) }}>{devices[key].label}</button>)}
      </div>
      {device !== 'video' && replay}
    </div>
    {sampleNote}
    <div className="studio-stage" ref={stage}>
      {device === 'video' ? <div className="studio-video-view">{video}</div>
        : <div className="studio-device-box" style={{ width: size.width * scale, height: size.height * scale }}>
          <div className={'studio-device is-' + device} style={{ width: size.width, height: size.height, transform: `scale(${scale})` }}>
            <iframe key={device} ref={frame} src="/invitation-preview?embed" title={label} width={size.width} height={size.height} />
          </div>
        </div>}
    </div>
  </section>
}
