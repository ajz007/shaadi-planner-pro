import { Fragment, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'
import { EventArt, Icon } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { Band, Kalga, KalgaPair, Konia, Pallu, Shuttle, Sitara, Spool, SymbolBadge } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Sorts+Mill+Goudy:ital@0;1&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-banarasi-brocade-locked'

type Stage = 'closed' | 'weaving' | 'woven' | 'leaving' | 'done'
type Shower = { id: number; pieces: { x: number; size: number; delay: number; time: number; drift: number; spin: number }[] }

// The loom has fourteen weft rows. The bottom two are woven already, the start
// of the cloth; the shuttle weaves the rest upward, turning at each edge.
const ROWS = 14, WOVEN = 2, ROW_STEP = .15, ROW_TIME = .45
const rows = Array.from({ length: ROWS - WOVEN }, (_, k) => ROWS - WOVEN - 1 - k)

// A broad band of light that slides across the silk as the guest scrolls or
// tilts the phone, the way a brocade catches the light when it moves.
function useSheen(sheen: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const element = sheen.current
    if (!element || !active || reducedMotion()) return
    let frame = 0, tilt = 0
    const paint = () => {
      frame = 0
      const travel = window.innerWidth * 1.1
      const phase = ((window.scrollY / 1400) + tilt) % 2
      const x = (phase < 1 ? phase : 2 - phase) * travel - travel / 2
      element.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`
    }
    const queue = () => { if (!frame) frame = requestAnimationFrame(paint) }
    const turn = (event: DeviceOrientationEvent) => { tilt = Math.max(-1, Math.min(1, (event.gamma ?? 0) / 45)) * .5 + .5; queue() }
    paint()
    window.addEventListener('scroll', queue, { passive: true })
    window.addEventListener('resize', queue)
    window.addEventListener('deviceorientation', turn)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', queue)
      window.removeEventListener('resize', queue)
      window.removeEventListener('deviceorientation', turn)
    }
  }, [sheen, active])
}

function Loom({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const woven = stage === 'woven' || stage === 'leaving'
  return <div className="bb-opening" data-stage={stage} onClick={() => stage === 'woven' && onContinue()}>
    <Konia className="bb-opening-konia is-tl" /><Konia className="bb-opening-konia is-tr" />
    <Konia className="bb-opening-konia is-bl" /><Konia className="bb-opening-konia is-br" />
    <button type="button" className="bb-loom" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'woven') onContinue() }}
      aria-label={'Weave open the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
      <span className="bb-beam is-top" aria-hidden="true" />
      <span className="bb-warp-run" aria-hidden="true" />
      <span className="bb-frame">
        <span className="bb-cloth" aria-hidden={!woven}>
          <Pallu className="is-cloth-top" />
          <span className="bb-cloth-body">
            <Konia className="is-tl" /><Konia className="is-tr" /><Konia className="is-bl" /><Konia className="is-br" />
            {greeting && <span className="bb-cloth-dear">Dear {greeting},</span>}
            <span className="bb-cloth-kicker">{title}</span>
            <span className="bb-cloth-line"><span className="bb-cloth-name" ref={first}>{names[0]}</span></span>
            {names[1] && <><span className="bb-cloth-amp"><i />&amp;<i /></span><span className="bb-cloth-line"><span className="bb-cloth-name" ref={second}>{names[1]}</span></span></>}
            <span className="bb-cloth-date">{date}</span>
          </span>
          <Pallu className="is-cloth-bottom" />
          <span className="bb-cloth-sheen" />
        </span>
        <span className="bb-weft" aria-hidden="true">
          {rows.map((row, k) => <span key={row} className="bb-row" data-dir={k % 2 ? 'l' : 'r'}
            style={{ '--r': row, '--d': (.1 + k * ROW_STEP).toFixed(2) + 's', '--t': ROW_TIME + 's' } as CSSProperties}>
            <span className="bb-cover"><span className="bb-warp" /></span><span className="bb-runner"><Shuttle className="is-row" /></span>
          </span>)}
        </span>
        <span className="bb-reed" aria-hidden="true"><i /></span>
        <span className="bb-rest" aria-hidden="true"><Shuttle className="is-rest" /><span>Tap to weave</span></span>
      </span>
      <span className="bb-beam is-bottom" aria-hidden="true" />
    </button>
    <p className="bb-opening-hint" aria-live="polite">{woven ? 'Tap anywhere to unfold the silk' : stage === 'weaving' ? 'The shuttle is weaving your invitation…' : hint || 'Tap the loom to weave your invitation'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="bb-head" data-reveal>
    <Band className="is-head" />
    <p className="bb-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
    <span className="bb-head-rule" aria-hidden="true"><i /><Kalga className="is-tiny" /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="bb-section bb-countdown" aria-labelledby="bb-count">
    <Band />
    <p className="bb-kicker" id="bb-count" data-reveal>Threads left to weave</p>
    <div className="bb-spools" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label]) => <div className="bb-spool" key={label}>
        <Spool /><strong>{String(value).padStart(2, '0')}</strong><span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="bb-panel bb-person" data-reveal>
    <Konia className="is-tl" /><Konia className="is-br" />
    <p className="bb-kicker">{label}</p>
    {person.honorific && <p className="bb-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <>
      <span className="bb-dots" aria-hidden="true" />
      <p className="bb-label">{person.parentLabel}</p>
      <p className="bb-parents">{person.parents}</p>
    </>}
  </article>
}

function Cartouches({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="bb-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="bb-day">
      <p className="bb-day-head" data-reveal><span className="bb-day-no">Day {d + 1}</span><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className="bb-cartouches">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="bb-cartouche" data-reveal>
            <svg className="bb-cap is-l" viewBox="0 0 22 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path d="M22 1Q9 1 9 24Q9 44 1 50Q9 56 9 76Q9 99 22 99" /><path d="M22 6Q14 6 14 26Q14 44 8 50Q14 56 14 74Q14 94 22 94" className="is-inner" />
            </svg>
            <div className="bb-cartouche-body">
              <Kalga className="is-event"><EventArt icon={iconFor(event, style)} /></Kalga>
              <div className="bb-cartouche-text">
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="bb-cartouche-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                <p className="bb-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                {!sharedPlace && event.place && <p className="bb-cartouche-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </div>
            <svg className="bb-cap is-r" viewBox="0 0 22 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path d="M22 1Q9 1 9 24Q9 44 1 50Q9 56 9 76Q9 99 22 99" /><path d="M22 6Q14 6 14 26Q14 44 8 50Q14 56 14 74Q14 94 22 94" className="is-inner" />
            </svg>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function BanarasiBrocade({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'red')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [showers, setShowers] = useState<Shower[]>([])
  const root = useRef<HTMLDivElement>(null)
  const sheen = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closeFirst = useRef<HTMLSpanElement>(null)
  const closeSecond = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  useSheen(sheen, open && options.sheen !== false)
  useFitText(firstName, names[0])
  useFitText(secondName, names[1])
  useFitText(closeFirst, names[0])
  useFitText(closeSecond, names[1])
  // The display face arrives after first paint; fit the names again once it has.
  useEffect(() => {
    const refit = () => window.dispatchEvent(new Event('resize'))
    document.fonts?.addEventListener('loadingdone', refit)
    return () => document.fonts?.removeEventListener('loadingdone', refit)
  }, [])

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
  const weave = () => {
    if (still) { finish(); return }
    go('weaving')
    later(2250, () => { if (stageRef.current === 'weaving') go('woven') })
    later(7400, () => { if (stageRef.current === 'woven') finish() })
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
  const scatter = () => {
    const id = Date.now()
    const pieces = Array.from({ length: window.innerWidth < 700 ? 26 : 44 }, () => ({
      x: Math.random() * 100, size: 8 + Math.random() * 12, delay: Math.random() * 1.2, time: 3.2 + Math.random() * 2.2,
      drift: Math.random() * 80 - 40, spin: 180 + Math.random() * 540,
    }))
    setShowers(current => [...current, { id, pieces }])
    later(7000, () => setShowers(current => current.filter(shower => shower.id !== id)))
  }

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="bb-section bb-blessing" aria-label="Blessings">
      <div className="bb-panel bb-blessing-panel" data-reveal>
        <Konia className="is-tl" /><Konia className="is-tr" /><Konia className="is-bl" /><Konia className="is-br" />
        {content.symbols.length > 0 && <div className="bb-symbols">
          {content.symbols.map((symbol, i) => <SymbolBadge key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="bb-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="bb-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="bb-grace">
          {content.blessingIntro && <p className="bb-italic">{content.blessingIntro}</p>}
          <p className="bb-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="bb-grace">
          {content.eldersIntro && <p className="bb-italic">{content.eldersIntro}</p>}
          <p className="bb-elders">{content.elders}</p>
          {content.eldersNote && <p className="bb-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="bb-head-rule" aria-hidden="true"><i /><Kalga className="is-tiny" /><i /></span>}
        {greeting && <p className="bb-dear">Dear {greeting},</p>}
        {content.intro && <p className="bb-intro">{content.intro}</p>}
      </div>
      {coverPhotoSrc(page.design) && <figure className="bb-photo" data-reveal>
        <span className="bb-photo-frame"><img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
      </figure>}
    </section>,
    hero: () => <section className="bb-hero" aria-label={coupleTitle}>
      <Konia className="is-tl" /><Konia className="is-tr" /><Konia className="is-bl" /><Konia className="is-br" />
      <p className="bb-kicker is-hero" data-reveal>{content.title || 'The Wedding'}</p>
      <h1 className="bb-names" data-reveal>
        <span className="bb-name" ref={firstName}>{names[0]}</span>
        {names[1] && <><KalgaPair className="is-hero"><b>&amp;</b></KalgaPair><span className="bb-sr"> and </span>
          <span className="bb-name" ref={secondName}>{names[1]}</span></>}
      </h1>
      <p className="bb-date" data-reveal><span>{longDate(page.date)}</span></p>
      <div className="bb-actions" data-reveal>
        {events.length > 0 && <button type="button" className="bb-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
        {rsvp && <a className="bb-button is-line" href="#rsvp" onClick={toRsvp}>Reply</a>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="bb-section" aria-labelledby="bb-couple">
      <Head kicker="Two threads, one weave" title={shownPeople.map(([label]) => label).join(' & ')} id="bb-couple" />
      <div className="bb-pair">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <KalgaPair className="is-couple"><b>&amp;</b></KalgaPair>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="bb-section" aria-labelledby="bb-events">
      <Head kicker="Woven through the days" title="The Celebrations" id="bb-events" />
      {sharedPlace && <p className="bb-where" data-reveal>
        <span>{Icon.pin}Every function at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
      </p>}
      <Cartouches events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="bb-section bb-rsvp" id="rsvp" aria-labelledby="bb-rsvp">
      <Head kicker="Add your thread to ours" title="Will You Be There?" id="bb-rsvp" />
      {content.rsvpBy && <p className="bb-lede" data-reveal>Kindly let us know by {longDate(content.rsvpBy)}</p>}
      <div className="bb-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="bb-section" key={i} aria-labelledby={'bb-family-' + i}>
      <Head kicker="Warp and weft of our lives" title={family.heading || 'Our Families'} id={'bb-family-' + i} />
      <div className="bb-families">
        {family.cards.map((card, j) => <article className="bb-panel bb-family" key={j} data-reveal>
          <Konia className="is-tl" /><Konia className="is-br" />
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="bb-family-line" key={k}>
            {line.relation && <p className="bb-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="bb-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="bb-section" aria-labelledby="bb-venue">
      <Head kicker="Where the silk is spread" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'The Venues' : 'What to Wear')} id="bb-venue" />
      <div className="bb-panel bb-venue" data-reveal>
        <Konia className="is-tl" /><Konia className="is-tr" /><Konia className="is-bl" /><Konia className="is-br" />
        {places.map(place => <div className="bb-venue-item" key={place.place}>
          {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
          {place.address && <p>{place.address}</p>}
          {!sharedPlace && places.length > 1 && mapLink(place) && <a className="bb-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
        </div>)}
        {content.dressCode && <div className="bb-venue-item is-dress">
          <p className="bb-label">Dress code</p>
          <p>{content.dressCode}</p>
        </div>}
        <div className="bb-actions">
          {events.length > 0 && <button type="button" className="bb-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="bb-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="bb-section" aria-labelledby="bb-contacts">
      <Head kicker="For anything at all" title="Call On Us" id="bb-contacts" />
      <div className="bb-contacts">
        {content.contacts.map(contact => <article className="bb-panel bb-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="bb-label">{contact.role}</p>}
          <div className="bb-contact-actions">
            <a className="bb-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="bb-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="bb-section bb-closing" aria-label="Closing">
      <Band />
      <KalgaPair className="is-closing"><i className="bb-pair-dot" /></KalgaPair>
      {content.closing && <p className="bb-closing-line" data-reveal>{content.closing}</p>}
      <p className="bb-closing-names" data-reveal><span ref={closeFirst}>{names[0]}</span>{names[1] && <><b>&amp;</b><span ref={closeSecond}>{names[1]}</span></>}</p>
      {content.hosts && <div className="bb-hosts" data-reveal>
        {content.regardsIntro && <p className="bb-italic">{content.regardsIntro}</p>}
        <p className="bb-elders">{content.hosts}</p>
      </div>}
      {options.sitara !== false && !still && <button type="button" className="bb-button is-line is-sitara" data-reveal onClick={scatter}>{Sitara}Shower Sitara Blessings</button>}
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-banarasi-brocade" data-palette={palette} data-stage={stage} data-sheen={options.sheen === false ? 'off' : 'on'}>
    {stage !== 'done' && <Loom names={names} title={content.title || 'The Wedding'} date={longDate(page.date)} greeting={greeting}
      hint={String(options.loomLine ?? '')} stage={stage} onOpen={weave} onContinue={finish} />}
    <div className="bb-silk" aria-hidden="true"><div className="bb-sheen" ref={sheen} /></div>
    {preview && <p className="bb-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="bb-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <Pallu className="is-page-top" />
      <div className="bb-inner">
        {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      </div>
      <Pallu className="is-page-bottom" />
    </Container>

    {showers.map(shower => <div className="bb-shower" key={shower.id} aria-hidden="true">
      {shower.pieces.map((piece, i) => <i key={i} style={{
        left: piece.x + '%', '--s': piece.size + 'px', '--dl': piece.delay + 's', '--t': piece.time + 's', '--dx': piece.drift + 'px', '--rot': piece.spin + 'deg',
      } as CSSProperties}>{Sitara}</i>)}
    </div>)}

    {music.available && open && <button type="button" className={'bb-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
