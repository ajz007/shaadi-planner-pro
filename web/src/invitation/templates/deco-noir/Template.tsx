import { Fragment, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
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
import { Corner, Coupes, DoorInlay, EventBadge, Facade, Fan, Rule, Sunburst, SymbolBadge, Ziggurat } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Poiret+One&family=Raleway:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-deco-noir-locked'

type Stage = 'closed' | 'parting' | 'revealed' | 'leaving' | 'done'
type Toast = { id: number; bubbles: { x: number; size: number; delay: number; time: number; drift: number }[] }

const two = (n: number) => String(n).padStart(2, '0')

// A copy of the lines that a soft band of light passes over. The window
// slides one way while the lines inside slide back, so the lines stay put and
// only the light moves.
function Glint({ children }: { children?: ReactNode }) {
  return <span className="dn-glint" aria-hidden="true"><span className="dn-glint-win"><span className="dn-glint-lines">{children}</span></span></span>
}

function Frame({ className, children, reveal = true }: { className?: string; children: ReactNode; reveal?: boolean }) {
  return <div className={'dn-frame ' + (className ?? '')} data-reveal={reveal ? '' : undefined}>
    <Corner className="is-tl" /><Corner className="is-tr" /><Corner className="is-bl" /><Corner className="is-br" />
    <Glint />
    {children}
  </div>
}

function GoldRule({ className }: { className?: string }) {
  return <span className={'dn-rule-wrap ' + (className ?? '')} aria-hidden="true"><Rule /><Glint><Rule /></Glint></span>
}

function Head({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="dn-head" data-reveal>
    <Fan className="is-head" />
    <p className="dn-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
    <GoldRule />
  </header>
}

function Opening({ names, initials, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; initials: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const shown = stage === 'revealed' || stage === 'leaving'
  const medallion = <span className="dn-medal" aria-hidden="true">
    <span className="dn-medal-ring" />
    <span className="dn-medal-initials"><span>{initials[0]}</span><i /><span>{initials[1]}</span></span>
    <span className="dn-medal-open">Enter</span>
  </span>
  return <div className="dn-opening" data-stage={stage} onClick={() => stage === 'revealed' && onContinue()}>
    <div className="dn-wall" aria-hidden="true"><Sunburst className="is-wall" /></div>
    <div className="dn-portal">
    <span className="dn-arch-outer" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 100V14H8V8H20V3H34V0H66V3H80V8H92V14H100V100" /></svg>
    </span>
    <button type="button" className="dn-doorway" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'revealed') onContinue() }}
      aria-label={'Open the doors to the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
      <span className="dn-reveal" aria-hidden={!shown}>
        <Sunburst className="is-reveal" />
        <span className="dn-reveal-glow" />
        <span className="dn-reveal-card">
          {greeting && <span className="dn-reveal-dear">Dear {greeting},</span>}
          <span className="dn-reveal-kicker">{title || 'The Wedding'}</span>
          <span className="dn-reveal-names">
            <span className="dn-reveal-name" ref={first}>{names[0]}</span>
            {names[1] && <><span className="dn-reveal-amp"><i />&amp;<i /></span><span className="dn-reveal-name" ref={second}>{names[1]}</span></>}
          </span>
          <span className="dn-reveal-date">{date}</span>
        </span>
      </span>
      <span className="dn-door is-left"><DoorInlay />{medallion}</span>
      <span className="dn-door is-right"><DoorInlay />{medallion}</span>
      <span className="dn-arch-inner"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100V14H8V8H20V3H34V0H66V3H80V8H92V14H100V100Z" /></svg></span>
    </button>
    </div>
    <p className="dn-opening-hint" aria-live="polite">{shown ? 'Tap anywhere to step inside' : hint || 'Tap the doors to open your invitation'}</p>
  </div>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="dn-section dn-countdown" aria-labelledby="dn-count">
    <p className="dn-kicker" id="dn-count" data-reveal>Until the first toast</p>
    <div className="dn-tiles" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label]) => <div className="dn-tile" key={label}>
        <Fan className="is-tile" /><strong>{value}</strong><span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <Frame className="dn-person">
    <Fan className="is-person" />
    <p className="dn-kicker">{label}</p>
    {person.honorific && <p className="dn-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <>
      <span className="dn-short-rule" aria-hidden="true" />
      <p className="dn-label">{person.parentLabel}</p>
      <p className="dn-parents">{person.parents}</p>
    </>}
  </Frame>
}

function Tickets({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="dn-days">
    {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="dn-day">
      <p className="dn-day-head" data-reveal><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className="dn-tickets">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          number++
          return <li key={event.id} className="dn-ticket" data-reveal>
            <Glint />
            <div className="dn-ticket-main">
              <EventBadge icon={iconFor(event, style)} />
              <div className="dn-ticket-what">
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="dn-ticket-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                {!sharedPlace && event.place && <p className="dn-ticket-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </div>
            <div className="dn-ticket-stub">
              <span className="dn-ticket-no">No. {two(number)}</span>
              <strong>{style?.timeLabel || timeLabel(event.startsAt, zone)}</strong>
              <span className="dn-ticket-admit">All welcome</span>
            </div>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function DecoNoir({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'noir')
  const names = coupleNames(content, page.design.heading || page.name)
  const initials: [string, string] = [names[0].charAt(0).toUpperCase(), (names[1] || names[0]).charAt(0).toUpperCase()]
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [toasts, setToasts] = useState<Toast[]>([])
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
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
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const stageRef = useRef<Stage>('closed')
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 800, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 900, music.start)
  }
  const part = () => {
    if (still) { finish(); return }
    go('parting')
    later(1900, () => { if (stageRef.current === 'parting') go('revealed') })
    later(7000, () => { if (stageRef.current === 'revealed') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || coverPhotoSrc(page.design) || greeting)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const raiseToast = () => {
    const id = Date.now()
    const bubbles = Array.from({ length: 26 }, () => ({
      x: 22 + Math.random() * 56, size: 7 + Math.random() * 13, delay: Math.random() * .9, time: 2.6 + Math.random() * 1.6, drift: Math.random() * 60 - 30,
    }))
    setToasts(current => [...current, { id, bubbles }])
    later(5600, () => setToasts(current => current.filter(toast => toast.id !== id)))
  }

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="dn-section dn-blessing" aria-label="Blessings">
      <Frame className="dn-arch">
        {content.symbols.length > 0 && <div className="dn-symbols">
          {content.symbols.map((symbol, i) => <SymbolBadge key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="dn-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="dn-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="dn-grace">
          {content.blessingIntro && <p className="dn-italic">{content.blessingIntro}</p>}
          <p className="dn-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="dn-grace">
          {content.eldersIntro && <p className="dn-italic">{content.eldersIntro}</p>}
          <p className="dn-elders">{content.elders}</p>
          {content.eldersNote && <p className="dn-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <GoldRule />}
        {greeting && <p className="dn-dear">Dear {greeting},</p>}
        {content.intro && <p className="dn-intro">{content.intro}</p>}
      </Frame>
      {coverPhotoSrc(page.design) && <figure className="dn-photo" data-reveal>
        <span className="dn-photo-frame"><img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
      </figure>}
    </section>,
    hero: () => <section className="dn-hero" aria-label={coupleTitle}>
      <Sunburst className="is-hero" />
      <div className="dn-hero-inner">
        <p className="dn-kicker is-hero" data-reveal>{content.title || 'The Wedding'}</p>
        <h1 className="dn-names" data-reveal>
          <span className="dn-name" ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="dn-amp" aria-hidden="true"><i /><b>&amp;</b><i /></span><span className="dn-sr"> and </span>
            <span className="dn-name" ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="dn-date" data-reveal><span>{longDate(page.date)}</span></p>
        <div className="dn-actions" data-reveal>
          {events.length > 0 && <button type="button" className="dn-button" onClick={calendar}>Save the Date</button>}
          {rsvp && <a className="dn-button is-line" href="#rsvp" onClick={toRsvp}>Reply</a>}
        </div>
      </div>
      <Ziggurat className="is-hero" />
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="dn-section" aria-labelledby="dn-couple">
      <Head kicker="The guests of honour" title={shownPeople.length === 2 ? 'The Couple' : shownPeople[0][0]} id="dn-couple" />
      <div className="dn-pair">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <span className="dn-pair-amp" aria-hidden="true"><b>&amp;</b></span>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="dn-section" aria-labelledby="dn-events">
      <Head kicker="Your admission to" title="The Programme" id="dn-events" />
      {sharedPlace && <p className="dn-where" data-reveal>
        <span>Every celebration at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
      </p>}
      <Tickets events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="dn-section dn-rsvp" id="rsvp" aria-labelledby="dn-rsvp">
      <Head kicker="Répondez, s’il vous plaît" title="Kindly Reply" id="dn-rsvp" />
      {content.rsvpBy && <p className="dn-lede" data-reveal>We would love to hear from you by {longDate(content.rsvpBy)}</p>}
      <div className="dn-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="dn-section" key={i} aria-labelledby={'dn-family-' + i}>
      <Head kicker="With warm regards" title={family.heading || 'From Both Families'} id={'dn-family-' + i} />
      <div className="dn-families">
        {family.cards.map((card, j) => <Frame className="dn-family" key={j}>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="dn-family-line" key={k}>
            {line.relation && <p className="dn-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="dn-family-name" key={name}>{name}</p>)}
          </div>)}
        </Frame>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="dn-section" aria-labelledby="dn-venue">
      <Head kicker="The address" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'The Venues' : 'The Dress Code')} id="dn-venue" />
      <Frame className="dn-venue">
        <Facade />
        <div className="dn-venue-list">
          {places.map(place => <div className="dn-venue-item" key={place.place}>
            {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!sharedPlace && places.length > 1 && mapLink(place) && <a className="dn-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="dn-venue-item is-dress">
            <p className="dn-label">Dress code</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="dn-actions">
          {events.length > 0 && <button type="button" className="dn-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="dn-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </Frame>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="dn-section" aria-labelledby="dn-contacts">
      <Head kicker="At your service" title="Should You Need Us" id="dn-contacts" />
      <div className="dn-contacts">
        {content.contacts.map(contact => <Frame className="dn-contact" key={contact.name + contact.phone}>
          <h3>{contact.name}</h3>
          {contact.role && <p className="dn-label">{contact.role}</p>}
          <div className="dn-contact-actions">
            <a className="dn-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="dn-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </Frame>)}
      </div>
    </section>,
    closing: () => <section className="dn-closing" aria-label="Closing">
      <Fan className="is-closing" />
      {content.closing && <p className="dn-closing-line" data-reveal>{content.closing}</p>}
      <p className="dn-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
      <div data-reveal><GoldRule /></div>
      {content.hosts && <div className="dn-hosts" data-reveal>
        {content.regardsIntro && <p className="dn-italic">{content.regardsIntro}</p>}
        <p className="dn-elders">{content.hosts}</p>
      </div>}
      {options.toast !== false && !still && <button type="button" className="dn-button is-line is-toast" data-reveal onClick={raiseToast}>{Coupes}Raise a Toast</button>}
      <Ziggurat className="is-closing" />
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-deco-noir" data-palette={palette} data-stage={stage} data-glint={options.lightSweep === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} initials={initials} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.doorLine ?? '')} stage={stage} onOpen={part} onContinue={finish} />}
    <div className="dn-rails" aria-hidden="true" />
    {preview && <p className="dn-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="dn-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {toasts.map(toast => <div className="dn-toast" key={toast.id} aria-hidden="true">
      {toast.bubbles.map((bubble, i) => <i key={i} style={{
        left: bubble.x + '%', '--s': bubble.size + 'px', '--dl': bubble.delay + 's', '--t': bubble.time + 's', '--dx': bubble.drift + 'px',
      } as CSSProperties} />)}
    </div>)}

    {music.available && open && <button type="button" className={'dn-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
