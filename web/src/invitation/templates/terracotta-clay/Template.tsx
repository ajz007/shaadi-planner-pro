import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { HTMLAttributes, MouseEvent, ReactNode } from 'react'
import { Icon } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { Cornice, FunctionMark, Horse, Pot, Rosette, Seal, Thumbprint, Wheel } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Corben:wght@400;700&family=Petrona:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-terracotta-clay-locked'

type Stage = 'closed' | 'shaping' | 'ready' | 'leaving' | 'done'

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  return <div className="tc-opening" data-stage={stage} onClick={() => stage === 'ready' && onContinue()}>
    <span className="tc-op-glow" aria-hidden="true" />
    <div className="tc-op-top">
      {greeting && <p className="tc-op-dear">Dear {greeting},</p>}
      <p className="tc-op-title">{title || 'Shubh Vivah'}</p>
      <Rosette className="tc-op-rosette" />
    </div>
    <button type="button" className="tc-op-stage" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'ready') onContinue() }}
      aria-label={'Turn the potter’s wheel and open the wedding invitation of ' + couple}>
      <span className="tc-op-who"><em>the wedding of</em>{couple.replace(' and ', ' & ')}</span>
      <span className="tc-op-names">
        <span className="tc-op-line" ref={first}>{names[0]}</span>
        {names[1] && <><em>&amp;</em><span className="tc-op-line" ref={second}>{names[1]}</span></>}
      </span>
      <span className="tc-op-plinth" aria-hidden="true"><Cornice kind="bead" /></span>
      <Wheel />
      <Horse className="tc-op-horse is-left" />
      <Horse className="tc-op-horse is-right" flip />
    </button>
    <p className="tc-op-date">{date}</p>
    <p className="tc-op-hint" aria-live="polite">{stage === 'ready' ? 'Tap anywhere to step inside'
      : stage === 'shaping' ? 'The clay is taking shape…' : hint || 'Tap the wheel to shape your invitation'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="tc-head">
    {kicker && <p className="tc-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="tc-rule" aria-hidden="true"><Rosette /></span>
  </header>
}

// Every section is a clay tile set into the wall, pressed in as it appears.
function Tile({ className, fired, children, ...rest }: { className: string; fired?: boolean; children: ReactNode } & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
  return <section className={'tc-tile ' + className + (fired ? ' is-fired' : '')} data-reveal {...rest}>
    <span className="tc-press" aria-hidden="true" />
    <span className="tc-frame" aria-hidden="true" />
    <Rosette className="tc-corner is-tl" /><Rosette className="tc-corner is-tr" />
    <Rosette className="tc-corner is-bl" /><Rosette className="tc-corner is-br" />
    <div className="tc-tile-body">{children}</div>
  </section>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <Tile className="tc-countdown" aria-labelledby="tc-count">
    <p className="tc-kicker" id="tc-count">The kiln is warming up</p>
    <div className="tc-pots" role="timer" aria-live="off">
      {cells.map(([value, label]) => <div className="tc-pot-cell" key={label}>
        <Pot />
        <strong>{String(value).padStart(2, '0')}</strong>
        <span>{label}</span>
      </div>)}
    </div>
    <p className="tc-soft">until we gather</p>
  </Tile>
}

function PersonCard({ label, person, facing }: { label: string; person: InvitationPerson; facing: 'left' | 'right' }) {
  const name = useRef<HTMLHeadingElement>(null)
  useFitText(name, person.name)
  return <article className="tc-plaque tc-person">
    <Horse className="tc-person-horse" flip={facing === 'left'} />
    <p className="tc-tag">{label}</p>
    {person.honorific && <p className="tc-honorific">{person.honorific}</p>}
    <div className="tc-fit"><h3 ref={name}>{person.name}</h3></div>
    {person.parents && <>
      <p className="tc-label">{person.parentLabel}</p>
      <p className="tc-parents">{person.parents}</p>
    </>}
  </article>
}

function Frieze({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="tc-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="tc-day">
      <p className="tc-day-label">
        {days.size > 1 && <span className="tc-day-no">Day {d + 1}</span>}
        <span>{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className={'tc-fns' + (dayEvents.length === 1 ? ' is-single' : dayEvents.length === 2 ? ' is-pair' : '')}>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="tc-fn" data-reveal>
            <span className="tc-press" aria-hidden="true" />
            <span className="tc-fn-mark"><FunctionMark icon={iconFor(event, style)} /></span>
            <div className="tc-fn-body">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="tc-fn-sub">{style.subtitle}</p>}
              <FunctionDetails style={style} />
              <p className="tc-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="tc-fn-place">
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
  return <>{content.families.map((family, i) => <Tile className="tc-families" key={i} aria-labelledby={'tc-family-' + i}>
    <Head kicker="The hands that shaped us" title={family.heading || 'Our Families'} id={'tc-family-' + i} />
    <div className={'tc-family-grid' + (family.cards.length === 1 ? ' is-single' : '')}>
      {family.cards.map((card, j) => <article className="tc-plaque tc-family" key={j}>
        {card.title && <h3>{card.title}</h3>}
        {card.lines.map((line, k) => <div className="tc-family-line" key={k}>
          {line.relation && <p className="tc-label">{line.relation}</p>}
          {lines(line.names).map(name => <p className="tc-name" key={name}>{name}</p>)}
        </div>)}
      </article>)}
    </div>
  </Tile>)}</>
}

// Soft clay at the end of the invitation, where guests press a thumbprint.
const maxPrints = 9
const printSpots = [[100, 62], [62, 86], [138, 86], [80, 124], [122, 122], [46, 52], [154, 54], [100, 100], [100, 26]]
const clayBeads = Array.from({ length: 30 }, (_, i) => {
  const a = (i / 30) * Math.PI * 2
  return [(100 + Math.cos(a) * 85).toFixed(1), (76 + Math.sin(a) * 55.5).toFixed(1)]
})
function ClayDisc({ prints, onPress }: { prints: number; onPress: () => void }) {
  const id = useId().replace(/:/g, '')
  return <div className="tc-clay-wrap">
    <button type="button" className="tc-clay" onClick={onPress} disabled={prints >= maxPrints}
      aria-label={prints >= maxPrints ? 'The clay is full of thumbprints' : 'Press your thumbprint into the clay'}>
      <svg viewBox="0 0 200 150" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={id} cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="var(--c-pale-hi)" /><stop offset=".7" stopColor="var(--c-pale)" /><stop offset="1" stopColor="var(--c-pale-lo)" />
          </radialGradient>
        </defs>
        <ellipse cx="100" cy="80" rx="96" ry="66" className="tc-clay-edge" />
        <ellipse cx="100" cy="76" rx="90" ry="60" fill={`url(#${id})`} className="tc-clay-face" />
        <ellipse cx="100" cy="76" rx="79" ry="50" className="tc-clay-ring" />
        {clayBeads.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.8" className="tc-clay-bead" />)}
        {printSpots.slice(0, prints).map(([x, y], i) => <Thumbprint key={i} x={x} y={y} turn={(i * 47) % 70 - 35} />)}
      </svg>
    </button>
  </div>
}

export default function TerracottaClay({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'burnt-clay')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [nodding, setNodding] = useState(false)
  const [prints, setPrints] = useState(0)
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
    later(still ? 0 : 850, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 500, music.start)
  }
  const shape = () => {
    if (still) { finish(); return }
    go('shaping')
    later(2400, () => { if (stageRef.current === 'shaping') go('ready') })
    later(7400, () => { if (stageRef.current === 'ready') finish() })
  }
  const nod = () => {
    if (still || nodding) return
    setNodding(true)
    later(1300, () => setNodding(false))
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
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || photo)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }

  const render: Record<SectionKey, () => ReactNode> = {
    hero: () => <Tile fired className="tc-hero" aria-label={coupleTitle}>
      <Cornice kind="niche" className="tc-hero-cornice" />
      {greeting && <p className="tc-dear">Dear {greeting},</p>}
      {content.title && <p className="tc-kicker">{content.title}</p>}
      <h1 className="tc-names">
        <span ref={firstName}>{names[0]}</span>
        {names[1] && <><span className="tc-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
      </h1>
      <p className="tc-date">{longDate(page.date)}</p>
      <button type="button" className={'tc-pair' + (nodding ? ' is-nod' : '')} onClick={nod} aria-label="Tap the horses to make them nod">
        <Horse className="tc-pair-horse is-left" />
        <Pot className="tc-pair-pot" />
        <Horse className="tc-pair-horse is-right" flip />
      </button>
      <p className="tc-tap-note" aria-hidden="true">tap the horses</p>
      <div className="tc-actions">
        {events.length > 0 && <button type="button" className="tc-button is-light" onClick={calendar}>{Icon.calendar}Mark the day</button>}
        {rsvp && <a className="tc-button is-outline" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
      </div>
      <Cornice kind="chevron" className="tc-hero-foot" />
    </Tile>,
    blessing: () => hasBlessing && <Tile className="tc-blessing" aria-label="Blessings">
      {content.symbols.length > 0 && <div className="tc-seals">
        {content.symbols.map((symbol, i) => <span key={symbol} className={'tc-seal-wrap' + ((content.symbols.length === 3 ? i === 1 : i === 0) ? ' is-large' : '')}>
          <Seal symbol={symbol} />
        </span>)}
      </div>}
      {content.invocation && <p className="tc-invocation" lang="hi">{content.invocation}</p>}
      {content.shloka && <p className="tc-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {content.deity && <div className="tc-blessed">
        {content.blessingIntro && <p className="tc-soft">{content.blessingIntro}</p>}
        <p className="tc-deity">{content.deity}</p>
      </div>}
      {content.elders && <div className="tc-blessed">
        {content.eldersIntro && <p className="tc-soft">{content.eldersIntro}</p>}
        <p className="tc-elders">{content.elders}</p>
        {content.eldersNote && <p className="tc-note">{content.eldersNote}</p>}
      </div>}
      {photo && <figure className="tc-photo">
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
      {content.intro && <p className="tc-intro">{content.intro}</p>}
    </Tile>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <Tile className="tc-couple" aria-labelledby="tc-couple">
      <Head kicker="A matched pair" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="tc-couple" />
      <div className={'tc-people' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <PersonCard key={label} label={label} person={person} facing={i === 0 ? 'right' : 'left'} />)}
      </div>
    </Tile>,
    events: () => events.length > 0 && <section className="tc-wall-sec tc-events" aria-labelledby="tc-events">
      <div className="tc-wall-head" data-reveal>
        <Head kicker="Pressed into the wall, one by one" title="The Celebrations" id="tc-events" />
        {sharedPlace && <a className="tc-chip" href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>All at <strong>{sharedPlace}</strong></span>
        </a>}
      </div>
      <Frieze events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <Tile className="tc-rsvp" id="rsvp" aria-labelledby="tc-rsvp">
      <Head kicker="A place is set for you" title="Will you come?" id="tc-rsvp" />
      {content.rsvpBy && <p className="tc-soft tc-center">Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="tc-rsvp-body">{rsvp}</div>
    </Tile>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <Tile className="tc-venue" aria-labelledby="tc-venue">
      <Head kicker="Where the courtyard fills" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="tc-venue" />
      <div className="tc-pot-row" aria-hidden="true"><Pot /><Pot className="is-tall" /><Pot /></div>
      {places.map(place => <div className="tc-place" key={place.place}>
        {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
        {place.address && <p className="tc-address">{place.address}</p>}
        {!sharedPlace && mapLink(place) && <a className="tc-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
      </div>)}
      {content.dressCode && <div className="tc-attire">
        <p className="tc-label">What to wear</p>
        <p>{content.dressCode}</p>
      </div>}
      <div className="tc-actions">
        {events.length > 0 && <button type="button" className="tc-button is-outline" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {sharedPlace && mapLink(events[0]) && <a className="tc-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
    </Tile>,
    contacts: () => content.contacts.length > 0 && <Tile className="tc-contacts-tile" aria-labelledby="tc-contacts">
      <Head kicker="Need a hand finding us?" title="Call the Family" id="tc-contacts" />
      <ul className={'tc-contacts' + (content.contacts.length === 1 ? ' is-single' : '')}>
        {content.contacts.map(contact => <li className="tc-plaque tc-contact" key={contact.name + contact.phone}>
          <h3>{contact.name}</h3>
          {contact.role && <p className="tc-label">{contact.role}</p>}
          <div className="tc-contact-actions">
            <a className="tc-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="tc-button is-small is-outline" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </Tile>,
    closing: () => <Tile fired className="tc-closing" aria-label="Closing">
      {content.closing && <p className="tc-closing-line">{content.closing}</p>}
      <p className="tc-soft">for the wedding of</p>
      <p className="tc-closing-names" ref={closingNames}>{names[0]}{names[1] && <em>&amp;</em>}{names[1]}</p>
      {sharedPlace && <div className="tc-blessed">
        <p className="tc-closing-place">{sharedPlace}</p>
        {events[0].address && <p className="tc-note">{events[0].address}</p>}
      </div>}
      {content.hosts && <div className="tc-blessed">
        {content.regardsIntro && <p className="tc-soft">{content.regardsIntro}</p>}
        <p className="tc-hosts">{content.hosts}</p>
      </div>}
      {options.thumbprints !== false && <div className="tc-prints">
        <ClayDisc prints={prints} onPress={() => setPrints(count => Math.min(maxPrints, count + 1))} />
        <p className="tc-soft" aria-live="polite">{prints === 0 ? 'Press your thumbprint into the clay'
          : prints >= maxPrints ? 'The clay is full of good wishes' : `${prints} ${prints === 1 ? 'blessing' : 'blessings'} pressed into the clay`}</p>
      </div>}
    </Tile>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-terracotta-clay" ref={root} data-palette={palette} data-stage={stage} data-motion={still ? 'still' : 'move'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={shape} onContinue={finish} />}
    {preview && <p className="tc-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="tc-main" aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'tc-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
