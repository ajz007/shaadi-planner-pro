import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { HTMLAttributes, MouseEvent, ReactNode } from 'react'
import { Icon } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { DanceRing, Defs, FriezeBand, Musician, Person, Portrait, SceneArt, SymbolMark, Village, spiral } from './art'
import type { Frieze } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Amatic+SC:wght@700&family=Hind:wght@400;500;600&family=Kalam:wght@400;700&display=swap'
const lockClass = 't-warli-circle-locked'

type Stage = 'closed' | 'dancing' | 'ready' | 'leaving' | 'done'

// The spirals are fixed drawings, so work them out once.
const openingDancers = spiral(174, 108, 1.4, .95)
const heroDancers = spiral(174, 100, 1.5, .95)
const guide = (dancers: { x: number; y: number }[]) => 'M' + dancers.map(d => d.x + ' ' + d.y).join('L')

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  return <div className="wc-opening" data-stage={stage} onClick={() => stage === 'ready' && onContinue()}>
    <div className="wc-op-top">
      {greeting && <p className="wc-op-dear">Dear {greeting},</p>}
      <p className="wc-op-title">{title || 'Shubh Vivah'}</p>
    </div>
    <button type="button" className="wc-op-circle" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'ready') onContinue() }}
      aria-label={'Start the dance and open the wedding invitation of ' + couple}>
      <DanceRing dancers={openingDancers} scale={.95} className="is-opening" waiting={7}
        center={<path d={guide(openingDancers)} className="wc-dots is-guide" />} />
      <span className="wc-op-names">
        <span ref={first}>{names[0]}</span>
        {names[1] && <><em>&amp;</em><span ref={second}>{names[1]}</span></>}
      </span>
    </button>
    <p className="wc-op-date">{date}</p>
    <p className="wc-op-hint" aria-live="polite">{stage === 'ready' ? 'Tap anywhere to join the dance' : stage === 'dancing' ? 'Everyone is joining hands…' : hint ||
      (reducedMotion() ? 'Tap the circle to open your invitation' : 'Tap the circle to start the dance')}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="wc-head" data-reveal>
    {kicker && <p className="wc-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
  </header>
}

// Every section is a framed panel on the wall, with a painted band above it.
function Panel({ band, className, children, ...rest }: { band?: Frieze; className: string; children: ReactNode } & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
  return <section className={'wc-sec ' + className} {...rest}>
    {band && <FriezeBand kind={band} />}
    <div className="wc-frame">{children}</div>
  </section>
}

function HutCell({ value, label }: { value: number; label: string }) {
  return <div className="wc-hut">
    <svg viewBox="0 0 80 112" aria-hidden="true" focusable="false">
      <path d="M3 36L40 4L77 36Z" className="wc-fill is-roof" />
      <path d="M14 30L26 20M24 32L40 18M36 32L52 18M50 32L62 22" className="wc-line is-cut" />
      <path d="M8 36V110H72V36" className="wc-line" />
    </svg>
    <strong>{String(value).padStart(2, '0')}</strong>
    <span>{label}</span>
  </div>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  return <Panel band="chain" className="wc-countdown" aria-labelledby="wc-count">
    <p className="wc-kicker" id="wc-count" data-reveal>Until the first drumbeat</p>
    <div className="wc-huts" data-reveal role="timer" aria-live="off">
      <HutCell value={time.days} label="Days" />
      <HutCell value={time.hours} label="Hours" />
      <HutCell value={time.minutes} label="Minutes" />
      <HutCell value={time.seconds} label="Seconds" />
    </div>
  </Panel>
}

function PersonCard({ label, person, bride }: { label: string; person: InvitationPerson; bride: boolean }) {
  const name = useRef<HTMLHeadingElement>(null)
  useFitText(name, person.name)
  return <article className="wc-card wc-person" data-reveal>
    <Portrait bride={bride} />
    <p className="wc-tag">{label}</p>
    {person.honorific && <p className="wc-honorific">{person.honorific}</p>}
    <div className="wc-fit"><h3 ref={name}>{person.name}</h3></div>
    {person.parents && <>
      <p className="wc-label">{person.parentLabel}</p>
      <p className="wc-parents">{person.parents}</p>
    </>}
  </article>
}

const hourIn = (iso: string, zone: string) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone }).format(new Date(iso)))

function Functions({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="wc-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="wc-day">
      <p className="wc-day-label" data-reveal>{days.size > 1 && <span className="wc-day-no">Day {d + 1}</span>}<span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className={'wc-fns' + (dayEvents.length === 1 ? ' is-single' : '')}>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const hour = hourIn(event.startsAt, zone)
          return <li key={event.id} className="wc-fn" data-reveal>
            <div className="wc-fn-art"><SceneArt icon={iconFor(event, style)} night={hour >= 17 || hour < 5} /></div>
            <div className="wc-fn-body">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="wc-fn-sub">{style.subtitle}</p>}
              <p className="wc-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="wc-fn-place">
                <span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
              </p>}
            </div>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <Panel band={i % 2 ? 'birds' : 'teeth'} className="wc-families" key={i} aria-labelledby={'wc-family-' + i}>
    <Head kicker="The village that raised them" title={family.heading || 'Our Families'} id={'wc-family-' + i} />
    <div className={'wc-family-grid' + (family.cards.length === 1 ? ' is-single' : '')}>
      {family.cards.map((card, j) => <article className="wc-card wc-family" key={j} data-reveal>
        {card.title && <h3>{card.title}</h3>}
        {card.lines.map((line, k) => <div className="wc-family-line" key={k}>
          {line.relation && <p className="wc-label">{line.relation}</p>}
          {lines(line.names).map(name => <p className="wc-name" key={name}>{name}</p>)}
        </div>)}
      </article>)}
    </div>
  </Panel>)}</>
}

// A row of dancers that guests can add to at the end of the invitation.
const maxJoined = 7
function DanceLine({ joined }: { joined: number }) {
  const total = 5 + joined
  const span = (5 + maxJoined) * 24.4
  const start = (span - total * 24.4) / 2 + 12.2
  return <svg className="wc-line-dance" viewBox={`0 0 ${span} 48`} aria-hidden="true" focusable="false">
    {Array.from({ length: total }, (_, i) => <g key={i} transform={`translate(${start + i * 24.4} 24)`}>
      <g className={'wc-pop' + (i >= 5 ? ' is-new' : '')}>
        <Person pose={{ arms: [i === 0 ? 'up' : 'link', i === total - 1 ? 'up' : 'link'], legs: i % 2 ? 'walk' : 'dance', bun: i % 2 === 1 }} />
      </g>
    </g>)}
  </svg>
}

export default function WarliCircle({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'mud')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [jumping, setJumping] = useState(false)
  const [joined, setJoined] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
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
    later(still ? 50 : 500, music.start)
  }
  const startDance = () => {
    if (still) { finish(); return }
    go('dancing')
    later(2350, () => { if (stageRef.current === 'dancing') go('ready') })
    later(7400, () => { if (stageRef.current === 'ready') finish() })
  }
  const jump = () => {
    if (still || jumping) return
    setJumping(true)
    later(1100, () => setJumping(false))
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson, boolean][] = content.brideFirst
    ? [['The Bride', content.bride, true], ['The Groom', content.groom, false]] : [['The Groom', content.groom, false], ['The Bride', content.bride, true]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || page.design.coverPhoto)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const musician = useMemo(() => <Musician />, [])

  const render: Record<SectionKey, () => ReactNode> = {
    hero: () => <section className="wc-sec wc-hero" aria-label={coupleTitle}>
      <div className="wc-frame wc-hero-body">
        {greeting && <p className="wc-dear" data-reveal>Dear {greeting},</p>}
        {content.title && <p className="wc-kicker wc-hero-title" data-reveal>{content.title}</p>}
        <button type="button" className={'wc-hero-circle' + (jumping ? ' is-jump' : '')} data-reveal onClick={jump}
          aria-label="Tap to make the dancers jump">
          <DanceRing dancers={heroDancers} scale={.95} className="is-hero" center={musician} />
        </button>
        <p className="wc-tap-note" data-reveal aria-hidden="true">tap the circle</p>
        <h1 className="wc-names" data-reveal>
          <span ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="wc-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="wc-date" data-reveal>{longDate(page.date)}</p>
        <div className="wc-actions" data-reveal>
          {events.length > 0 && <button type="button" className="wc-button" onClick={calendar}>{Icon.calendar}Keep the date</button>}
          {rsvp && <a className="wc-button is-line" href="#rsvp" onClick={toRsvp}>Join the circle</a>}
        </div>
      </div>
    </section>,
    blessing: () => hasBlessing && <Panel band="teeth" className="wc-blessing" aria-label="Blessings">
      {content.symbols.length > 0 && <div className="wc-symbols" data-reveal>
        {content.symbols.map((symbol, i) => <span key={symbol} className={'wc-medal' + ((content.symbols.length === 3 ? i === 1 : i === 0) ? ' is-large' : '')}>
          <SymbolMark symbol={symbol} />
        </span>)}
      </div>}
      {content.invocation && <p className="wc-invocation" data-reveal lang="hi">{content.invocation}</p>}
      {content.shloka && <p className="wc-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {content.deity && <div className="wc-blessed" data-reveal>
        {content.blessingIntro && <p className="wc-soft">{content.blessingIntro}</p>}
        <p className="wc-deity">{content.deity}</p>
      </div>}
      {content.elders && <div className="wc-blessed" data-reveal>
        {content.eldersIntro && <p className="wc-soft">{content.eldersIntro}</p>}
        <p className="wc-elders">{content.elders}</p>
        {content.eldersNote && <p className="wc-note">{content.eldersNote}</p>}
      </div>}
      {page.design.coverPhoto && <figure className="wc-photo" data-reveal>
        <img src={'data:image/jpeg;base64,' + page.design.coverPhoto} alt={coupleTitle} />
      </figure>}
      {content.intro && <p className="wc-intro" data-reveal>{content.intro}</p>}
    </Panel>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <Panel band="birds" className="wc-couple" aria-labelledby="wc-couple">
      <Head kicker="In the middle of the circle" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="wc-couple" />
      <div className={'wc-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person, bride]) => <PersonCard key={label} label={label} person={person} bride={bride} />)}
      </div>
    </Panel>,
    events: () => events.length > 0 && <Panel band="village" className="wc-events" aria-labelledby="wc-events">
      <Head kicker="Painted on the wall, one by one" title="The Gatherings" id="wc-events" />
      {sharedPlace && <a className="wc-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
        {Icon.pin}<span>All at <strong>{sharedPlace}</strong></span>
      </a>}
      <Functions events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </Panel>,
    rsvp: () => rsvp && <Panel band="chain" className="wc-rsvp" id="rsvp" aria-labelledby="wc-rsvp">
      <Head kicker="There is a hand waiting for yours" title="Will you dance with us?" id="wc-rsvp" />
      {content.rsvpBy && <p className="wc-soft wc-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="wc-card wc-rsvp-body" data-reveal>{rsvp}</div>
    </Panel>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <Panel band="birds" className="wc-venue" aria-labelledby="wc-venue">
      <Head kicker="Where the village gathers" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="wc-venue" />
      <Village className="is-venue" />
      <div className="wc-card wc-venue-card" data-reveal>
        {places.map(place => <div className="wc-place" key={place.place}>
          {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
          {place.address && <p className="wc-address">{place.address}</p>}
          {!sharedPlace && mapLink(place) && <a className="wc-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </div>)}
        {content.dressCode && <div className="wc-attire">
          <p className="wc-label">What to wear</p>
          <p>{content.dressCode}</p>
        </div>}
        <div className="wc-actions">
          {events.length > 0 && <button type="button" className="wc-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {sharedPlace && mapLink(events[0]) && <a className="wc-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </Panel>,
    contacts: () => content.contacts.length > 0 && <Panel band="teeth" className="wc-contacts-panel" aria-labelledby="wc-contacts">
      <Head kicker="Lost on the way? Give us a call" title="Ask the Family" id="wc-contacts" />
      <ul className={'wc-contacts' + (content.contacts.length === 1 ? ' is-single' : '')}>
        {content.contacts.map(contact => <li className="wc-card wc-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="wc-label">{contact.role}</p>}
          <div className="wc-contact-actions">
            <a className="wc-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="wc-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </Panel>,
    closing: () => <Panel band="chain" className="wc-closing" aria-label="Closing">
      {content.closing && <p className="wc-closing-line" data-reveal>{content.closing}</p>}
      <p className="wc-soft" data-reveal>Come, join hands at the wedding of</p>
      <p className="wc-closing-names" ref={closingNames} data-reveal>{names[0]}{names[1] && <em>&amp;</em>}{names[1]}</p>
      {sharedPlace && <div className="wc-blessed" data-reveal>
        <p className="wc-closing-place">{sharedPlace}</p>
        {events[0].address && <p className="wc-note">{events[0].address}</p>}
      </div>}
      {content.hosts && <div className="wc-blessed" data-reveal>
        {content.regardsIntro && <p className="wc-soft">{content.regardsIntro}</p>}
        <p className="wc-hosts">{content.hosts}</p>
      </div>}
      <div className="wc-join" data-reveal>
        <DanceLine joined={joined} />
        <button type="button" className="wc-button is-line" disabled={joined >= maxJoined} onClick={() => setJoined(count => Math.min(maxJoined, count + 1))}>
          {joined >= maxJoined ? 'The line is full of dancers!' : joined ? 'Bring one more dancer' : 'Join the dance'}
        </button>
        <p className="wc-note" aria-live="polite">{joined > 0 ? `${joined} ${joined === 1 ? 'dancer has' : 'dancers have'} joined the line` : ''}</p>
      </div>
    </Panel>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-warli-circle" ref={root} data-palette={palette} data-stage={stage}
    data-motion={still ? 'still' : options.turning === false ? 'calm' : 'turn'}>
    <Defs />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={startDance} onContinue={finish} />}
    {preview && <p className="wc-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="wc-main" aria-hidden={!open && stage !== 'leaving'}>
      <div className="wc-wall">
        {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}</Fragment>)}
        <FriezeBand kind="village" />
      </div>
    </Container>

    {music.available && open && <button type="button" className={'wc-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}

