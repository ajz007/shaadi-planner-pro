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
import { Candelabra, CeilingRose, Chandelier, FrameCorner, Girandole } from './art'
import { useSway } from './sway'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Libre+Caslon+Display&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Petit+Formal+Script&family=Montserrat:wght@400;500;600&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-crystal-chandelier-locked'

type Stage = 'closed' | 'lighting' | 'lit' | 'leaving' | 'done'

const roman = (n: number) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] ?? String(n)
const two = (n: number) => String(n).padStart(2, '0')

// Patches of prism light thrown by the chandelier, placed once per visit.
function Prisms({ count, className }: { count: number; className: string }) {
  const prisms = useMemo(() => Array.from({ length: count }, (_, i) => ({
    x: 8 + (i / count) * 80 + Math.random() * 8, y: 10 + Math.random() * 76, a: Math.round(Math.random() * 180),
    w: 50 + Math.random() * 70, dl: (i % 5) * .18 + Math.random() * .2, t: 6 + Math.random() * 5,
  })), [count])
  return <span className={className} aria-hidden="true">
    {prisms.map((p, i) => <i key={i} style={{ left: p.x + '%', top: p.y + '%', width: p.w + 'px', '--a': p.a + 'deg', '--dl': p.dl + 's', '--t': p.t + 's' } as CSSProperties} />)}
  </span>
}

function Frame({ children, className, ...rest }: { children: ReactNode; className?: string; 'data-reveal'?: boolean }) {
  return <div className={'cc-frame ' + (className ?? '')} {...rest}>
    <div className="cc-mat">
      <FrameCorner className="is-tl" /><FrameCorner className="is-tr" /><FrameCorner className="is-bl" /><FrameCorner className="is-br" />
      {children}
    </div>
  </div>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const label = names.filter(Boolean).join(' and ')
  return <div className="cc-opening" data-stage={stage} onClick={() => stage === 'lit' && onContinue()}>
    <div className="cc-opening-walls" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span className="cc-panel" key={i} />)}</div>
    <div className="cc-opening-light" aria-hidden="true" />
    <div className="cc-opening-card">
      <Frame className="is-welcome">
        {greeting && <span className="cc-welcome-dear">Dear {greeting},</span>}
        <span className="cc-welcome-title">{title || 'Wedding Invitation'}</span>
        <span className="cc-welcome-names">
          <span className="cc-welcome-name" ref={first}>{names[0]}</span>
          {names[1] && <><span className="cc-welcome-amp">&amp;</span><span className="cc-welcome-name" ref={second}>{names[1]}</span></>}
        </span>
        <span className="cc-welcome-rule" aria-hidden="true" />
        <span className="cc-welcome-date">{date}</span>
      </Frame>
      <Prisms count={7} className="cc-prisms is-opening" />
    </div>
    <div className="cc-dark" aria-hidden="true" />
    <CeilingRose className="cc-opening-rose" />
    <div className="cc-opening-top" aria-hidden="true">
      <div className="cc-lower">
        <span className="cc-chain" />
        <Chandelier className="cc-opening-chandelier" />
        <span className="cc-spark" />
      </div>
    </div>
    <button type="button" className="cc-switch" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'lit') onContinue() }}
      aria-label={'Light the chandelier and open the wedding invitation of ' + label} />
    <p className="cc-hint" aria-live="polite">{stage === 'lit' || stage === 'leaving' ? 'Tap anywhere to step inside'
      : stage === 'lighting' ? 'The candles are being lit…' : hint || 'Tap to light the chandelier'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="cc-head" data-reveal>
    <Girandole className="cc-head-drops" />
    {kicker && <p className="cc-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="cc-rule" aria-hidden="true"><i /><b /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="cc-section cc-countdown" aria-labelledby="cc-count">
    <p className="cc-kicker" id="cc-count" data-reveal>Until the first candle is lit</p>
    <div className="cc-pendants" role="timer" aria-live="off" data-reveal>
      <span className="cc-rod" aria-hidden="true" />
      {cells.map(([value, label], i) => <div className="cc-pendant" key={label} style={{ '--i': i } as CSSProperties}>
        <span className="cc-pendant-swing" data-crystal="">
          <span className="cc-thread" aria-hidden="true" />
          <span className="cc-prism"><strong>{value}</strong></span>
        </span>
        <span className="cc-pendant-label">{label}</span>
      </div>)}
    </div>
  </section>
}

function Portrait({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="cc-portrait" data-reveal>
    <div className="cc-oval">
      <div className="cc-oval-mat">
        <p className="cc-label">{label}</p>
        {person.honorific && <p className="cc-honorific">{person.honorific}</p>}
        <h3>{person.name}</h3>
        {person.parents && <>
          <span className="cc-oval-rule" aria-hidden="true" />
          <p className="cc-label is-soft">{person.parentLabel}</p>
          <p className="cc-parents">{person.parents}</p>
        </>}
      </div>
    </div>
  </article>
}

function Banquet({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let seat = 0
  return <div className="cc-table">
    <span className="cc-runner" aria-hidden="true" />
    <ol className="cc-days">
      {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="cc-day">
        {d > 0 && <Candelabra className="cc-table-candles" />}
        <p className="cc-placard" data-reveal><span>Table {roman(d + 1)}</span><strong>{dayLabel(dayEvents[0].startsAt, zone)}</strong></p>
        <ol className="cc-settings">
          {dayEvents.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            seat++
            return <li key={event.id} className={'cc-setting' + (seat % 2 ? ' is-odd' : ' is-even')} data-reveal>
              <span className="cc-plate" aria-hidden="true"><i /></span>
              <article className="cc-place">
                <span className="cc-place-fold" aria-hidden="true" />
                <span className="cc-place-icon"><EventArt icon={iconFor(event, style)} /></span>
                <p className="cc-place-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="cc-place-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                {!sharedPlace && event.place && <p className="cc-place-where">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </article>
            </li>
          })}
        </ol>
      </li>)}
    </ol>
  </div>
}

export default function CrystalChandelier({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'champagne')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const shell = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const glintLayer = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  useFitText(firstName, names[0])
  useFitText(secondName, names[1])
  useSway(shell, glintLayer, open, options.glints !== false)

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
    later(still ? 0 : 850, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 900, music.start)
  }
  const light = () => {
    if (still) { finish(); return }
    go('lighting')
    later(2200, () => { if (stageRef.current === 'lighting') go('lit') })
    later(7400, () => { if (stageRef.current === 'lit') finish() })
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
  const onePlace = sharedPlace || (places.length === 1 ? places[0].place : '')

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="cc-section cc-blessing" aria-label="Blessings">
      <Frame data-reveal>
        {content.symbols.length > 0 && <div className="cc-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="cc-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="cc-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="cc-grace">
          {content.blessingIntro && <p className="cc-soft">{content.blessingIntro}</p>}
          <p className="cc-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="cc-grace">
          {content.eldersIntro && <p className="cc-soft">{content.eldersIntro}</p>}
          <p className="cc-elders">{content.elders}</p>
          {content.eldersNote && <p className="cc-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="cc-rule is-small" aria-hidden="true"><i /><b /><i /></span>}
        {greeting && <p className="cc-dear">Dear {greeting},</p>}
        {content.intro && <p className="cc-intro">{content.intro}</p>}
      </Frame>
      {photo && <figure className="cc-photo" data-reveal>
        <span className="cc-photo-ring"><img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
      </figure>}
    </section>,
    hero: () => <section className="cc-hero" aria-label={coupleTitle}>
      <Prisms count={6} className="cc-prisms is-hero" />
      {content.title && <p className="cc-hero-title" data-reveal>{content.title}</p>}
      <h1 className="cc-names" data-reveal>
        <span className="cc-name" ref={firstName}>{names[0]}</span>
        {names[1] && <><span className="cc-amp" aria-hidden="true">&amp;</span><span className="cc-sr"> and </span>
          <span className="cc-name" ref={secondName}>{names[1]}</span></>}
      </h1>
      <p className="cc-date" data-reveal><i aria-hidden="true" />{longDate(page.date)}<i aria-hidden="true" /></p>
      <div className="cc-actions" data-reveal>
        {events.length > 0 && <button type="button" className="cc-button" onClick={calendar}>{Icon.calendar}Save the Evening</button>}
        {rsvp && <a className="cc-button is-line" href="#rsvp" onClick={toRsvp}>Kindly Reply</a>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="cc-section cc-couple" aria-labelledby="cc-couple">
      <Head kicker="The guests of honour" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="cc-couple" />
      <div className={'cc-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="cc-pair-and" aria-hidden="true" data-reveal>&amp;</p>}
          <Portrait label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="cc-section cc-events" aria-labelledby="cc-events">
      <Head kicker="The seating plan" title="An Evening in Courses" id="cc-events" />
      {sharedPlace && <p className="cc-where" data-reveal>
        {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Banquet events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="cc-section cc-rsvp" id="rsvp" aria-labelledby="cc-rsvp">
      <Head kicker="Kindly reply" title="May We Save You a Seat?" id="cc-rsvp" />
      {content.rsvpBy && <p className="cc-lede" data-reveal>We would be grateful for your reply by {longDate(content.rsvpBy)}</p>}
      <div className="cc-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="cc-section cc-family" key={i} aria-labelledby={'cc-family-' + i}>
      <Head kicker="Receiving you with joy" title={family.heading || 'The Family'} id={'cc-family-' + i} />
      <Frame data-reveal>
        <div className="cc-family-cards">
          {family.cards.map((card, j) => <article className="cc-family-card" key={j}>
            {card.title && <h3>{card.title}</h3>}
            {card.lines.map((line, k) => <div className="cc-family-line" key={k}>
              {line.relation && <p className="cc-label">{line.relation}</p>}
              {lines(line.names).map(name => <p className="cc-family-name" key={name}>{name}</p>)}
            </div>)}
          </article>)}
        </div>
      </Frame>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="cc-section cc-venue" aria-labelledby="cc-venue">
      <Head kicker="Where the lights will be" title={onePlace || (places.length ? 'The Venues' : 'Dressing for the Evening')} id="cc-venue" />
      <Frame data-reveal className="is-venue">
        <Candelabra className="cc-venue-candles is-l" /><Candelabra className="cc-venue-candles is-r" />
        <div className="cc-venue-list">
          {places.map(place => <div className="cc-venue-item" key={place.place}>
            {!onePlace && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!onePlace && mapLink(place) && <a className="cc-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="cc-venue-item is-dress">
            <p className="cc-label">Dressing for the evening</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="cc-actions">
          {events.length > 0 && <button type="button" className="cc-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {onePlace && mapLink(places[0]) && <a className="cc-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </Frame>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="cc-section cc-contacts-section" aria-labelledby="cc-contacts">
      <Head kicker="At the host’s desk" title="Ask for Us" id="cc-contacts" />
      <div className="cc-contacts">
        {content.contacts.map(contact => <article className="cc-calling" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="cc-label">{contact.role}</p>}
          <div className="cc-calling-actions">
            <a className="cc-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="cc-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="cc-section cc-closing" aria-label="Closing">
      <Girandole className="cc-closing-drops" />
      {content.closing && <p className="cc-closing-line" data-reveal>{content.closing}</p>}
      <p className="cc-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
      <p className="cc-soft" data-reveal>We will keep the chandelier lit for you.</p>
      {content.hosts && <div className="cc-hosts" data-reveal>
        {content.regardsIntro && <p className="cc-soft">{content.regardsIntro}</p>}
        <p className="cc-elders">{content.hosts}</p>
      </div>}
      <div className="cc-closing-candles" aria-hidden="true"><Candelabra /><Candelabra /></div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-crystal-chandelier" ref={shell} data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={light} onContinue={finish} />}
    <div className="cc-walls" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => <span className="cc-panel" key={i} />)}
      <span className="cc-sconce-light" />
    </div>
    {preview && <p className="cc-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="cc-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <div className="cc-ceiling" aria-hidden="true">
        <span className="cc-chain" />
        <div className="cc-ceiling-swing"><Chandelier className="cc-ceiling-chandelier" /></div>
      </div>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>
    <div className="cc-glints" ref={glintLayer} aria-hidden="true" />

    {music.available && open && <button type="button" className={'cc-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
