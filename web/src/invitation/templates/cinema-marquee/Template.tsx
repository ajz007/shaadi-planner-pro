import { Fragment, useEffect, useRef, useState } from 'react'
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
import { Bulbs, Facade, Reel, Seats, Star } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Yatra+One&family=Oswald:wght@400;500;600;700&family=Work+Sans:ital,wght@0,400;0,500;0,600;1,400&family=Kalam:wght@400;700&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-cinema-marquee-locked'

type Stage = 'closed' | 'lighting' | 'showing' | 'leaving' | 'done'
type Flash = { id: number; spots: { x: number; y: number; size: number; delay: number }[] }

const two = (n: number) => String(n).padStart(2, '0')

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const lit = stage !== 'closed'
  return <div className="mq-opening" data-stage={stage} onClick={() => stage === 'showing' && onContinue()}>
    <span className="mq-night" aria-hidden="true"><i /><i /><i /></span>
    <span className="mq-beams" aria-hidden="true"><i className="is-l" /><i className="is-r" /></span>
    <button type="button" className="mq-sign" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'showing') onContinue() }}
      aria-label={'Switch on the lights for the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
      <span className="mq-crest">
        <Bulbs className="is-crest" />
        <span className="mq-crest-text">Now Showing</span>
      </span>
      <span className="mq-sign-box">
        <Bulbs className="is-sign" />
        <span className="mq-sign-panel" aria-hidden={!lit}>
          {greeting && <span className="mq-sign-dear">Dear {greeting},</span>}
          <span className="mq-sign-kicker">{title || 'The Wedding'} · Starring</span>
          <span className="mq-sign-names">
            <span className="mq-sign-name" ref={first}>{names[0]}</span>
            {names[1] && <><span className="mq-sign-amp">&amp;</span><span className="mq-sign-name" ref={second}>{names[1]}</span></>}
          </span>
          <span className="mq-sign-date">{date}</span>
        </span>
      </span>
      <span className="mq-canopy"><Bulbs className="is-canopy" /></span>
      <span className="mq-switch" aria-hidden="true"><i /></span>
    </button>
    <p className="mq-hint" aria-live="polite">{stage === 'showing' || stage === 'leaving' ? 'Tap anywhere to take your seat'
      : hint || 'Tap the sign to switch on the lights'}</p>
  </div>
}

function Head({ scene, kicker, title, id }: { scene: number; kicker: string; title: string; id: string }) {
  return <header className="mq-head" data-reveal>
    <span className="mq-clap" aria-hidden="true">
      <span className="mq-clap-top" /><span className="mq-clap-base" />
      <span className="mq-clap-slate"><span>Scene {two(scene)}</span><span>Take 1</span></span>
    </span>
    <p className="mq-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="mq-section mq-countdown" aria-labelledby="mq-count">
    <p className="mq-kicker is-count" id="mq-count" data-reveal><Reel className="mq-count-reel" />The show begins in</p>
    <div className="mq-strip" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label]) => <div className="mq-frame" key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div>
  </section>
}

function Billing({ people }: { people: [string, InvitationPerson][] }) {
  return <div className="mq-billing">
    {people.map(([label, person], i) => <Fragment key={label}>
      {i > 0 && <p className="mq-billing-and" aria-hidden="true" data-reveal>and</p>}
      <article className="mq-star" data-reveal>
        <Star className="mq-star-art" />
        <p className="mq-role">{label}</p>
        {person.honorific && <p className="mq-honorific">{person.honorific}</p>}
        <h3>{person.name}</h3>
        {person.parents && <>
          <p className="mq-label">{person.parentLabel}</p>
          <p className="mq-parents">{person.parents}</p>
        </>}
      </article>
    </Fragment>)}
  </div>
}

function ShowBoard({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <div className="mq-board" data-reveal>
    <Bulbs className="is-board" />
    <div className="mq-board-face">
      {sharedPlace && <p className="mq-board-where">
        <span>All shows at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
      </p>}
      <ol className="mq-days">
        {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="mq-day">
          <p className="mq-day-head">{dayLabel(dayEvents[0].startsAt, zone)}</p>
          <ol className="mq-shows">
            {dayEvents.map(event => {
              const style = content.events[event.id]
              const link = mapLink(event)
              number++
              return <li key={event.id} className="mq-show" data-reveal>
                <span className="mq-show-icon"><EventArt icon={iconFor(event, style)} /></span>
                <div className="mq-show-what">
                  <p className="mq-show-no">Show {number}</p>
                  <h3>{event.name}</h3>
                  {style?.subtitle && <p className="mq-show-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                  {!sharedPlace && event.place && <p className="mq-show-place">
                    {Icon.pin}<span>{event.place}</span>
                    {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                  </p>}
                </div>
                <p className="mq-show-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              </li>
            })}
          </ol>
        </li>)}
      </ol>
    </div>
  </div>
}

export default function CinemaMarquee({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'poster')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [flashes, setFlashes] = useState<Flash[]>([])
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
    later(still ? 0 : 850, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 900, music.start)
  }
  const switchOn = () => {
    if (still) { finish(); return }
    go('lighting')
    later(2100, () => { if (stageRef.current === 'lighting') go('showing') })
    later(7000, () => { if (stageRef.current === 'showing') finish() })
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
  const strikePose = () => {
    const id = Date.now()
    const spots = Array.from({ length: 9 }, (_, i) => ({ x: 8 + Math.random() * 84, y: 12 + Math.random() * 70, size: 90 + Math.random() * 110, delay: i * 0.13 + Math.random() * 0.1 }))
    setFlashes(current => [...current, { id, spots }])
    later(2600, () => setFlashes(current => current.filter(flash => flash.id !== id)))
  }
  const billingLine = events.length > 1 ? `A celebration in ${events.length} shows` : events.length === 1 ? 'One show only' : ''

  // Scenes are numbered in the order they appear on the page.
  let scene = 0
  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="mq-section mq-blessing" aria-label="Blessings">
      <div className="mq-titlecard" data-reveal>
        <span className="mq-projector" aria-hidden="true" />
        {content.symbols.length > 0 && <div className="mq-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="mq-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="mq-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="mq-grace">
          {content.blessingIntro && <p className="mq-hand">{content.blessingIntro}</p>}
          <p className="mq-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="mq-grace">
          {content.eldersIntro && <p className="mq-hand">{content.eldersIntro}</p>}
          <p className="mq-elders">{content.elders}</p>
          {content.eldersNote && <p className="mq-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="mq-perf" aria-hidden="true" />}
        {greeting && <p className="mq-dear">Dear {greeting},</p>}
        {content.intro && <p className="mq-intro">{content.intro}</p>}
      </div>
      {photo && <figure className="mq-photo" data-reveal>
        <span className="mq-photo-film"><img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
      </figure>}
    </section>,
    hero: () => <section className="mq-hero" aria-label={coupleTitle}>
      <div className="mq-poster" data-reveal>
        <span className="mq-rays" aria-hidden="true" />
        <span className="mq-poster-beams" aria-hidden="true"><i /><i /></span>
        <p className="mq-ribbon"><span>Now Showing</span></p>
        {content.title && <p className="mq-poster-title">{content.title}</p>}
        <h1 className="mq-names">
          <span className="mq-name" ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="mq-amp" aria-hidden="true">&amp;</span><span className="mq-sr"> and </span>
            <span className="mq-name" ref={secondName}>{names[1]}</span></>}
        </h1>
        {billingLine && <p className="mq-tagline">{billingLine}</p>}
        <p className="mq-premiere"><span>Grand Premiere</span><strong>{longDate(page.date)}</strong></p>
        <div className="mq-actions">
          {events.length > 0 && <button type="button" className="mq-button" onClick={calendar}>Save the Date</button>}
          {rsvp && <a className="mq-button is-line" href="#rsvp" onClick={toRsvp}>Book Your Seat</a>}
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="mq-section" aria-labelledby="mq-couple">
      <Head scene={++scene} kicker="In the leading roles" title="Starring" id="mq-couple" />
      <Billing people={shownPeople} />
    </section>,
    events: () => events.length > 0 && <section className="mq-section" aria-labelledby="mq-events">
      <Head scene={++scene} kicker="Every show, house full" title="Show Timings" id="mq-events" />
      <ShowBoard events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="mq-section mq-rsvp" id="rsvp" aria-labelledby="mq-rsvp">
      <Head scene={++scene} kicker="The box office is open" title="Book Your Seat" id="mq-rsvp" />
      {content.rsvpBy && <p className="mq-lede" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="mq-booth" data-reveal>
        <p className="mq-booth-sign"><span>Box Office</span></p>
        <div className="mq-booth-window">{rsvp}</div>
      </div>
    </section>,
    family: () => content.families.map((family, i) => <section className="mq-section" key={i} aria-labelledby={'mq-family-' + i}>
      <Head scene={++scene} kicker="With love and blessings from" title={family.heading || 'The Family'} id={'mq-family-' + i} />
      <div className="mq-credits">
        {family.cards.map((card, j) => <article className="mq-credit-card" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className={'mq-credit' + (line.relation ? '' : ' is-solo')} key={k}>
            {line.relation && <p className="mq-credit-role">{line.relation}</p>}
            <div className="mq-credit-names">{lines(line.names).map(name => <p key={name}>{name}</p>)}</div>
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="mq-section" aria-labelledby="mq-venue">
      <Head scene={++scene} kicker="Now playing at" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'The Venues' : 'Costume Call')} id="mq-venue" />
      <div className="mq-venue" data-reveal>
        <Facade className="mq-facade" />
        <div className="mq-venue-list">
          {places.map(place => <div className="mq-venue-item" key={place.place}>
            {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!sharedPlace && places.length > 1 && mapLink(place) && <a className="mq-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="mq-venue-item is-dress">
            <p className="mq-label">Costume call</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="mq-actions">
          {events.length > 0 && <button type="button" className="mq-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="mq-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="mq-section" aria-labelledby="mq-contacts">
      <Head scene={++scene} kicker="Lost in the lobby?" title="Ask an Usher" id="mq-contacts" />
      <div className="mq-ushers">
        {content.contacts.map(contact => <article className="mq-usher" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="mq-label">{contact.role}</p>}
          <div className="mq-usher-actions">
            <a className="mq-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="mq-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="mq-closing" aria-label="Closing">
      <div className="mq-screen" data-reveal>
        <span className="mq-curtain is-l" aria-hidden="true" /><span className="mq-curtain is-r" aria-hidden="true" />
        <div className="mq-screen-text">
          {content.closing && <p className="mq-closing-line">{content.closing}</p>}
          <p className="mq-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
          <p className="mq-beginning">Not the end. Just the beginning.</p>
          {content.hosts && <div className="mq-hosts">
            {content.regardsIntro && <p className="mq-hand">{content.regardsIntro}</p>}
            <p className="mq-elders">{content.hosts}</p>
          </div>}
        </div>
      </div>
      {options.flashbulbs !== false && !still && <button type="button" className="mq-button is-pose" data-reveal onClick={strikePose}>{Icon.sparkle}Strike a Pose</button>}
      <Seats className="mq-seats" />
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-cinema-marquee" data-palette={palette} data-stage={stage} data-chase={options.chase === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.signLine ?? '')} stage={stage} onOpen={switchOn} onContinue={finish} />}
    <div className="mq-rails" aria-hidden="true"><i /><i /></div>
    {preview && <p className="mq-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="mq-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {flashes.map(flash => <div className="mq-flashes" key={flash.id} aria-hidden="true">
      {flash.spots.map((spot, i) => <i key={i} style={{ left: spot.x + '%', top: spot.y + '%', '--s': spot.size + 'px', '--dl': spot.delay + 's' } as CSSProperties} />)}
    </div>)}

    {music.available && open && <button type="button" className={'mq-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      <Reel className="mq-music-reel" /><span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
