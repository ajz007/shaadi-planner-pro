// WhatsApp videos made from the family's own invitation design. The planner's
// template component is mounted as it is on the guest page (360 × 640 CSS
// pixels, rendered at 3× for 1080 × 1920), and the video:
//   1. holds on the design's closed opening screen (the first frame is the
//      thumbnail WhatsApp shows) with a tap on its open button,
//   2. cross-fades to the opened invitation and films it section by section,
//      as shots with their own framing, push-in and entrances, spending
//      longest on the couple and the functions,
//   3. ends on a reply card in the design's own colours and fonts.
//
// Templates animate on wall-clock time (timers, CSS animations, canvases),
// which a video can't capture: frames render out of order across several
// Lambdas. So every template's scripts run in its reduced-motion mode, which
// each one already supports. Its CSS animations (flickering diyas, swaying
// tassels, falling petals) still play, seeked to the frame on every frame.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ComponentType, ReactNode } from 'react'
import { AbsoluteFill, Easing, Sequence, cancelRender, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { setInvitationClock } from '../../../web/src/invitation/effects'
import { optionsFor, templateFor } from '../../../web/src/invitation/model'
import type { SectionKey, TemplateManifest } from '../../../web/src/invitation/model'
import { coupleNames } from '../../../web/src/invitation/names'
import type { TemplateProps } from '../../../web/src/invitation/types'
import { Glints, LightSweep, Petals, seekCssAnimations } from '../engine/motion'
import { QrCode } from '../engine/QrCode'
import { addIndicFallback, loadIndicFonts } from './indicFonts'
import { labels } from './labels'
import { locales, mainPlace } from './snapshot'
import type { PlannerSnapshot } from './snapshot'

export const TEMPLATE_W = 360
export const TEMPLATE_H = 640
// Rendered at 3× so the output is 1080 × 1920 with crisp text.
export const TEMPLATE_SCALE = 3

export type VideoKind = 'save-the-date' | 'invite'

type Timing = { total: number; opening: number; fade: number; card: number }
export const timings: Record<VideoKind, Timing> = {
  // 15 s: opening, the top of the invitation (blessing, names, date), card.
  'save-the-date': { total: 450, opening: 75, fade: 15, card: 120 },
  // 30 s: opening, the whole invitation, reply card.
  invite: { total: 900, opening: 105, fade: 15, card: 135 },
}

// Relative time spent on each section. Zero skips it (the RSVP form needs a
// guest's own link, so it never appears).
const weights: Record<VideoKind, Partial<Record<SectionKey, number>>> = {
  'save-the-date': { blessing: 0.8, hero: 2.6, countdown: 1, couple: 2.4 },
  invite: { blessing: 1.2, hero: 2, countdown: 0.6, couple: 2.2, events: 3.4, family: 1.2, venue: 1, contacts: 0.7, closing: 1.2 },
}

// ---------------------------------------------------------------------------
// Reduced motion for every template, before any of them loads.
if (typeof window !== 'undefined' && !('__videoMotion' in window)) {
  Object.assign(window, { __videoMotion: true })
  const original = window.matchMedia.bind(window)
  window.matchMedia = (query: string) => {
    const list = original(query)
    if (!/prefers-reduced-motion:\s*reduce/.test(query)) return list
    return new Proxy(list, {
      get(target, key) {
        if (key === 'matches') return true
        const value = Reflect.get(target, key, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  }
}

// Countdowns tick with the frames: the time is when the render was requested
// plus the frame's time, the same in every Lambda.
const clock = { now: 0, ticks: new Set<() => void>() }
setInvitationClock({ now: () => clock.now, subscribe: tick => { clock.ticks.add(tick); return () => { clock.ticks.delete(tick) } } })

// Puts the page's clocks at the frame: CSS animations and countdowns. Set in
// render, so a template mounting on this frame reads the right time too.
function useFrameTime(frame: number, start: number, ready: unknown) {
  const { fps } = useVideoConfig()
  const time = frame * 1000 / fps
  clock.now = start + time
  useLayoutEffect(() => {
    seekCssAnimations(time)
    clock.ticks.forEach(tick => tick())
  }, [time, start, ready])
}

// Each design is its own chunk, so only the family's design (and its CSS)
// loads in the render's browser.
const templateModules = require.context('../../../web/src/invitation/templates', true, /^\.\/[^/]+\/Template\.tsx$/, 'lazy')
async function loadTemplate(id: string) {
  const key = `./${id}/Template.tsx`
  const found = templateModules.keys().includes(key) ? key : `./${templateFor(id).id}/Template.tsx`
  return (await templateModules<Promise<{ default: ComponentType<TemplateProps> }>>(found)).default
}

async function photoBase64(photo?: string) {
  if (!photo) return undefined
  if (photo.startsWith('data:')) return photo.slice(photo.indexOf(',') + 1)
  const response = await fetch(photo)
  if (!response.ok) throw new Error(`could not fetch the couple photo (${response.status})`)
  const blob = await response.blob()
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return url.slice(url.indexOf(',') + 1)
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))

async function waitFor(check: () => boolean, ms: number) {
  for (const started = Date.now(); !check() && Date.now() - started < ms;) await sleep(40)
}

// Templates also switch motion off in CSS, under @media (prefers-reduced-
// motion: reduce), which the matchMedia patch above can't reach. Copy those
// rules out of their media blocks so they always apply, except for
// `animation`: the video plays those on its own clock (seekCssAnimations).
function applyReducedMotionCss() {
  if (document.getElementById('video-reduced-motion')) return
  const rules: string[] = []
  const walk = (list: CSSRuleList) => {
    for (const rule of list) {
      if (rule instanceof CSSMediaRule) {
        if (/prefers-reduced-motion:\s*reduce/.test(rule.conditionText)) rules.push(...[...rule.cssRules].map(inner => inner.cssText))
        else walk(rule.cssRules)
      } else if (rule instanceof CSSSupportsRule) walk(rule.cssRules)
    }
  }
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules) } catch { /* cross-origin (Google Fonts) */ }
  }
  const style = document.createElement('style')
  style.id = 'video-reduced-motion'
  style.textContent = rules.join('\n')
  document.head.appendChild(style)
  for (const rule of style.sheet?.cssRules ?? []) {
    if (!(rule instanceof CSSStyleRule)) continue
    for (const name of [...rule.style]) if (name.startsWith('animation')) rule.style.removeProperty(name)
  }
}

// Fonts arrive through <link> tags the template adds (useFonts), then load
// as text uses them. Images are decoded so no frame shows a half-drawn photo.
async function settle(root: HTMLElement, indicStack: string) {
  applyReducedMotionCss()
  await nextPaint()
  const links = () => [...document.querySelectorAll<HTMLLinkElement>('link[data-invitation-fonts]')]
  await waitFor(() => links().every(link => !!link.sheet), 10000)
  addIndicFallback(root, indicStack)
  void root.offsetHeight
  await document.fonts.ready
  await Promise.all([...root.querySelectorAll('img')].map(image => image.decode().catch(() => undefined)))
  await document.fonts.ready
  await nextPaint()
}

// Templates may scatter stars or petals with Math.random. Seeding it while a
// template mounts keeps those identical in every Lambda that renders a chunk.
// Remotion uses Math.random for its own handles, so the seed is undone as
// soon as the template has mounted.
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const realRandom = Math.random
let mounting = 0
function Seeded({ children }: { children: ReactNode }) {
  const started = useRef(false)
  if (!started.current) {
    started.current = true
    mounting++
    Math.random = seeded(20270214)
  }
  // Runs after the template's own mount effects. Restores the real function
  // once every template mounting together has mounted (the two copies of
  // the invitation, or the opening and the invitation).
  useEffect(() => { if (--mounting === 0) Math.random = realRandom }, [])
  return children
}

// ---------------------------------------------------------------------------
// indicStack: fallback fonts for the Indian scripts the wedding uses (indicFonts.ts).
// startedAt: the countdown's time at frame 0.
type Loaded = { Template: ComponentType<TemplateProps>; props: TemplateProps; manifest: TemplateManifest; indicStack: string; startedAt: number }

function templateProps(snapshot: PlannerSnapshot, coverPhoto: string | undefined): Omit<Loaded, 'Template' | 'indicStack' | 'startedAt'> {
  const manifest = templateFor(snapshot.templateId)
  const options = optionsFor(manifest, snapshot.templateOptions as Record<string, string | boolean>)
  return {
    manifest,
    props: {
      page: { name: snapshot.weddingName, date: snapshot.weddingDate, timeZone: snapshot.timeZone,
        design: { heading: snapshot.heading ?? '', coverPhoto } },
      // No phone numbers in a video that may be posted publicly (the app
      // already leaves them out); templates hide the empty section.
      invitation: { template: { id: manifest.id, version: manifest.version, options }, content: { ...snapshot.content, contacts: [] },
        hasMusic: false, events: snapshot.events },
      manifest, options,
    },
  }
}

const isLatin = (text: string) => /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}&]*$/u.test(text)

// The design's background, accent and deepest ink, from its palette swatch.
function swatch(manifest: TemplateManifest, options: TemplateProps['options']) {
  const palette = manifest.options.find(option => option.key === 'palette')
  const choice = palette?.type === 'choice' ? palette.choices.find(choice => choice.value === options.palette) : undefined
  const [background = '#fffaf2', accent = '#b0812c', ink = '#5a1e1e'] = choice?.swatch ?? []
  return { background, accent, ink }
}

// ---------------------------------------------------------------------------
// The opened invitation, filmed section by section.
//
// Each section is a shot: framed for the 9:16 screen (short sections are
// enlarged), with a slow push-in, and its text and art (the elements a
// template marks data-reveal) rising in as the shot reaches them. Shots
// cross-fade, so the invitation is mounted twice and alternate shots use
// alternate copies. The couple's names wipe in on the shot that shows them.

// Fonts and colours the closing card borrows from the rendered design.
type Look = { names: string; body: string; namesColor: string; bodyColor: string }
type Reveal = { index: number; at: number }
type Shot = { key: SectionKey; start: number; end: number; from: number; to: number; scale: number; push: number; reveals: Reveal[]; names: Reveal[] }
type Layout = { shots: Shot[]; look: Look }

// Frames each cross-fade takes, and the most a short section is enlarged.
const crossFade = 14
const maxZoom = 1.12
const pushIn = 0.035
// The element that shows a couple's name the largest (the design's hero
// names) gives the font for the card's names.
function lookOf(root: Element, firstName: string): Look {
  let best: Element | undefined, size = 0
  for (const element of root.querySelectorAll('h1, h2, h3, p, div, span, strong, em')) {
    if (!firstName || !element.textContent?.includes(firstName)) continue
    // Only elements whose own text holds the name, not containers of it.
    const own = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.includes(firstName))
    const fontSize = parseFloat(getComputedStyle(element).fontSize)
    if (own && fontSize > size) { best = element; size = fontSize }
  }
  const heading = best ?? root.querySelector('h1, h2, h3') ?? root
  const paragraph = root.querySelector('p') ?? root
  return { names: getComputedStyle(heading).fontFamily, namesColor: getComputedStyle(heading).color,
    body: getComputedStyle(paragraph).fontFamily, bodyColor: getComputedStyle(paragraph).color }
}

// WCAG contrast between two CSS colours (#rrggbb or rgb()/rgba()).
function channels(color: string) {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1]
  const values = hex ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) : (color.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number)
  return values.length >= 3 ? values : [0, 0, 0]
}
// Gradient text is drawn with a transparent colour; it can't be reused.
const opaque = (color: string) => (channels(color)[3] ?? 1) >= 0.6
function luminance(color: string) {
  const [r, g, b] = channels(color).map(value => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}
// The first of the design's colours that reads well on the card; failing
// that, the first one deepened (or lightened, on a dark card) until it does.
function readable(background: string, candidates: string[], minimum = 4) {
  const usable = candidates.filter(opaque)
  const good = usable.find(color => contrast(color, background) >= minimum)
  if (good) return good
  const base = channels(usable[0] ?? '#808080')
  const target = luminance(background) > 0.4 ? [24, 14, 10] : [255, 255, 255]
  for (let t = 0.1; t < 1; t += 0.1) {
    const mixed = `rgb(${base.slice(0, 3).map((value, i) => Math.round(value + (target[i] - value) * t)).join(', ')})`
    if (contrast(mixed, background) >= minimum) return mixed
  }
  return `rgb(${target.join(', ')})`
}

// Elements that show the couple's names in the design's large type: the
// largest that holds either name in its own text, and any nearly as large.
function nameElements(root: Element, names: string[]) {
  const found: { element: Element; size: number }[] = []
  for (const element of root.querySelectorAll('h1, h2, h3, p, div, span, strong, em')) {
    const own = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE
      && names.some(name => name && node.textContent?.includes(name)))
    if (own) found.push({ element, size: parseFloat(getComputedStyle(element).fontSize) })
  }
  const largest = Math.max(0, ...found.map(entry => entry.size))
  return found.filter(entry => entry.size >= largest * 0.75).map(entry => entry.element)
}

const eased = (from: number, to: number, progress: number) => from + (to - from) * Easing.inOut(Easing.sin)(Math.min(1, Math.max(0, progress)))

// Where the camera is in a shot: the page's scroll position and the zoom.
function cameraAt(shot: Shot, frame: number) {
  const progress = (frame - shot.start) / Math.max(1, shot.end - shot.start)
  return { y: eased(shot.from, shot.to, progress), zoom: shot.scale * (1 + shot.push * Math.min(1, Math.max(0, progress))) }
}

function planShots(scroller: HTMLElement, kind: VideoKind, start: number, end: number, names: string[]): Shot[] {
  const viewport = scroller.clientHeight
  const max = Math.max(0, scroller.scrollHeight - viewport)
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop
  const topOf = (element: Element) => element.getBoundingClientRect().top - origin
  const all = [...scroller.querySelectorAll('*')]
  const anchors = [...scroller.querySelectorAll<HTMLElement>('[data-section]')]
    .map(anchor => ({ key: anchor.dataset.section as SectionKey, top: topOf(anchor) }))
    .sort((a, b) => a.top - b.top)
  let sections = anchors.map((anchor, i) => ({ ...anchor, bottom: anchors[i + 1]?.top ?? scroller.scrollHeight }))
    .filter(section => (weights[kind][section.key] ?? 0) > 0 && section.bottom - section.top > 8)
  // A design without anchors is filmed as one long shot.
  if (!sections.length) sections = [{ key: 'hero', top: 0, bottom: kind === 'invite' ? scroller.scrollHeight : viewport }]

  // Where each line of text sits, so zooming never crops words at the sides.
  const width = scroller.clientWidth, left = scroller.getBoundingClientRect().left
  const lines: { top: number; left: number; right: number }[] = []
  const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue
    range.selectNodeContents(node)
    const box = range.getBoundingClientRect()
    if (box.width && box.height) lines.push({ top: box.top - origin, left: box.left - left, right: box.right - left })
  }

  const clamp = (y: number) => Math.min(max, Math.max(0, y))
  const framing = sections.map(section => {
    const height = section.bottom - section.top
    const weight = weights[kind][section.key] ?? 1
    // The most this section can be enlarged with its text still on screen.
    const text = lines.filter(line => line.top >= section.top && line.top < section.bottom)
    const reach = Math.max(1, ...text.map(line => Math.max(width / 2 - line.left, line.right - width / 2)))
    const fits = (width / 2 - 6) / reach
    const fit = (scale: number) => ({ scale, push: Math.max(0.012, Math.min(pushIn, fits / scale - 1)) })
    if (height <= viewport * 0.95) {
      // Centred, enlarged to fill the screen, drifting slightly.
      const centre = clamp((section.top + section.bottom) / 2 - viewport / 2)
      return { ...section, from: clamp(centre - 6), to: clamp(centre + 6), weight,
        ...fit(Math.max(1, Math.min(maxZoom, fits, viewport * 0.9 / height))) }
    }
    // Tall sections pan from their top to their bottom.
    return { ...section, from: clamp(section.top - 12), to: clamp(section.bottom - viewport * 0.9), ...fit(1),
      weight: weight * (0.6 + 0.4 * Math.min(3, height / viewport)) }
  })

  // Shots overlap by the cross-fade.
  const available = end - start + crossFade * (framing.length - 1)
  const total = framing.reduce((sum, shot) => sum + shot.weight, 0)
  let at = start
  const reveals = [...scroller.querySelectorAll('[data-reveal]')].map(element => ({ index: all.indexOf(element), top: topOf(element) }))
  const nameTargets = nameElements(scroller, names).map(element => ({ index: all.indexOf(element), top: topOf(element) }))
  return framing.map(section => {
    const length = Math.max(30, available * section.weight / total)
    const shot: Shot = { key: section.key, start: at, end: at + length, from: section.from, to: section.to,
      scale: section.scale, push: section.push, reveals: [], names: [] }
    at += length - crossFade
    // When an element first shows on screen during the shot.
    const seenAt = (top: number) => {
      for (let frame = shot.start; frame <= shot.end; frame += 2) {
        const { y, zoom } = cameraAt(shot, frame)
        if (top < y + viewport / 2 + viewport / (2 * zoom) - 24) return frame
      }
      return shot.end
    }
    const inside = (top: number) => top >= section.top - 4 && top < section.bottom
    // Elements on screen from the start rise one after another; the rest
    // as the camera reaches them.
    let order = 0
    shot.reveals = reveals.filter(reveal => inside(reveal.top)).map(reveal => {
      const seen = seenAt(reveal.top)
      return { index: reveal.index, at: seen <= shot.start ? shot.start + 6 + Math.min(order++, 7) * 4 : seen }
    })
    shot.names = nameTargets.filter(target => inside(target.top))
      .map((target, i) => ({ index: target.index, at: Math.max(shot.start + 8, seenAt(target.top)) + i * 10 }))
    return shot
  })
}

// The shot a copy of the invitation shows at a frame: the latest one started
// among the shots it films (copies alternate).
function shotFor(shots: Shot[], copy: number, frame: number) {
  let found: Shot | undefined
  shots.forEach((shot, i) => { if (i % 2 === copy && shot.start <= frame) found = shot })
  return found ?? (copy === 0 ? shots[0] : undefined)
}

// Sets the inline styles that animate a copy's reveals and names at a frame.
function stageCopy(root: HTMLElement, shot: Shot | undefined, frame: number) {
  const all = root.querySelectorAll<HTMLElement>('*')
  for (const element of root.querySelectorAll<HTMLElement>('[data-reveal]')) { element.style.opacity = ''; element.style.transform = '' }
  for (const reveal of shot?.reveals ?? []) {
    const element = all[reveal.index]
    if (!element) continue
    const t = Easing.out(Easing.cubic)(Math.min(1, Math.max(0, (frame - reveal.at) / 16)))
    element.style.opacity = String(t)
    element.style.transform = t < 1 ? `translateY(${(1 - t) * 16}px)` : ''
  }
  for (const name of shot?.names ?? []) {
    const element = all[name.index]
    if (!element) continue
    // Wipes open from the middle.
    const t = Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, (frame - name.at) / 24)))
    element.style.clipPath = t < 1 ? `inset(-30% ${(1 - t) * 50}% -30% ${(1 - t) * 50}%)` : ''
  }
}

// One copy of the invitation: opens it, waits for fonts and images, then
// reports its scrolling element.
function InvitationCopy({ loaded, onReady, style, scrollerRef }: {
  loaded: Loaded; onReady: (element: HTMLDivElement) => void; style: CSSProperties; scrollerRef: (element: HTMLDivElement | null) => void
}) {
  const own = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const element = own.current
    if (!element) return
    let cancelled = false
    ;(async () => {
      // Tap the design's open button until the opening has gone (in reduced
      // motion it skips straight to the invitation).
      for (let i = 0; i < 40 && element.querySelector('[data-open]'); i++) {
        element.querySelector<HTMLElement>('[data-open]')?.click()
        await sleep(80)
      }
      await settle(element, loaded.indicStack)
      if (!cancelled) onReady(element)
    })().catch(error => cancelRender(error))
    return () => { cancelled = true }
  }, [loaded.indicStack, onReady])
  // The transform is always set, so fixed-position art keeps the same
  // containing block on every frame.
  return <AbsoluteFill style={style}>
    <div ref={element => { own.current = element; scrollerRef(element) }} className="video-scroller video-template"
      style={{ position: 'absolute', inset: 0, overflowY: 'scroll', overflowX: 'hidden', isolation: 'isolate' }}>
      <Seeded><loaded.Template {...loaded.props} /></Seeded>
    </div>
  </AbsoluteFill>
}

function OpenedInvitation({ loaded, kind, snapshot, from }: { loaded: Loaded; kind: VideoKind; snapshot: PlannerSnapshot; from: number }) {
  const local = useCurrentFrame()
  const frame = local + from
  const timing = timings[kind]
  const cardAt = timing.total - timing.card
  const copies = useRef<(HTMLDivElement | null)[]>([null, null])
  const [ready, setReady] = useState<HTMLDivElement[]>([])
  const [layout, setLayout] = useState<Layout>()
  const [handle] = useState(() => delayRender('Opening the invitation', { timeoutInMilliseconds: 60000 }))
  const onReady = useCallback((element: HTMLDivElement) => setReady(list => list.includes(element) ? list : [...list, element]), [])

  useEffect(() => {
    const first = copies.current[0]
    if (ready.length < 2 || !first || layout) return
    const root = first.firstElementChild ?? first
    const names = coupleNames(snapshot.content, snapshot.heading || snapshot.weddingName)
    setLayout({ shots: planShots(first, kind, from, cardAt + crossFade, names), look: lookOf(root, names[0]) })
  }, [ready, kind, from, cardAt, snapshot, layout])
  useEffect(() => { if (layout) continueRender(handle) }, [layout, handle])
  useFrameTime(frame, loaded.startedAt, layout)

  const shots = layout?.shots ?? []
  const current = [shotFor(shots, 0, frame), shotFor(shots, 1, frame)]
  // The copy whose shot started last is on top, fading in.
  const top = (current[1]?.start ?? -1) > (current[0]?.start ?? -1) ? 1 : 0
  useLayoutEffect(() => {
    copies.current.forEach((element, copy) => {
      if (!element || !layout) return
      const shot = current[copy]
      if (shot) element.scrollTop = cameraAt(shot, frame).y
      stageCopy(element, shot, frame)
    })
  })

  const style = (copy: number): CSSProperties => {
    const shot = current[copy]
    const zoom = shot ? cameraAt(shot, frame).zoom : 1
    const opacity = !shot ? 0 : copy === top ? interpolate(frame, [shot.start, shot.start + crossFade], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1
    // The first shot fades up from the opening screen instead.
    const first = shot === shots[0]
    return { opacity: first ? 1 : opacity, zIndex: copy === top ? 1 : 0, transform: `scale(${zoom})` }
  }
  const fadeIn = interpolate(local, [0, timing.fade], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) })
  const palette = swatch(loaded.manifest, loaded.props.options)
  const namesShot = shots.find(shot => shot.names.length)
  return <AbsoluteFill style={{ opacity: fadeIn }}>
    {[0, 1].map(copy => <InvitationCopy key={copy} loaded={loaded} onReady={onReady} style={style(copy)}
      scrollerRef={element => { copies.current[copy] = element }} />)}
    <AbsoluteFill style={{ zIndex: 1, pointerEvents: 'none' }}>
      <Atmosphere manifest={loaded.manifest} accent={palette.accent} background={palette.background} />
      {namesShot && <Sequence from={Math.round(Math.max(...namesShot.names.map(name => name.at)) + 18 - from)} durationInFrames={40} layout="none">
        <LightSweep duration={34} />
      </Sequence>}
    </AbsoluteFill>
    {layout && frame >= cardAt && <ClosingCard loaded={loaded} kind={kind} snapshot={snapshot} look={layout.look} at={frame - cardAt} />}
  </AbsoluteFill>
}

// Gentle motion over the whole invitation, chosen by the design's tags:
// sparkles for night designs, petals for festive or romantic ones, and
// drifting motes of light for the rest.
function Atmosphere({ manifest, accent, background }: { manifest: TemplateManifest; accent: string; background: string }) {
  const light = `color-mix(in srgb, ${accent} 45%, white)`
  if (manifest.tags.time === 'night') return <Glints seed={manifest.id} count={26} colors={[light, '#fff6dc']} size={[1.2, 2.6]} rise={0.12} />
  if (manifest.tags.mood.some(mood => mood === 'festive' || mood === 'romantic')) {
    return <AbsoluteFill style={{ opacity: 0.75 }}>
      <Petals seed={manifest.id} count={12} speed={0.32} size={[6, 10]} colors={[accent, light, `color-mix(in srgb, ${accent} 60%, ${background})`]} />
    </AbsoluteFill>
  }
  return <Glints seed={manifest.id} count={18} colors={[light]} size={[1.5, 3.2]} rise={0.25} blur />
}

// ---------------------------------------------------------------------------
// The closed opening screen.

function OpeningScreen({ loaded, kind }: { loaded: Loaded; kind: VideoKind }) {
  const frame = useCurrentFrame()
  const timing = timings[kind]
  const root = useRef<HTMLDivElement>(null)
  const [tap, setTap] = useState<{ x: number; y: number } | null>()
  const [handle] = useState(() => delayRender('Drawing the opening screen', { timeoutInMilliseconds: 60000 }))

  useEffect(() => {
    const element = root.current
    if (!element) return
    let cancelled = false
    ;(async () => {
      await settle(element, loaded.indicStack)
      if (cancelled) return
      // Measured on screen, where the push-in may already scale the page.
      const button = element.querySelector('[data-open]')?.getBoundingClientRect()
      const box = element.getBoundingClientRect()
      const scale = box.width / element.offsetWidth || 1
      setTap(button && button.width
        ? { x: (button.left - box.left + button.width / 2) / scale, y: (button.top - box.top + button.height / 2) / scale } : null)
    })().catch(error => cancelRender(error))
    return () => { cancelled = true }
  }, [loaded.indicStack])
  useEffect(() => { if (tap !== undefined) continueRender(handle) }, [tap, handle])
  useFrameTime(frame, loaded.startedAt, tap)

  // A slow push-in, then a tap on the open button just before the cut.
  const zoom = interpolate(frame, [0, timing.opening], [1, 1.045])
  const tapAt = timing.opening - 30
  const ripple = interpolate(frame, [tapAt, tapAt + 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) })
  const press = interpolate(frame, [tapAt - 8, tapAt, tapAt + 8], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
    <div ref={root} className="video-template" style={{ position: 'absolute', inset: 0, overflow: 'hidden', isolation: 'isolate' }}>
      <Seeded><loaded.Template {...loaded.props} /></Seeded>
    </div>
    {tap && frame >= tapAt - 8 && <div style={{ position: 'absolute', left: tap.x, top: tap.y, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', width: 120, height: 120, left: -60, top: -60, borderRadius: '50%',
        border: '2px solid rgb(255 255 255 / .9)', boxShadow: '0 0 18px rgb(255 255 255 / .6)',
        transform: `scale(${0.15 + ripple * 0.85})`, opacity: (1 - ripple) * 0.9 }} />
      <div style={{ position: 'absolute', width: 34, height: 34, left: -17, top: -17, borderRadius: '50%',
        background: 'rgb(255 255 255 / .55)', boxShadow: '0 0 14px rgb(255 255 255 / .7)', opacity: press, transform: `scale(${0.8 + press * 0.2})` }} />
    </div>}
  </AbsoluteFill>
}

// ---------------------------------------------------------------------------
// The closing card: who, when, where, and how to reply.

function ClosingCard({ loaded, kind, snapshot, look, at }: { loaded: Loaded; kind: VideoKind; snapshot: PlannerSnapshot; look: Look; at: number }) {
  const palette = swatch(loaded.manifest, loaded.props.options)
  const { background } = palette
  const ink = readable(background, [look.bodyColor, palette.ink])
  const namesColor = readable(background, [look.namesColor, palette.accent, ink])
  const accent = readable(background, [palette.accent, namesColor], 3)
  const text = labels[snapshot.language] ?? labels.english
  const locale = locales[snapshot.language] ?? 'en-IN'
  const [first, second] = coupleNames(snapshot.content, snapshot.heading || snapshot.weddingName)
  const names = `${first} & ${second}`
  const date = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(snapshot.weddingDate + 'T00:00:00Z'))
  const rsvpBy = snapshot.content.rsvpBy
    ? new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(snapshot.content.rsvpBy + 'T00:00:00Z')) : ''
  const place = mainPlace(snapshot)
  const kicker = kind === 'invite' ? text.rsvpTitle : text.saveTheDate.join(' ')

  const fade = interpolate(at, [0, 14], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.quad) })
  const rise = (delay: number): CSSProperties => {
    const progress = interpolate(at, [delay, delay + 16], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
    return { opacity: progress, transform: `translateY(${(1 - progress) * 14}px)` }
  }
  const caps = (value: string): CSSProperties => isLatin(value) ? { textTransform: 'uppercase', letterSpacing: '.24em' } : { letterSpacing: 0 }
  const nameSize = Math.max(24, Math.min(36, 36 - Math.max(0, names.length - 14) * 0.9))

  return <AbsoluteFill style={{ zIndex: 1, opacity: fade, background: `radial-gradient(circle at 50% 42%, color-mix(in srgb, ${background} 88%, ${accent}), ${background} 70%)` }}>
    <div style={{ position: 'absolute', inset: 20, border: `1px solid ${accent}`, boxShadow: `inset 0 0 0 5px ${background}, inset 0 0 0 6px ${accent}` }} />
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 46px', gap: 14, color: ink, fontFamily: look.body }}>
      <div style={{ ...rise(4), ...caps(kicker), fontSize: 12, fontWeight: 600, color: accent }}>{kicker}</div>
      <div style={{ ...rise(10), fontFamily: look.names, color: namesColor, fontSize: nameSize, lineHeight: 1.2 }}>{names}</div>
      <div style={{ ...rise(16), display: 'flex', alignItems: 'center', gap: 8, color: accent }}>
        <span style={{ width: 36, height: 1, background: accent }} />
        <span style={{ width: 7, height: 7, background: accent, transform: 'rotate(45deg)' }} />
        <span style={{ width: 36, height: 1, background: accent }} />
      </div>
      <div style={{ ...rise(20), fontSize: 18, lineHeight: 1.3 }}>{date}</div>
      {place && <div style={{ ...rise(25), fontSize: 15, fontStyle: 'italic', opacity: 0.85 }}>{place}</div>}
      {kind === 'invite' && snapshot.shareUrl ? <>
        <div style={{ ...rise(32), marginTop: 6 }}><QrCode value={snapshot.shareUrl} size={104} color="#1d1d1b" /></div>
        <div style={{ ...rise(36), fontSize: 13, lineHeight: 1.4 }}>{text.openInvite}</div>
        <div style={{ ...rise(40), fontSize: 11, letterSpacing: '.02em', color: accent, wordBreak: 'break-all' }}>{snapshot.shareUrl.replace(/^https?:\/\//, '')}</div>
      </> : kind === 'invite' ? <>
        <div style={{ ...rise(34), fontSize: 15, lineHeight: 1.45, marginTop: 10 }}>{text.replyNote}</div>
        {rsvpBy && <div style={{ ...rise(40), ...caps(text.replyBy), fontSize: 11, fontWeight: 600, color: accent }}>{`${text.replyBy} ${rsvpBy}`}</div>}
      </> : <div style={{ ...rise(34), ...caps(text.toFollow), fontSize: 12, fontWeight: 600, color: accent, marginTop: 10 }}>{text.toFollow}</div>}
    </AbsoluteFill>
  </AbsoluteFill>
}

// ---------------------------------------------------------------------------

export function TemplateVideo({ snapshot, kind }: { snapshot: PlannerSnapshot; kind: VideoKind }) {
  const [loaded, setLoaded] = useState<Loaded>()
  const [handle] = useState(() => delayRender('Loading the invitation design', { timeoutInMilliseconds: 60000 }))
  useEffect(() => {
    const text = JSON.stringify(snapshot) + JSON.stringify(labels[snapshot.language] ?? '')
    Promise.all([loadTemplate(snapshot.templateId), photoBase64(snapshot.photo), loadIndicFonts(text)])
      // Local renders have no request time; the app always sends one.
      .then(([Template, photo, indicStack]) => {
        setLoaded({ Template, indicStack, startedAt: snapshot.renderedAt ?? Date.now(), ...templateProps(snapshot, photo) })
      })
      .catch(error => cancelRender(error))
  }, [snapshot])
  useEffect(() => { if (loaded) continueRender(handle) }, [loaded, handle])
  if (!loaded) return null

  const timing = timings[kind]
  const pageFrom = timing.opening - timing.fade
  return <AbsoluteFill style={{ background: '#000' }}>
    <style>{`.video-scroller::-webkit-scrollbar { display: none }
      .video-template *, .video-template *::before, .video-template *::after {
        transition-duration: 0s !important; transition-delay: 0s !important; }`}</style>
    <Sequence durationInFrames={timing.opening} name="Opening"><OpeningScreen loaded={loaded} kind={kind} /></Sequence>
    <Sequence from={pageFrom} name="Invitation"><OpenedInvitation loaded={loaded} kind={kind} snapshot={snapshot} from={pageFrom} /></Sequence>
    {snapshot.watermark && <PreviewMark />}
  </AbsoluteFill>
}

// Shown over every frame of an unpaid preview: large enough that the video
// can't be sent as the finished invitation, light enough to judge the design.
function PreviewMark() {
  return <AbsoluteFill style={{ zIndex: 10, pointerEvents: 'none', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ transform: 'rotate(-28deg)', fontFamily: 'system-ui, sans-serif', fontWeight: 800, fontSize: 64, letterSpacing: '.12em',
      color: 'rgba(255,255,255,.22)', textShadow: '0 0 2px rgba(0,0,0,.35)' }}>PREVIEW</div>
    <div style={{ position: 'absolute', bottom: 46, padding: '6px 12px', borderRadius: 999, background: 'rgba(0,0,0,.6)', color: '#fff',
      fontFamily: 'system-ui, sans-serif', fontSize: 11, fontWeight: 600, letterSpacing: '.03em' }}>Preview · Made with Shaadi Planner Pro</div>
  </AbsoluteFill>
}
