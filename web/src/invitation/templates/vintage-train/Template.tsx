import { Fragment, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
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
import { Bogie, Departure, Distance, Engine, LampPost, Seat, Signal, TinyEngine, Whistle } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Old+Standard+TT:ital,wght@0,400;0,700;1,400&family=Barlow+Condensed:wght@500;600;700&family=Courier+Prime:wght@400;700&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-vintage-train-locked'

type Stage = 'closed' | 'arriving' | 'arrived' | 'leaving' | 'done'

const two = (n: number) => String(n).padStart(2, '0')
const serial = (n: number) => String(n).padStart(4, '0')

function Puffs({ className }: { className: string }) {
  return <span className={'vt-puffs ' + className} aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(i => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}</span>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const rows = ['WEDDING EXPRESS', 'PLATFORM 1']
  return <div className="vt-opening" data-stage={stage} onClick={() => stage === 'arrived' && onContinue()}>
    <div className="vt-sky" aria-hidden="true" />
    <Distance className="vt-far" />
    <Signal className="vt-signal" />
    <div className="vt-canopy" aria-hidden="true"><span className="vt-valance" /></div>
    <LampPost className="vt-lamp is-l" /><LampPost className="vt-lamp is-r" />

    <div className="vt-board" aria-hidden="true">
      <span className="vt-board-rods" />
      {rows.map((row, r) => <span className="vt-flaps" key={row}>
        {[...row].map((char, i) => <i key={i} className={char === ' ' ? 'is-gap' : ''} data-c={char} style={{ '--d': (r * 6 + i) * 0.045 + 's' } as React.CSSProperties} />)}
      </span>)}
      <span className="vt-board-status">On time</span>
    </div>

    <div className="vt-pass" aria-hidden={stage === 'closed'}>
      {greeting && <span className="vt-pass-dear">Dear {greeting},</span>}
      {title && <span className="vt-pass-title">{title}</span>}
      <span className="vt-pass-kicker">All aboard for the wedding of</span>
      <span className="vt-pass-names">
        <span className="vt-pass-name" ref={first}>{names[0]}</span>
        {names[1] && <><span className="vt-pass-amp">&amp;</span><span className="vt-pass-name" ref={second}>{names[1]}</span></>}
      </span>
      <span className="vt-pass-date"><b>Departing</b>{date}</span>
    </div>

    <div className="vt-track" aria-hidden="true">
      <div className="vt-train">
        <div className="vt-coach">
          <span className="vt-coach-roof" />
          <span className="vt-coach-body">
            <span className="vt-win" /><span className="vt-win" />
            <span className="vt-doorway"><span className="vt-door"><span className="vt-door-glass" /><span className="vt-door-handle" /></span></span>
            <span className="vt-win" /><span className="vt-win" />
          </span>
          <Bogie className="vt-bogie is-a" /><Bogie className="vt-bogie is-b" />
        </div>
        <span className="vt-coupling" />
        <div className="vt-engine-wrap">
          <Engine className="vt-engine" />
          <Puffs className="is-chimney" />
          <Puffs className="is-hiss" />
        </div>
      </div>
      <span className="vt-rails" />
    </div>

    <div className="vt-platform">
      <button type="button" className="vt-ticket" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'arrived') onContinue() }}
        aria-label={'Punch your ticket to open the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
        <span className="vt-ticket-top">Admit one</span>
        <span className="vt-ticket-main">Wedding Express</span>
        <span className="vt-ticket-meta"><span>Platform 1</span><span>No. 0001</span></span>
        <span className="vt-ticket-hole" />
      </button>
      <p className="vt-hint" aria-live="polite">{stage === 'arrived' || stage === 'leaving' ? 'Tap anywhere to step aboard'
        : hint || 'Tap your ticket to call the train'}</p>
    </div>
  </div>
}

function Head({ no, kicker, title, id }: { no: number; kicker: string; title: string; id: string }) {
  return <header className="vt-head" data-reveal>
    <p className="vt-kicker">{kicker}</p>
    <div className="vt-sign">
      <span className="vt-sign-no">{two(no)}</span>
      <h2 id={id}>{title}</h2>
    </div>
    <span className="vt-sign-legs" aria-hidden="true" />
  </header>
}

function StationClock({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const hour = ((time.hours % 12) + time.minutes / 60) * 30
  return <section className="vt-section vt-countdown" aria-labelledby="vt-count">
    <p className="vt-kicker" id="vt-count" data-reveal>Departure in</p>
    <div className="vt-clock-hang" data-reveal>
      <span className="vt-clock-bracket" aria-hidden="true" />
      <div className="vt-clock" aria-hidden="true">
        <span className="vt-clock-ticks" />
        {['12', '3', '6', '9'].map(n => <b key={n} className={'vt-clock-n is-' + n}>{n}</b>)}
        <span className="vt-clock-maker">Wedding Express</span>
        <span className="vt-hand is-hour" style={{ transform: `rotate(${hour}deg)` }} />
        <span className="vt-hand is-min" style={{ transform: `rotate(${time.minutes * 6}deg)` }} />
        <span className="vt-hand is-sec" style={{ transform: `rotate(${time.seconds * 6}deg)` }} />
        <span className="vt-clock-pin" />
      </div>
    </div>
    <div className="vt-flipline" role="timer" aria-live="off" data-reveal>
      {([[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']] as [number, string][]).map(([value, label]) =>
        <div className="vt-flipcell" key={label}><strong>{two(value)}</strong><span>{label}</span></div>)}
    </div>
  </section>
}

function Route({ events, content, zone, sharedPlace, trainOn }: {
  events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string; trainOn: boolean
}) {
  const route = useRef<HTMLDivElement>(null)
  const train = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const line = route.current, engine = train.current
    if (!line || !engine || !trainOn || reducedMotion()) return
    let frame = 0
    const update = () => {
      frame = 0
      const box = line.getBoundingClientRect()
      const travel = Math.max(0, box.height - engine.offsetHeight)
      const progress = Math.min(1, Math.max(0, (window.innerHeight * 0.55 - box.top) / Math.max(1, box.height)))
      engine.style.transform = `translateY(${(progress * travel).toFixed(1)}px)`
    }
    const queue = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', queue, { passive: true })
    window.addEventListener('resize', queue)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', queue); window.removeEventListener('resize', queue) }
  }, [trainOn, events.length])

  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <div className="vt-route" ref={route}>
    <span className="vt-route-rail" aria-hidden="true" />
    {trainOn && <span className="vt-route-train" ref={train} aria-hidden="true"><TinyEngine className="vt-route-engine" /></span>}
    <ol className="vt-stops">
      {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="vt-stop-day">
        <p className="vt-station" data-reveal><span className="vt-station-day">Day {d + 1}</span>{dayLabel(dayEvents[0].startsAt, zone)}</p>
        <ol className="vt-tickets">
          {dayEvents.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            number++
            return <li key={event.id} className={'vt-fare' + (number % 2 ? ' is-odd' : ' is-even')} data-reveal>
              <article className="vt-card-ticket">
                <div className="vt-ct-band"><span>Wedding Express</span><span>No. {serial(number)}</span></div>
                <div className="vt-ct-main">
                  <span className="vt-ct-icon"><EventArt icon={iconFor(event, style)} /></span>
                  <div className="vt-ct-what">
                    <h3>{event.name}</h3>
                    {style?.subtitle && <p className="vt-ct-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                    {!sharedPlace && event.place && <p className="vt-ct-place">
                      {Icon.pin}<span>{event.place}</span>
                      {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                    </p>}
                  </div>
                </div>
                <div className="vt-ct-stub">
                  <span className="vt-ct-label">Departs</span>
                  <strong>{style?.timeLabel || timeLabel(event.startsAt, zone)}</strong>
                  <span className="vt-ct-punch" aria-hidden="true" />
                </div>
              </article>
            </li>
          })}
        </ol>
      </li>)}
    </ol>
  </div>
}

export default function VintageTrain({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'heritage')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [runs, setRuns] = useState<number[]>([])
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
    later(still ? 50 : 850, music.start)
  }
  const callTrain = () => {
    if (still) { finish(); return }
    go('arriving')
    later(2250, () => { if (stageRef.current === 'arriving') go('arrived') })
    later(7400, () => { if (stageRef.current === 'arrived') finish() })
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
  const blowWhistle = () => {
    const id = Date.now()
    setRuns(current => [...current.slice(-1), id])
  }
  const singlePlace = sharedPlace || (places.length === 1 ? places[0].place : '')

  // Signboards are numbered in the order they appear on the page.
  let sign = 0
  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="vt-section vt-blessing" aria-label="Blessings">
      <div className="vt-notice" data-reveal>
        {content.symbols.length > 0 && <div className="vt-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="vt-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="vt-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="vt-grace">
          {content.blessingIntro && <p className="vt-soft">{content.blessingIntro}</p>}
          <p className="vt-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="vt-grace">
          {content.eldersIntro && <p className="vt-soft">{content.eldersIntro}</p>}
          <p className="vt-elders">{content.elders}</p>
          {content.eldersNote && <p className="vt-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="vt-perf" aria-hidden="true" />}
        {greeting && <p className="vt-dear">Dear {greeting},</p>}
        {content.intro && <p className="vt-intro">{content.intro}</p>}
      </div>
      {photo && <figure className="vt-window" data-reveal>
        <span className="vt-window-frame"><img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
      </figure>}
    </section>,
    hero: () => <section className="vt-hero" aria-label={coupleTitle}>
      <div className="vt-hero-plate" data-reveal>
        {content.title && <p className="vt-hero-title">{content.title}</p>}
        <h1 className="vt-names">
          <span className="vt-name" ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="vt-amp" aria-hidden="true">&amp;</span><span className="vt-sr"> and </span>
            <span className="vt-name" ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="vt-departing"><span>Departing</span><strong>{longDate(page.date)}</strong></p>
        <div className="vt-actions">
          {events.length > 0 && <button type="button" className="vt-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
          {rsvp && <a className="vt-button is-line" href="#rsvp" onClick={toRsvp}>{Seat}Reserve a Seat</a>}
        </div>
      </div>
      <Departure className="vt-hero-train" />
    </section>,
    countdown: () => <StationClock target={target} />,
    couple: () => shownPeople.length > 0 && <section className="vt-section" aria-labelledby="vt-couple">
      <Head no={++sign} kicker="Travelling together" title="The Passengers" id="vt-couple" />
      <div className="vt-tags">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="vt-tags-and" aria-hidden="true" data-reveal>&amp;</p>}
          <article className={'vt-tag' + (i ? ' is-b' : ' is-a')} data-reveal>
            <span className="vt-tag-string" aria-hidden="true" />
            <span className="vt-tag-eye" aria-hidden="true" />
            <p className="vt-tag-role">{label}</p>
            {person.honorific && <p className="vt-tag-hon">{person.honorific}</p>}
            <h3>{person.name}</h3>
            {person.parents && <>
              <p className="vt-label">{person.parentLabel}</p>
              <p className="vt-tag-parents">{person.parents}</p>
            </>}
          </article>
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="vt-section vt-events" aria-labelledby="vt-events">
      <Head no={++sign} kicker="Stations along the way" title="The Route" id="vt-events" />
      {sharedPlace && <p className="vt-allat" data-reveal>
        <span>Every stop at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
      </p>}
      <Route events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} trainOn={options.routeTrain !== false} />
    </section>,
    rsvp: () => rsvp && <section className="vt-section vt-rsvp" id="rsvp" aria-labelledby="vt-rsvp">
      <Head no={++sign} kicker="The booking office is open" title="Reserve Your Seat" id="vt-rsvp" />
      {content.rsvpBy && <p className="vt-lede" data-reveal>Kindly confirm before {longDate(content.rsvpBy)}</p>}
      <div className="vt-booking" data-reveal>
        <p className="vt-booking-sign">Booking Office</p>
        <span className="vt-grille" aria-hidden="true" />
        <div className="vt-booking-counter">{rsvp}</div>
      </div>
    </section>,
    family: () => content.families.map((family, i) => <section className="vt-section" key={i} aria-labelledby={'vt-family-' + i}>
      <Head no={++sign} kicker="On the reservation chart" title={family.heading || 'Our Family'} id={'vt-family-' + i} />
      <div className="vt-charts">
        {family.cards.map((card, j) => <article className="vt-chart" key={j} data-reveal>
          <span className="vt-chart-pins" aria-hidden="true"><i /><i /></span>
          <p className="vt-chart-head"><span>{card.title || 'Travelling with love'}</span><span>Coach {String.fromCharCode(65 + i)}{j + 1}</span></p>
          {card.lines.map((line, k) => <div className={'vt-chart-row' + (line.relation ? '' : ' is-solo')} key={k}>
            {line.relation && <p className="vt-chart-rel">{line.relation}</p>}
            <div className="vt-chart-names">{lines(line.names).map(name => <p key={name}>{name}</p>)}</div>
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="vt-section" aria-labelledby="vt-venue">
      <Head no={++sign} kicker="Last stop, everybody off" title="Terminus" id="vt-venue" />
      <div className="vt-terminus" data-reveal>
        <span className="vt-terminus-lamps" aria-hidden="true"><i /><i /><i /></span>
        <p className="vt-terminus-label">{places.length > 1 ? 'Arriving at' : 'Final stop'}</p>
        {places.map(place => <div className="vt-terminus-stop" key={place.place}>
          <h3>{place.place}</h3>
          {place.address && <p>{place.address}</p>}
          {!singlePlace && mapLink(place) && <a className="vt-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </div>)}
        <div className="vt-actions">
          {events.length > 0 && <button type="button" className="vt-button is-brass" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {singlePlace && mapLink(places[0]) && <a className="vt-button is-ghost" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
      {content.dressCode && <div className="vt-enamel" data-reveal>
        <p className="vt-enamel-head">Notice to passengers</p>
        <p>{content.dressCode}</p>
      </div>}
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="vt-section" aria-labelledby="vt-contacts">
      <Head no={++sign} kicker="Lost your way?" title="Enquiry Counter" id="vt-contacts" />
      <div className="vt-desk">
        {content.contacts.map(contact => <article className="vt-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="vt-label">{contact.role}</p>}
          <div className="vt-contact-actions">
            <a className="vt-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="vt-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="vt-section vt-closing" aria-label="Closing">
      {content.closing && <p className="vt-closing-line" data-reveal>{content.closing}</p>}
      <p className="vt-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
      <p className="vt-soft" data-reveal>A new journey begins. Save your seat beside us.</p>
      {content.hosts && <div className="vt-hosts" data-reveal>
        {content.regardsIntro && <p className="vt-soft">{content.regardsIntro}</p>}
        <p className="vt-elders">{content.hosts}</p>
      </div>}
      {options.whistle !== false && !still && <button type="button" className="vt-button is-whistle" data-reveal onClick={blowWhistle}>{Whistle}Sound the Whistle</button>}
      <Departure className="vt-closing-train" />
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-vintage-train" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.ticketLine ?? '')} stage={stage} onOpen={callTrain} onContinue={finish} />}
    {preview && <p className="vt-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="vt-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {runs.map(id => <div className="vt-run" key={id} aria-hidden="true"
      onAnimationEnd={event => { if ((event.target as HTMLElement).classList.contains('vt-run-car')) setRuns(current => current.filter(run => run !== id)) }}>
      <span className="vt-run-car"><Puffs className="is-run" /><TinyEngine className="vt-run-engine" /></span>
    </div>)}

    {music.available && open && <button type="button" className={'vt-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
