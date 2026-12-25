import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, HTMLAttributes, MouseEvent, ReactNode, RefObject } from 'react'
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
import { Bearer, Chhatri, DanceIcon, Dancer, DrumFace, Drummer, Horse, Lightman, Lights, Street, Trumpeter, Wheel } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Lilita+One&family=Bungee&family=Baloo+2:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-baraat-procession-locked'

type Stage = 'closed' | 'marching' | 'arrived' | 'leaving' | 'done'

const two = (n: number) => String(n).padStart(2, '0')
// Bulbs along the welcome gate's arch: an upper half-ellipse 6rem tall.
const arch = Array.from({ length: 13 }, (_, i) => {
  const a = Math.PI - (i / 12) * Math.PI
  return [+(50 + Math.cos(a) * 50).toFixed(2), +(6 - Math.sin(a) * 6).toFixed(2)]
})
const vars = (values: Record<string, string | number>) => values as CSSProperties

// Fireworks: each burst is a ring of sparks that flies out and fades.
const bursts = [
  { x: 15, y: 40, s: 1, d: 0, c: 'a' }, { x: 84, y: 34, s: 1.15, d: .5, c: 'b' }, { x: 52, y: 52, s: .75, d: 1.1, c: 'c' },
  { x: 30, y: 62, s: .7, d: 1.6, c: 'b' }, { x: 72, y: 60, s: .85, d: .9, c: 'a' },
]
function Fireworks({ className }: { className?: string }) {
  return <div className={'bp-fireworks ' + (className ?? '')} aria-hidden="true">
    {bursts.map((burst, b) => <span key={b} className={'bp-burst is-' + burst.c}
      style={vars({ left: burst.x + '%', top: burst.y + '%', '--s': burst.s, '--d': burst.d + 's' })}>
      {Array.from({ length: 14 }, (_, i) => <i key={i} style={vars({ '--a': (i * 360 / 14) + 'deg' })} />)}
    </span>)}
  </div>
}

// Paper confetti that rains down while everyone dances.
function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 34 }, (_, i) => ({
    x: Math.round(Math.random() * 100), d: +(Math.random() * 2.4).toFixed(2), t: +(3.2 + Math.random() * 2.6).toFixed(2),
    r: Math.round(Math.random() * 360), c: i % 4,
  })), [])
  return <div className="bp-rain" aria-hidden="true">
    {pieces.map((p, i) => <i key={i} className={'is-' + p.c} style={vars({ left: p.x + '%', '--d': p.d + 's', '--t': p.t + 's', '--r': p.r + 'deg' })} />)}
  </div>
}

function Fig({ kind, children }: { kind: 'man' | 'tall' | 'horse'; children: ReactNode }) {
  return <span className={'bp-fig is-' + kind}>{children}</span>
}

// The procession, from the tail (left) to the band leading at the front.
// The groom rides at the back, as in a real baraat; the band leads.
function Tail() {
  return <>
    <Fig kind="tall"><Lightman /></Fig>
    <Fig kind="horse"><Horse /></Fig>
    <Fig kind="tall"><Lightman /></Fig>
  </>
}
function Front() {
  return <>
    <Fig kind="tall"><Lightman /></Fig>
    <Fig kind="man"><Dancer variant={1} /></Fig>
    <Fig kind="man"><Dancer /></Fig>
    <Fig kind="man"><Trumpeter alt /></Fig>
    <Fig kind="man"><Trumpeter /></Fig>
    <Fig kind="man"><Drummer /></Fig>
  </>
}

// A marching strip of the whole baraat that loops across the page.
function Frieze({ className }: { className?: string }) {
  const copy = (k: number) => <span className="bp-frieze-copy" key={k}><Tail /><Front /></span>
  return <div className={'bp-frieze ' + (className ?? '')} aria-hidden="true">
    <div className="bp-frieze-track">{[0, 1, 2].map(copy)}</div>
    <span className="bp-road" />
  </div>
}

function Cloth({ kicker, title, names, date, refs }: {
  kicker?: string; title?: string; names: [string, string]; date: string; refs: [RefObject<HTMLSpanElement | null>, RefObject<HTMLSpanElement | null>]
}) {
  return <span className="bp-cloth">
    <span className="bp-cloth-face">
      {kicker && <span className="bp-cloth-kicker">{kicker}</span>}
      {title && <span className="bp-cloth-title">{title}</span>}
      <span className="bp-cloth-names">
        <span className="bp-cloth-line"><span className="bp-cloth-name" ref={refs[0]}>{names[0]}</span></span>
        {names[1] && <><span className="bp-cloth-amp" aria-hidden="true">&amp;</span><span className="bp-sr"> and </span>
          <span className="bp-cloth-line"><span className="bp-cloth-name" ref={refs[1]}>{names[1]}</span></span></>}
      </span>
      <span className="bp-cloth-date">{date}</span>
    </span>
    <span className="bp-cloth-fringe" aria-hidden="true" />
  </span>
}

function Opening({ names, title, date, greeting, hint, stage, fireworks, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; fireworks: boolean
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  return <div className="bp-opening" data-stage={stage} onClick={() => stage === 'arrived' && onContinue()}>
    <div className="bp-sky" aria-hidden="true" />
    {fireworks && <Fireworks className="is-opening" />}
    <Street className="bp-street" />
    <Lights className="bp-opening-lights" />
    <span className="bp-ground" aria-hidden="true"><span className="bp-ground-line" /></span>

    <div className="bp-opening-top">
      {greeting && <p className="bp-opening-dear">Dear {greeting},</p>}
      <p className="bp-opening-kicker">Make way, make way!</p>
    </div>

    <div className="bp-march" aria-hidden={stage === 'closed'}><div className="bp-parade">
      <span className="bp-parade-tail"><Tail /></span>
      <span className="bp-standard">
        <span className="bp-pole is-l" /><span className="bp-pole is-r" />
        <Cloth kicker="Here comes the wedding of" title={title} names={names} date={date} refs={[first, second]} />
        <span className="bp-bearers"><Fig kind="man"><Bearer /></Fig><Fig kind="man"><Bearer /></Fig></span>
      </span>
      <span className="bp-parade-front"><Front /></span>
    </div></div>

    <div className="bp-drum-wrap">
      <button type="button" className="bp-drum-button" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'arrived') onContinue() }}
        aria-label={'Strike the drum to open the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
        <span className="bp-drum-body">
          <span className="bp-sticks" aria-hidden="true"><i /><i /></span>
          <DrumFace className="bp-drum-face" />
          <span className="bp-drum-text"><b>Strike up</b><span>the band</span></span>
        </span>
      </button>
    </div>
    <p className="bp-hint" aria-live="polite">{stage === 'arrived' || stage === 'leaving' ? 'Tap anywhere to join the parade'
      : stage === 'marching' ? 'Here they come…' : hint || 'Tap the drum to bring in the baraat'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="bp-head" data-reveal>
    <p className="bp-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
  </header>
}

function Strip({ tone, children, className, after, ...rest }: { tone: number; children: ReactNode; after?: ReactNode } & HTMLAttributes<HTMLElement>) {
  return <section className={'bp-section ' + (tone % 2 ? 'is-b ' : 'is-a ') + (className ?? '')} {...rest}>
    {tone > 0 && <div className="bp-strip-top" aria-hidden="true">
      <Lights />
      <span className="bp-bits">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>
    </div>}
    <div className="bp-inner">{children}</div>
    {after}
  </section>
}

function Drums({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <div className="bp-drums" role="timer" aria-live="off" data-reveal>
    {cells.map(([value, label]) => <div className="bp-drumcell" key={label}>
      <span className="bp-drumcell-face"><DrumFace className="bp-drumcell-art" /><strong>{two(value)}</strong></span>
      <span className="bp-drumcell-label">{label}</span>
    </div>)}
  </div>
}

function Floats({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="bp-route">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="bp-leg-day">
      <p className="bp-roadsign" data-reveal><span className="bp-roadsign-no">Day {d + 1}</span><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className="bp-floats">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          number++
          return <li key={event.id} className={'bp-float is-c' + (number % 3)} data-reveal>
            <span className="bp-float-canopy" aria-hidden="true"><span className="bp-float-bulbs"><i /><i /><i /><i /><i /></span></span>
            <article className="bp-float-deck">
              <p className="bp-float-no">Float {two(number)}</p>
              <span className="bp-float-icon"><EventArt icon={iconFor(event, style)} /></span>
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="bp-float-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="bp-float-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="bp-float-place">
                {Icon.pin}<span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
              </p>}
            </article>
            <span className="bp-float-chassis" aria-hidden="true"><Wheel className="bp-wheel" /><Wheel className="bp-wheel" /></span>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function BaraatProcession({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'night')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [dancing, setDancing] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const danceTimer = useRef(0)
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const fireworks = options.fireworks !== false && !still
  useReveal(root, open)
  useFitText(firstName, names[0])
  useFitText(secondName, names[1])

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
  useEffect(() => () => { timers.current.forEach(clearTimeout); clearTimeout(danceTimer.current) }, [])

  const stageRef = useRef<Stage>('closed')
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 800, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 850, music.start)
  }
  const strike = () => {
    if (still) { finish(); return }
    go('marching')
    later(2400, () => { if (stageRef.current === 'marching') go('arrived') })
    later(7800, () => { if (stageRef.current === 'arrived') finish() })
  }
  const toggleDance = () => {
    clearTimeout(danceTimer.current)
    setDancing(on => {
      if (!on) danceTimer.current = window.setTimeout(() => setDancing(false), 9000)
      return !on
    })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const singlePlace = sharedPlace || (places.length === 1 ? places[0].place : '')
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const photo = coverPhotoSrc(page.design)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || photo || greeting)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const join = options.joinButton !== false && !still
  const danceButton = () => join && <button type="button" className="bp-button is-dance" aria-pressed={dancing} onClick={toggleDance}>
    {DanceIcon}{dancing ? 'Take a Breather' : 'Join the Baraat'}
  </button>

  // Strips alternate in tone in the order they appear on the page.
  let tone = 0
  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <Strip tone={tone++} className="bp-blessing" aria-label="Blessings">
      <div className="bp-board" data-reveal>
        {content.symbols.length > 0 && <div className="bp-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="bp-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="bp-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="bp-grace">
          {content.blessingIntro && <p className="bp-soft">{content.blessingIntro}</p>}
          <p className="bp-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="bp-grace">
          {content.eldersIntro && <p className="bp-soft">{content.eldersIntro}</p>}
          <p className="bp-elders">{content.elders}</p>
          {content.eldersNote && <p className="bp-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="bp-board-rule" aria-hidden="true"><i /><i /><i /></span>}
        {greeting && <p className="bp-dear">Dear {greeting},</p>}
        {content.intro && <p className="bp-intro">{content.intro}</p>}
      </div>
      {photo && <figure className="bp-photo" data-reveal>
        <span className="bp-photo-frame"><img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
      </figure>}
    </Strip>,
    hero: () => <Strip tone={tone++} className="bp-hero" aria-label={coupleTitle} after={<Frieze className="is-hero" />}>
      <div className="bp-hero-banner" data-reveal>
        <span className="bp-pole is-l" /><span className="bp-pole is-r" />
        <Cloth title={content.title} names={names} date={longDate(page.date)} refs={[firstName, secondName]} />
      </div>
      <div className="bp-actions" data-reveal>
        {events.length > 0 && <button type="button" className="bp-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
        {rsvp && <a className="bp-button is-line" href="#rsvp" onClick={toRsvp}>{Icon.sparkle}Count Me In</a>}
      </div>
      {join && <div className="bp-join" data-reveal>{danceButton()}<p className="bp-soft">Tap to get the whole parade dancing</p></div>}
    </Strip>,
    countdown: () => <Strip tone={tone++} className="bp-countdown" aria-labelledby="bp-count">
      <Head kicker="Drumroll, please" title="The Band Strikes Up In" id="bp-count" />
      <Drums target={target} />
    </Strip>,
    couple: () => shownPeople.length > 0 && <Strip tone={tone++} aria-labelledby="bp-couple">
      <Head kicker="Stars of the parade" title="Leading the Way" id="bp-couple" />
      <div className="bp-placards">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="bp-placard-and" aria-hidden="true" data-reveal>&amp;</p>}
          <article className={'bp-placard' + (i ? ' is-b' : ' is-a')} data-reveal>
            <div className="bp-placard-board">
              <p className="bp-placard-role">{label}</p>
              {person.honorific && <p className="bp-placard-hon">{person.honorific}</p>}
              <h3>{person.name}</h3>
              {person.parents && <>
                <p className="bp-label">{person.parentLabel}</p>
                <p className="bp-placard-parents">{person.parents}</p>
              </>}
            </div>
            <span className="bp-placard-stick" aria-hidden="true" />
          </article>
        </Fragment>)}
      </div>
    </Strip>,
    events: () => events.length > 0 && <Strip tone={tone++} className="bp-events" aria-labelledby="bp-events">
      <Head kicker="Floats in order of appearance" title="The Procession" id="bp-events" />
      {sharedPlace && <p className="bp-allat" data-reveal>
        <span>Every float rolls into <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
      </p>}
      <Floats events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </Strip>,
    rsvp: () => rsvp && <Strip tone={tone++} className="bp-rsvp" id="rsvp" aria-labelledby="bp-rsvp">
      <Head kicker="Fall in line" title="Marching With Us?" id="bp-rsvp" />
      {content.rsvpBy && <p className="bp-lede" data-reveal>Tell us by {longDate(content.rsvpBy)}, so we save you a spot up front.</p>}
      <div className="bp-rsvp-body" data-reveal>{rsvp}</div>
    </Strip>,
    family: () => content.families.map((family, i) => <Strip tone={tone++} key={i} aria-labelledby={'bp-family-' + i}>
      <Head kicker="Marching right behind" title={family.heading || 'The Family Brigade'} id={'bp-family-' + i} />
      <div className="bp-umbrellas">
        {family.cards.map((card, j) => <article className="bp-family" key={j} data-reveal>
          <Chhatri className="bp-family-umb" />
          <div className="bp-family-card">
            {card.title && <h3>{card.title}</h3>}
            {card.lines.map((line, k) => <div className="bp-family-line" key={k}>
              {line.relation && <p className="bp-label">{line.relation}</p>}
              {lines(line.names).map(name => <p className="bp-family-name" key={name}>{name}</p>)}
            </div>)}
          </div>
        </article>)}
      </div>
    </Strip>),
    venue: () => (places.length > 0 || content.dressCode) && <Strip tone={tone++} className="bp-venue" aria-labelledby="bp-venue">
      <Head kicker="Where the baraat halts" title={singlePlace || 'The Stops'} id="bp-venue" />
      <div className="bp-gate" data-reveal>
        <span className="bp-gate-arch" aria-hidden="true">{arch.map(([x, y], i) => <i key={i} style={vars({ left: x + '%', top: y + 'rem' })} />)}</span>
        <div className="bp-gate-body">
          <p className="bp-gate-welcome">Welcome, baraatis</p>
          {places.map(place => <div className="bp-gate-stop" key={place.place}>
            {!singlePlace && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!singlePlace && mapLink(place) && <a className="bp-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          <div className="bp-actions">
            {events.length > 0 && <button type="button" className="bp-button" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {singlePlace && mapLink(places[0]) && <a className="bp-button is-line" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
      {content.dressCode && <div className="bp-dress" data-reveal>
        <p className="bp-dress-head">What to wear</p>
        <p>{content.dressCode}</p>
      </div>}
    </Strip>,
    contacts: () => content.contacts.length > 0 && <Strip tone={tone++} aria-labelledby="bp-contacts">
      <Head kicker="Lost the parade?" title="Call the Crew" id="bp-contacts" />
      <div className="bp-crew">
        {content.contacts.map(contact => <article className="bp-contact" key={contact.name + contact.phone} data-reveal>
          <span className="bp-badge" aria-hidden="true">{contact.name.trim().charAt(0).toUpperCase()}</span>
          <div className="bp-contact-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="bp-label">{contact.role}</p>}
          </div>
          <div className="bp-contact-actions">
            <a className="bp-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="bp-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </Strip>,
    closing: () => <Strip tone={tone++} className="bp-closing" aria-label="Closing" after={<Frieze className="is-closing" />}>
      {content.closing && <p className="bp-closing-line" data-reveal>{content.closing}</p>}
      <p className="bp-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
      <p className="bp-soft" data-reveal>Bring your loudest cheer and your best dance moves.</p>
      {content.hosts && <div className="bp-hosts" data-reveal>
        {content.regardsIntro && <p className="bp-soft">{content.regardsIntro}</p>}
        <p className="bp-elders">{content.hosts}</p>
      </div>}
      {join && <div className="bp-join" data-reveal>{danceButton()}</div>}
    </Strip>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-baraat-procession" data-palette={palette} data-stage={stage} data-dance={dancing ? 'on' : 'off'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.drumLine ?? '')} stage={stage} fireworks={fireworks} onOpen={strike} onContinue={finish} />}
    {preview && <p className="bp-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="bp-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {dancing && <>{fireworks && <Fireworks className="is-dance" />}<Confetti /></>}

    {music.available && open && <button type="button" className={'bp-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
