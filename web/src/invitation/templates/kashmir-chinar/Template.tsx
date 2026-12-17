import { Fragment, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'
import { EventArt, Icon, Medallion } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { Carving, ChinarBranch, ChinarLeaf, Houseboat, Hull, Lacquer, Lattice, Paisley, Peaks, Rule, Shikara, leafPath } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Cormorant+Upright:wght@400;500;600;700&family=Figtree:wght@400;500;600;700&family=Parisienne&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-kashmir-chinar-locked'

type Stage = 'closed' | 'gliding' | 'arrived' | 'leaving' | 'done'
type Fall = 'leaves' | 'snow' | 'both'

// Leaves drifting down the opening sky: left %, delay s, duration s, size px, tone.
const drifting: [number, number, number, number, number][] = [
  [12, 0, 9, 30, 1], [30, -4, 11, 22, 2], [52, -2, 10, 26, 3], [70, -6, 12, 20, 4], [86, -1, 9.5, 28, 2], [42, -7.5, 13, 18, 1], [62, -9, 11, 24, 4],
]

// Falling chinar leaves or snow on one fixed canvas. Scrolling quickens the
// fall and pushes it sideways in the direction of travel; it settles again
// when the guest stops. Fewer flakes on phones, paused when the tab is hidden.
function useValleyFall(canvas: RefObject<HTMLCanvasElement | null>, active: boolean, kind: Fall, palette: string) {
  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context || !active || reducedMotion()) return
    const style = getComputedStyle(element)
    const colors = ['--kc-leaf-1', '--kc-leaf-2', '--kc-leaf-3', '--kc-leaf-4'].map(name => style.getPropertyValue(name).trim()).filter(Boolean)
    const snowColor = style.getPropertyValue('--kc-flake').trim() || '#ffffff'
    const snowEdge = style.getPropertyValue('--kc-flake-edge').trim() || 'rgba(40,50,70,.35)'
    const phone = matchMedia('(max-width: 700px), (pointer: coarse)').matches
    const leaf = new Path2D(leafPath)
    const rand = (min: number, max: number) => min + Math.random() * (max - min)
    let width = 0, height = 0, frame = 0, last = 0, gust = 0, lastY = window.scrollY, lastT = performance.now()
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      element.width = Math.round(width * ratio)
      element.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    const leaves = kind === 'snow' ? 0 : kind === 'both' ? (phone ? 4 : 7) : (phone ? 11 : 20)
    const flakes = kind === 'leaves' ? 0 : phone ? 26 : 56
    const bits = [
      ...Array.from({ length: leaves }, () => ({ leaf: true, size: rand(14, 26), speed: rand(26, 46), sway: rand(20, 48), color: colors[Math.floor(rand(0, colors.length))] || '#c2451e' })),
      ...Array.from({ length: flakes }, () => ({ leaf: false, size: rand(1.4, 3.6), speed: rand(18, 42), sway: rand(6, 20), color: snowColor })),
    ].map(bit => ({ ...bit, x: rand(0, width), y: rand(-height, height), phase: rand(0, Math.PI * 2), spin: rand(-1.4, 1.4), angle: rand(0, Math.PI * 2), drift: 0 }))
    const onScroll = () => {
      const now = performance.now(), dt = Math.max(16, now - lastT), dy = window.scrollY - lastY
      lastY = window.scrollY
      lastT = now
      gust = Math.max(-3, Math.min(3, gust * .6 + (dy / dt) * 1.4))
    }
    const draw = (time: number) => {
      const step = Math.min(0.05, (time - (last || time)) / 1000)
      last = time
      gust *= Math.pow(0.25, step)
      const lift = 1 + Math.abs(gust) * 1.3
      context.clearRect(0, 0, width, height)
      for (const bit of bits) {
        bit.y += bit.speed * step * lift * (gust < -0.4 ? 0.5 : 1)
        bit.drift += gust * 40 * step
        bit.angle += bit.spin * step * lift
        if (bit.y > height + 30) { bit.y = -30; bit.x = rand(0, width); bit.drift = 0 }
        let x = bit.x + bit.drift + Math.sin(time / (bit.leaf ? 1500 : 2200) + bit.phase) * bit.sway
        x = ((x % (width + 60)) + width + 60) % (width + 60) - 30
        context.save()
        context.translate(x, bit.y)
        if (bit.leaf) {
          context.rotate(bit.angle)
          context.scale(bit.size / 100, (bit.size / 100) * (0.45 + 0.55 * Math.abs(Math.sin(time / 1100 + bit.phase))))
          context.translate(-50, -50)
          context.globalAlpha = 0.72
          context.fillStyle = bit.color
          context.fill(leaf)
        } else {
          context.globalAlpha = 0.9
          context.fillStyle = bit.color
          context.shadowColor = snowEdge
          context.shadowBlur = 3
          context.beginPath()
          context.arc(0, 0, bit.size, 0, Math.PI * 2)
          context.fill()
        }
        context.restore()
      }
      frame = requestAnimationFrame(draw)
    }
    const visibility = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!document.hidden) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', visibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [canvas, active, kind, palette])
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  return <div className="kc-opening" data-stage={stage} onClick={() => stage === 'arrived' && onContinue()}>
    <div className="kc-op-sky" aria-hidden="true"><span className="kc-op-sun" /></div>
    <Peaks className="kc-op-peaks" />
    <div className="kc-op-lake" aria-hidden="true">
      <Peaks className="kc-op-reflection" reflect />
    </div>
    <div className="kc-op-mist is-a" aria-hidden="true" /><div className="kc-op-mist is-b" aria-hidden="true" />
    <ChinarBranch className="kc-op-branch" />
    <div className="kc-op-snow" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => <i key={i} style={{ left: ((i * 37) % 100) + '%', '--dl': -((i * 1.7) % 9) + 's', '--t': 7 + (i % 5) * 1.3 + 's',
        '--s': 3 + (i % 3) * 1.5 + 'px' } as CSSProperties} />)}
    </div>
    <div className="kc-op-drift" aria-hidden="true">
      {drifting.map(([left, delay, time, size, tone], i) => <ChinarLeaf key={i} className={'is-' + tone}
        style={{ left: left + '%', width: size + 'px', '--dl': delay + 's', '--t': time + 's' } as CSSProperties} />)}
    </div>

    <div className="kc-op-words">
      {greeting && <p className="kc-op-dear">Dear {greeting},</p>}
      <p className="kc-op-wait">A boat is crossing the lake<br />with news for you</p>
      <div className="kc-op-names" aria-label={couple}>
        {title && <p className="kc-op-title">{title}</p>}
        <p className="kc-op-pair">
          <span ref={first}>{names[0]}</span>
          {names[1] && <><em aria-hidden="true">&amp;</em><span ref={second}>{names[1]}</span></>}
        </p>
        <p className="kc-op-date">{date}</p>
      </div>
    </div>

    <div className="kc-op-boat" aria-hidden="true">
      <Shikara />
      <Shikara className="kc-op-boat-reflection" />
    </div>
    <div className="kc-op-ripples" aria-hidden="true"><i /><i /><i /></div>

    <button type="button" className="kc-op-leaf" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
      aria-label={'Call the shikara and open the wedding invitation of ' + couple}>
      <span className="kc-op-leaf-glow" aria-hidden="true" />
      <ChinarLeaf className="is-1" />
    </button>

    <p className="kc-op-hint" aria-live="polite">
      {stage === 'arrived' ? 'Tap anywhere to step ashore'
        : stage === 'closed' ? (hint || 'Tap the chinar leaf to call the shikara') : ' '}
    </p>
  </div>
}

// A papier-mâché panel: painted lacquer frame around a paper centre.
function Panel({ className, children, reveal = true }: { className?: string; children: ReactNode; reveal?: boolean }) {
  return <div className={'kc-panel ' + (className ?? '')} data-reveal={reveal ? '' : undefined}>
    <Lacquer />
    <div className="kc-panel-in">{children}</div>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="kc-head" data-reveal>
    {kicker && <p className="kc-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Rule />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="kc-section kc-countdown" aria-labelledby="kc-count">
    <div className="kc-wrap">
      <p className="kc-kicker" id="kc-count" data-reveal>Until we gather by the lake</p>
      <div className="kc-lids" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label]) => <div className="kc-lid" key={label}>
          <span className="kc-lid-disc"><Lacquer /><strong>{String(value).padStart(2, '0')}</strong></span>
          <span className="kc-lid-label">{label}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Person({ label, person, side }: { label: string; person: InvitationPerson; side: 'l' | 'r' }) {
  return <article className={'kc-person is-' + side} data-reveal>
    <Paisley className="kc-person-paisley" />
    <Panel className="kc-person-panel" reveal={false}>
      <p className="kc-label">{label}</p>
      {person.honorific && <p className="kc-honorific">{person.honorific}</p>}
      <h3>{person.name}</h3>
      {person.parents && <div className="kc-person-parents">
        <p className="kc-label">{person.parentLabel}</p>
        <p className="kc-parents">{person.parents}</p>
      </div>}
    </Panel>
  </article>
}

function Lake({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <ol className="kc-lake">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="kc-day">
      <div className="kc-ghat" data-reveal>
        <span className="kc-ghat-board">
          {days.size > 1 && <span className="kc-ghat-n">Day {d + 1}</span>}
          <span className="kc-ghat-date">{dayLabel(dayEvents[0].startsAt, zone)}</span>
        </span>
      </div>
      <ol className="kc-boats">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const k = n++
          return <li key={event.id} className={'kc-boat' + (k % 2 ? ' is-r' : ' is-l')} data-reveal>
            <div className="kc-boat-float" style={{ '--dl': (k % 3) * -1.3 + 's' } as CSSProperties}>
              <article className="kc-canopy-card">
                <span className="kc-boat-icon"><EventArt icon={iconFor(event, style)} /></span>
                <div className="kc-boat-text">
                  <h3>{event.name}</h3>
                  {style?.subtitle && <p className="kc-boat-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                  <p className="kc-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                  {!sharedPlace && event.place && <p className="kc-boat-place">
                    {Icon.pin}<span>{event.place}</span>
                    {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                  </p>}
                </div>
              </article>
              <span className="kc-poles" aria-hidden="true" />
              <Hull />
              <Hull className="is-reflection" />
            </div>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="kc-section kc-families" key={i} aria-labelledby={'kc-family-' + i}>
    <Lattice />
    <div className="kc-wrap">
      <Head kicker="The roots of this chinar" title={family.heading || 'Our Families'} id={'kc-family-' + i} />
      <div className="kc-grid">
        {family.cards.map((card, j) => <article className="kc-walnut" key={j} data-reveal>
          <Carving className="is-top" /><Carving className="is-bottom" />
          <div className="kc-walnut-in">
            {card.title && <h3>{card.title}</h3>}
            {card.lines.map((line, k) => <div className="kc-family-line" key={k}>
              {line.relation && <p className="kc-label">{line.relation}</p>}
              {lines(line.names).map(name => <p className="kc-name" key={name}>{name}</p>)}
            </div>)}
          </div>
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function KashmirChinar({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'chinar-rust')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const fall = useRef<HTMLCanvasElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const kind: Fall = palette === 'snowfall' ? 'snow' : palette === 'kani-blue' ? 'both' : 'leaves'
  useReveal(root, open)
  useValleyFall(fall, open && options.fall !== false, kind, palette)
  useFitText(firstName, names[0])
  useFitText(secondName, names[1])

  const coupleTitle = names.filter(Boolean).join(' & ')
  useFitText(closingNames, coupleTitle)
  useEffect(() => {
    const title = document.title
    document.title = coupleTitle + ' | Wedding Invitation'
    return () => { document.title = title }
  }, [coupleTitle])
  useEffect(() => {
    document.documentElement.classList.toggle(lockClass, !open)
    return () => document.documentElement.classList.remove(lockClass)
  }, [open])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const stageRef = useRef<Stage>('closed')
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 900, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1000, music.start)
  }
  // The leaf lifts away, the mist parts and the shikara glides in with the
  // names. A tap while it is still moving lets it arrive first.
  const callBoat = () => {
    if (still) { finish(); return }
    go('gliding')
    later(2300, () => { if (stageRef.current === 'gliding') go('arrived') })
    later(7400, () => { if (stageRef.current === 'arrived') finish() })
  }
  const proceed = () => { if (stageRef.current === 'arrived') finish() }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || coverPhotoSrc(page.design))
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }

  const render: Record<SectionKey, () => ReactNode> = {
    hero: () => <section className="kc-section kc-hero" aria-label={coupleTitle}>
      <div className="kc-hero-scene" aria-hidden="true">
        <span className="kc-hero-sun" />
        <Peaks className="kc-hero-peaks" />
        <div className="kc-hero-lake"><Peaks className="kc-hero-reflection" reflect /></div>
        <div className="kc-hero-mist" />
        <ChinarBranch className="kc-hero-branch is-r" /><ChinarBranch className="kc-hero-branch is-l" />
      </div>
      <div className="kc-wrap kc-hero-words">
        {greeting && <p className="kc-dear" data-reveal>Dear {greeting},</p>}
        <div className="kc-plaque" data-reveal>
          <Lacquer />
          <div className="kc-plaque-in">
            {content.title && <p className="kc-hero-title">{content.title}</p>}
            <h1 className="kc-names">
              <span ref={firstName}>{names[0]}</span>
              {names[1] && <><span className="kc-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
            </h1>
            <p className="kc-date">{longDate(page.date)}</p>
          </div>
        </div>
        <div className="kc-actions" data-reveal>
          {events.length > 0 && <button type="button" className="kc-button" onClick={calendar}>{Icon.calendar}Keep the date</button>}
          {rsvp && <a className="kc-button is-quiet" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
        </div>
        <p className="kc-drift-on" aria-hidden="true"><ChinarLeaf className="is-2" /><span>Drift on down</span></p>
      </div>
    </section>,
    blessing: () => hasBlessing && <section className="kc-section kc-blessing">
      <div className="kc-wrap">
        <Panel className="kc-blessing-panel">
          <Paisley className="kc-corner is-tl" /><Paisley className="kc-corner is-tr" />
          {content.symbols.length > 0 && <div className="kc-symbols">
            {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
          </div>}
          {content.invocation && <p className="kc-invocation" lang="hi">{content.invocation}</p>}
          {content.shloka && <p className="kc-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
          {(content.invocation || content.shloka) && (content.deity || content.elders) && <Rule />}
          {content.deity && <div className="kc-blessed">
            {content.blessingIntro && <p className="kc-soft">{content.blessingIntro}</p>}
            <p className="kc-deity">{content.deity}</p>
          </div>}
          {content.elders && <div className="kc-blessed">
            {content.eldersIntro && <p className="kc-soft">{content.eldersIntro}</p>}
            <p className="kc-elders">{content.elders}</p>
            {content.eldersNote && <p className="kc-note">{content.eldersNote}</p>}
          </div>}
          {coverPhotoSrc(page.design) && <figure className="kc-photo">
            <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
          </figure>}
          {content.intro && <p className="kc-intro">{content.intro}</p>}
        </Panel>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="kc-section kc-couple" aria-labelledby="kc-couple">
      <div className="kc-wrap">
        <Head kicker="Two leaves of one chinar" title={shownPeople.map(([label]) => label).join(' & ')} id="kc-couple" />
        <div className={'kc-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person], i) => <Person key={label} label={label} person={person} side={i ? 'r' : 'l'} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="kc-section kc-functions" aria-labelledby="kc-events">
      <div className="kc-wrap">
        <Head kicker="A shikara for every celebration" title="Out on the Lake" id="kc-events" />
        {sharedPlace && <a className="kc-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every boat docks at <strong>{sharedPlace}</strong></span>
        </a>}
      </div>
      <div className="kc-water">
        <div className="kc-wrap"><Lake events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} /></div>
      </div>
    </section>,
    rsvp: () => rsvp && <section className="kc-section kc-rsvp" id="rsvp" aria-labelledby="kc-rsvp">
      <div className="kc-wrap">
        <Head kicker="Send word across the water" title="Will you come?" id="kc-rsvp" />
        {content.rsvpBy && <p className="kc-soft kc-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="kc-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="kc-section kc-venue" aria-labelledby="kc-venue">
      <div className="kc-wrap">
        <Head kicker="Where the boats come in" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="kc-venue" />
        <Panel className="kc-venue-panel">
          <Houseboat className="kc-venue-art" />
          {places.map(place => <div className="kc-place" key={place.place}>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="kc-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="kc-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="kc-place is-attire">
            <p className="kc-label">What to wear</p>
            <p className="kc-address">{content.dressCode}</p>
          </div>}
          <div className="kc-actions">
            {events.length > 0 && <button type="button" className="kc-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="kc-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </Panel>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="kc-section kc-contacts-section" aria-labelledby="kc-contacts">
      <div className="kc-wrap">
        <Head kicker="Ask us anything" title="Call the Family" id="kc-contacts" />
        <ul className="kc-contacts">
          {content.contacts.map((contact, i) => <li className="kc-contact" key={contact.name + contact.phone} data-reveal>
            <ChinarLeaf className={'kc-contact-leaf is-' + ((i % 4) + 1)} />
            <div className="kc-contact-who">
              <h3>{contact.name}</h3>
              {contact.role && <p className="kc-label">{contact.role}</p>}
            </div>
            <div className="kc-contact-actions">
              <a className="kc-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="kc-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="kc-section kc-closing" aria-label="Closing">
      <div className="kc-closing-scene" aria-hidden="true">
        <Peaks className="kc-closing-peaks" />
      </div>
      <div className="kc-wrap">
        {content.closing && <p className="kc-closing-line" data-reveal>{content.closing}</p>}
        <p className="kc-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="kc-blessed" data-reveal>
          <p className="kc-elders">{sharedPlace}</p>
          {events[0].address && <p className="kc-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="kc-blessed" data-reveal>
          {content.regardsIntro && <p className="kc-soft">{content.regardsIntro}</p>}
          <p className="kc-hosts">{content.hosts}</p>
        </div>}
        <div className="kc-closing-leaves" aria-hidden="true" data-reveal>
          <ChinarLeaf className="is-1" /><ChinarLeaf className="is-3" /><ChinarLeaf className="is-2" />
        </div>
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-kashmir-chinar" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={callBoat} onContinue={proceed} />}
    <canvas ref={fall} className="kc-fall" aria-hidden="true" />
    {preview && <p className="kc-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="kc-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'kc-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
