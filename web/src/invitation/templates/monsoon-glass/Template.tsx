import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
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
import { Drop, Feather, Garden, PaperBoat, Umbrella } from './art'
import { useFog } from './fog'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Hanken+Grotesk:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Nanum+Pen+Script&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-monsoon-glass-locked'

type Stage = 'closed' | 'wiping' | 'clear' | 'leaving' | 'done'
type Point = [number, number]
type Boat = { id: number; lane: number; time: number; tilt: number }

const two = (n: number) => String(n).padStart(2, '0')

// Drops that slide down the glass in stops and starts, placed once per visit.
function useDrops(count: number) {
  return useMemo(() => Array.from({ length: count }, (_, i) => ({
    x: (i / count) * 100 + Math.random() * (80 / count), size: 5 + Math.random() * 8,
    time: 5 + Math.random() * 6, delay: -Math.random() * 10,
  })), [count])
}

function RunningDrops({ count, className }: { count: number; className: string }) {
  const drops = useDrops(count)
  return <span className={className} aria-hidden="true">
    {drops.map((drop, i) => <i key={i} style={{ left: drop.x + '%', '--s': drop.size + 'px', '--t': drop.time + 's', '--dl': drop.delay + 's' } as CSSProperties} />)}
  </span>
}

// A heart traced by a fingertip, in canvas pixels around (cx, cy).
const heart = (cx: number, cy: number, size: number): Point[] => Array.from({ length: 41 }, (_, i) => {
  const t = (i / 40) * Math.PI * 2
  return [cx + size * 16 * Math.sin(t) ** 3 / 16, cy - size * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16]
})

function Opening({ names, title, date, greeting, hint, stage, palette, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; palette: string
  onOpen: (wipe: (done: () => void) => void) => void; onContinue: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const glass = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLSpanElement>(null)
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const fog = useFog(canvas, glass, { key: palette, interactive: stage === 'closed', refog: false })

  // A hand wipes back and forth across the names, then draws a small heart.
  const wipe = (done: () => void) => {
    const pane = canvas.current?.getBoundingClientRect(), box = card.current?.getBoundingClientRect()
    if (!pane || !box || !fog.current) { done(); return }
    const left = Math.max(8, box.left - pane.left - 18), right = Math.min(pane.width - 8, box.right - pane.left + 18)
    const top = box.top - pane.top - 10, bottom = box.bottom - pane.top + 10
    const radius = Math.max(34, Math.min(62, (bottom - top) / 4.2))
    const passes = Math.max(3, Math.ceil((bottom - top) / (radius * 1.25)))
    const points: Point[] = []
    for (let i = 0; i <= passes; i++) {
      const y = top + radius * 0.6 + ((bottom - top - radius * 1.2) * i) / passes
      points.push(i % 2 ? [right, y + radius * 0.2] : [left, y - radius * 0.2])
    }
    const controls = fog.current
    controls.wipe(points, radius, 1300, () => {
      const size = Math.min(20, pane.width * 0.05)
      controls.wipe(heart(Math.min(pane.width - size * 2, right - size * 0.4), Math.min(pane.height - size * 2.5, bottom + size * 2.4), size), 6, 420, done)
    })
  }

  const label = names.filter(Boolean).join(' and ')
  return <div className="mg-opening" data-stage={stage} onClick={() => stage === 'clear' && onContinue()}>
    <div className="mg-room" aria-hidden="true" />
    <div className="mg-window">
      <span className="mg-window-view" aria-hidden="true">
        <Garden className="mg-window-garden" />
        <span className="mg-rain is-near" /><span className="mg-rain is-far" />
      </span>
      <span className="mg-window-card" ref={card}>
        {greeting && <span className="mg-window-dear">Dear {greeting},</span>}
        <span className="mg-window-title">{title || 'Wedding Invitation'}</span>
        <span className="mg-window-names">
          <span className="mg-window-name" ref={first}>{names[0]}</span>
          {names[1] && <><span className="mg-window-amp">&amp;</span><span className="mg-window-name" ref={second}>{names[1]}</span></>}
        </span>
        <span className="mg-window-date">{date}</span>
      </span>
      <canvas className="mg-fog" ref={canvas} aria-hidden="true" />
      <span className="mg-beads" aria-hidden="true" />
      <RunningDrops count={12} className="mg-runs" />
      <span className="mg-frame" aria-hidden="true"><i className="mg-frame-bar" /></span>
      <button type="button" className="mg-glass" data-open ref={glass}
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(wipe); else if (stage === 'clear') onContinue() }}
        aria-label={'Wipe the misty glass to open the wedding invitation of ' + label}>
        <span className="mg-finger" aria-hidden="true"><span className="mg-finger-dot" /></span>
      </button>
      <span className="mg-sill" aria-hidden="true"><PaperBoat className="mg-sill-boat" /></span>
    </div>
    <p className="mg-hint" aria-live="polite">{stage === 'clear' || stage === 'leaving' ? 'Tap anywhere to come in from the rain'
      : stage === 'wiping' ? 'Wiping the glass…' : hint || 'Tap the glass to wipe away the mist'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="mg-head" data-reveal>
    {kicker && <p className="mg-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="mg-rule" aria-hidden="true"><i /><Drop className="mg-rule-drop" /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="mg-section mg-countdown" aria-labelledby="mg-count">
    <p className="mg-kicker" id="mg-count" data-reveal>Counting raindrops until we celebrate</p>
    <div className="mg-drops" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label], i) => <div className="mg-droplet" key={label} style={{ '--i': i } as CSSProperties}>
        <span className="mg-droplet-glass"><strong>{value}</strong></span><span className="mg-droplet-label">{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person, side }: { label: string; person: InvitationPerson; side: 'l' | 'r' }) {
  return <article className={'mg-person is-' + side} data-reveal>
    <Umbrella className="mg-person-umbrella" />
    <div className="mg-panel mg-person-card">
      <p className="mg-label">{label}</p>
      {person.honorific && <p className="mg-honorific">{person.honorific}</p>}
      <h3>{person.name}</h3>
      {person.parents && <>
        <p className="mg-label is-soft">{person.parentLabel}</p>
        <p className="mg-parents">{person.parents}</p>
      </>}
    </div>
  </article>
}

function Stream({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <div className="mg-stream">
    <span className="mg-stream-water" aria-hidden="true"><i /></span>
    <ol className="mg-days">
      {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="mg-day">
        <p className="mg-day-tag" data-reveal><Drop className="mg-day-drop" /><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
        <ol className="mg-boats">
          {dayEvents.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            number++
            return <li key={event.id} className={'mg-stop' + (number % 2 ? ' is-odd' : ' is-even')} data-reveal>
              <span className="mg-stop-boat" aria-hidden="true" style={{ '--bob': (number % 3) * -0.7 + 's' } as CSSProperties}>
                <PaperBoat className="mg-boat" /><span className="mg-boat-no">{number}</span>
                <span className="mg-ripple" />
              </span>
              <div className="mg-panel mg-stop-card">
                <span className="mg-stop-icon"><EventArt icon={iconFor(event, style)} /></span>
                <div className="mg-stop-text">
                  <p className="mg-stop-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                  <h3>{event.name}</h3>
                  {style?.subtitle && <p className="mg-stop-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                  {!sharedPlace && event.place && <p className="mg-stop-place">
                    {Icon.pin}<span>{event.place}</span>
                    {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                  </p>}
                </div>
              </div>
            </li>
          })}
        </ol>
      </li>)}
    </ol>
  </div>
}

export default function MonsoonGlass({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'monsoon')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [boats, setBoats] = useState<Boat[]>([])
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const heroCanvas = useRef<HTMLCanvasElement>(null)
  const heroPane = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  useFitText(firstName, names[0])
  useFitText(secondName, names[1])
  useFog(heroCanvas, heroPane, { key: palette + (open ? ':open' : ''), interactive: open, refog: open, drips: false })

  const coupleTitle = names.filter(Boolean).join(' & ')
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
    later(still ? 50 : 950, music.start)
  }
  const wipeGlass = (wipe: (done: () => void) => void) => {
    if (still) { finish(); return }
    go('wiping')
    const cleared = () => { if (stageRef.current === 'wiping') go('clear') }
    wipe(cleared)
    later(2300, cleared)
    later(7200, () => { if (stageRef.current === 'clear') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const photo = coverPhotoSrc(page.design)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || photo || greeting)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const floatBoat = () => setBoats(current => [...current.slice(-4), {
    id: Date.now(), lane: Math.random() * 40, time: 9 + Math.random() * 4, tilt: Math.random() * 6 - 3,
  }])

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="mg-section mg-blessing" aria-label="Blessings">
      <div className="mg-panel mg-blessing-pane" data-reveal>
        {content.symbols.length > 0 && <div className="mg-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="mg-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="mg-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="mg-grace">
          {content.blessingIntro && <p className="mg-soft">{content.blessingIntro}</p>}
          <p className="mg-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="mg-grace">
          {content.eldersIntro && <p className="mg-soft">{content.eldersIntro}</p>}
          <p className="mg-elders">{content.elders}</p>
          {content.eldersNote && <p className="mg-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="mg-rule is-plain" aria-hidden="true"><i /><Drop className="mg-rule-drop" /><i /></span>}
        {greeting && <p className="mg-dear">Dear {greeting},</p>}
        {content.intro && <p className="mg-intro">{content.intro}</p>}
      </div>
      {photo && <figure className="mg-photo" data-reveal>
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        <span className="mg-photo-rain" aria-hidden="true" />
      </figure>}
    </section>,
    hero: () => <section className="mg-hero" aria-label={coupleTitle}>
      <div className="mg-pane" ref={heroPane}>
        <span className="mg-pane-view" aria-hidden="true">
          <Garden className="mg-pane-garden" />
          <span className="mg-rain is-near" /><span className="mg-rain is-far" />
        </span>
        <canvas className="mg-fog" ref={heroCanvas} aria-hidden="true" />
        <span className="mg-beads" aria-hidden="true" />
        <RunningDrops count={7} className="mg-runs is-hero" />
        <div className="mg-pane-text">
          {content.title && <p className="mg-pane-title" data-reveal>{content.title}</p>}
          <h1 className="mg-names" data-reveal>
            <span className="mg-name" ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="mg-amp" aria-hidden="true">&amp;</span><span className="mg-sr"> and </span>
              <span className="mg-name" ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="mg-date" data-reveal>{longDate(page.date)}</p>
          <div className="mg-actions" data-reveal>
            {events.length > 0 && <button type="button" className="mg-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
            {rsvp && <a className="mg-button is-line" href="#rsvp" onClick={toRsvp}>Reply to us</a>}
          </div>
          <p className="mg-draw" aria-hidden="true">{still ? 'Rain or shine, see you there' : 'Draw on the misty glass'}</p>
        </div>
        <span className="mg-frame is-pane" aria-hidden="true" />
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="mg-section" aria-labelledby="mg-couple">
      <Head kicker="Two hearts, one umbrella" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="mg-couple" />
      <div className={'mg-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="mg-pair-and" aria-hidden="true" data-reveal>&amp;</p>}
          <Person label={label} person={person} side={i ? 'r' : 'l'} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="mg-section mg-events" aria-labelledby="mg-events">
      <Head kicker="Float along with us" title="The Celebrations" id="mg-events" />
      {sharedPlace && <p className="mg-where" data-reveal>
        {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Stream events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="mg-section mg-rsvp" id="rsvp" aria-labelledby="mg-rsvp">
      <Head kicker="Before the next cloudburst" title="Will You Come, Rain or Shine?" id="mg-rsvp" />
      {content.rsvpBy && <p className="mg-lede" data-reveal>Kindly let us know by {longDate(content.rsvpBy)}</p>}
      <div className="mg-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="mg-section" key={i} aria-labelledby={'mg-family-' + i}>
      <Head kicker="With warm wishes from" title={family.heading || 'Our Family'} id={'mg-family-' + i} />
      <div className="mg-family">
        {family.cards.map((card, j) => <article className="mg-panel mg-family-card" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="mg-family-line" key={k}>
            {line.relation && <p className="mg-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="mg-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="mg-section" aria-labelledby="mg-venue">
      <Head kicker="Find your way through the rain" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'Where We Gather' : 'What to Wear')} id="mg-venue" />
      <div className="mg-panel mg-venue" data-reveal>
        <Feather className="mg-venue-feather" />
        <div className="mg-venue-list">
          {places.map(place => <div className="mg-venue-item" key={place.place}>
            {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!sharedPlace && places.length > 1 && mapLink(place) && <a className="mg-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="mg-venue-item is-dress">
            <p className="mg-label">What to wear</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="mg-actions">
          {events.length > 0 && <button type="button" className="mg-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="mg-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="mg-section" aria-labelledby="mg-contacts">
      <Head kicker="Need a hand, or an umbrella?" title="Call Us Anytime" id="mg-contacts" />
      <div className="mg-contacts">
        {content.contacts.map(contact => <article className="mg-panel mg-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="mg-label">{contact.role}</p>}
          <div className="mg-contact-actions">
            <a className="mg-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="mg-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="mg-section mg-closing" aria-label="Closing">
      <div className="mg-panel mg-closing-pane" data-reveal>
        <Umbrella className="mg-closing-umbrella" />
        {content.closing && <p className="mg-closing-line">{content.closing}</p>}
        <p className="mg-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
        <p className="mg-soft">Rain or shine, it won’t be the same without you.</p>
        {content.hosts && <div className="mg-hosts">
          {content.regardsIntro && <p className="mg-soft">{content.regardsIntro}</p>}
          <p className="mg-elders">{content.hosts}</p>
        </div>}
      </div>
      {options.paperBoats !== false && !still && <button type="button" className="mg-button is-boat" data-reveal onClick={floatBoat}>
        <PaperBoat className="mg-button-boat" />Float a Paper Boat
      </button>}
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-monsoon-glass" data-palette={palette} data-stage={stage} data-rain={options.rainfall === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} palette={palette} onOpen={wipeGlass} onContinue={finish} />}
    <div className="mg-backdrop" aria-hidden="true">
      <Garden className="mg-backdrop-garden" />
      <span className="mg-veil" />
      <span className="mg-rain is-near" /><span className="mg-rain is-far" />
    </div>
    {preview && <p className="mg-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="mg-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {boats.map(boat => <div className="mg-float" key={boat.id} aria-hidden="true"
      style={{ bottom: boat.lane + 'px', '--t': boat.time + 's', '--tilt': boat.tilt + 'deg' } as CSSProperties}
      onAnimationEnd={event => { if (event.target === event.currentTarget) setBoats(current => current.filter(item => item.id !== boat.id)) }}>
      <span className="mg-float-bob"><PaperBoat className="mg-float-boat" /></span>
    </div>)}

    {music.available && open && <button type="button" className={'mg-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
