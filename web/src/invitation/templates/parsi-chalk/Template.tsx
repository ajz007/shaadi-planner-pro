import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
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
import { ChalkDefs, ChalkRow, Corners, Fanlight, GaraBand, DoorIcon, Hanging, Roller, Stamp, Toran } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Castoro:ital@0;1&family=Italianno&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-parsi-chalk-locked'
const ordinal = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']

type Stage = 'closed' | 'rolling' | 'dressed' | 'leaving' | 'done'

// The roller crosses the step in three pushes; a stamp lands as the drum
// passes over it. Keep in step with @keyframes pc-roll in style.css.
const ROLL = 2.1
function landing(x: number, width: number) {
  const third = width / 3, part = Math.min(2.999, Math.max(0, x / third))
  const k = Math.floor(part)
  return (k * .75 + (part - k) * .6) * (ROLL / 2.1)
}

function useWidth() {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    let frame = 0
    const resize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setWidth(window.innerWidth)) }
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize) }
  }, [])
  return width
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const width = useWidth()
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const tile = width < 640 ? 96 : 112
  const count = Math.ceil(width / tile) + 1
  const offset = (width - count * tile) / 2
  const roller = width < 640 ? 120 : 150
  const opened = stage !== 'closed'
  const initials = names.filter(Boolean).map(name => name.charAt(0).toUpperCase())
  return <div className="pc-opening" data-stage={stage} onClick={() => (stage === 'rolling' || stage === 'dressed') && onContinue()}
    style={{ '--x1': width / 3 - roller / 2 + 'px', '--x2': width * 2 / 3 - roller / 2 + 'px', '--x3': width + 24 + 'px', '--tile': tile + 'px' } as CSSProperties}>
    <span className="pc-wash" aria-hidden="true" />
    <Hanging className="is-l" /><Hanging className="is-r" />
    <div className="pc-door">
      <Fanlight />
      <div className="pc-door-in">
        <div className="pc-door-before" aria-hidden={opened}>
          {greeting && <span className="pc-door-dear">Dear {greeting},</span>}
          <span className="pc-door-kicker">You are warmly invited</span>
          <span className="pc-door-mono"><Corners all /><Stamp motif="flower" /><span>{initials[0]}{initials[1] && <><em>&amp;</em>{initials[1]}</>}</span></span>
          <span className="pc-door-note">The doorstep is waiting for its chalk</span>
        </div>
        <div className="pc-door-after" aria-hidden={!opened}>
          {greeting && <span className="pc-door-dear">Dear {greeting},</span>}
          {title && <span className="pc-door-title">{title}</span>}
          <span className="pc-door-names">
            <span className="pc-door-name" ref={first}>{names[0]}</span>
            {names[1] && <><span className="pc-door-amp">&amp;</span><span className="pc-door-name" ref={second}>{names[1]}</span></>}
          </span>
          <span className="pc-door-date">{date}</span>
        </div>
      </div>
      <Toran className="pc-door-toran" />
    </div>
    <div className="pc-step">
      <span className="pc-step-chalk" style={{ left: offset + 'px' }}>
        <ChalkRow count={count} delay={i => .12 + landing(offset + (i + .5) * tile, width)} />
      </span>
      <button type="button" className="pc-roller" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
        aria-label={'Roll the chalk and open the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
        <Roller />
        <span className="pc-roller-label">{Icon.hand}Roll the chalk</span>
      </button>
      <p className="pc-hint" aria-live="polite">{opened ? 'Tap anywhere to step inside' : hint || 'Tap the roller to chalk the doorstep'}</p>
    </div>
  </div>
}

function Head({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="pc-head" data-reveal>
    <p className="pc-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
    <span className="pc-flourish" aria-hidden="true"><i /><Stamp motif="fish" /><i /></span>
  </header>
}

// A stone slab with chalk stamped on it. Tap it for a fresh pattern.
function Slab({ seed }: { seed: number }) {
  const [shift, setShift] = useState(seed)
  return <div className="pc-slab" data-reveal aria-hidden="true" onClick={() => setShift(s => s + 3)}>
    <ChalkRow key={shift} count={9} shift={shift} delay={i => .15 + i * .1} />
  </div>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="pc-section pc-countdown" aria-labelledby="pc-count">
    <Slab seed={0} />
    <Head kicker="The chalk is nearly dry" title="Not Long Now" id="pc-count" />
    <div className="pc-tins" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label]) => <div className="pc-tin" key={label}>
        <div className="pc-tin-lid"><strong>{String(value).padStart(2, '0')}</strong></div><span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Functions({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="pc-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="pc-day">
      <p className="pc-day-tag" data-reveal><span>Day {ordinal[d] ?? d + 1}</span>{dayLabel(dayEvents[0].startsAt, zone)}</p>
      <ol className="pc-cards">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="pc-card pc-fn" data-reveal>
            <Corners />
            <span className="pc-fn-icon"><EventArt icon={iconFor(event, style)} /></span>
            <div className="pc-fn-text">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="pc-fn-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="pc-fn-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="pc-fn-place">
                {Icon.pin}<span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
              </p>}
            </div>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function ParsiChalk({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'gara-pastel')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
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
  useLayoutEffect(() => {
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
    later(still ? 0 : 750, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 800, music.start)
  }
  const roll = () => {
    if (still) { finish(); return }
    go('rolling')
    later(2900, () => { if (stageRef.current === 'rolling') go('dressed') })
    later(7400, () => { if (stageRef.current === 'dressed') finish() })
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

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="pc-section pc-blessing" aria-label="Blessings">
      {content.symbols.length > 0 && <div className="pc-symbols" data-reveal>
        {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
      </div>}
      {content.invocation && <p className="pc-invocation" lang="hi" data-reveal>{content.invocation}</p>}
      {content.shloka && <p className="pc-shloka" lang="sa" data-reveal>{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {content.deity && <div className="pc-grace" data-reveal>
        {content.blessingIntro && <p className="pc-soft">{content.blessingIntro}</p>}
        <p className="pc-caps">{content.deity}</p>
      </div>}
      {content.elders && <div className="pc-grace" data-reveal>
        {content.eldersIntro && <p className="pc-soft">{content.eldersIntro}</p>}
        <p className="pc-elders">{content.elders}</p>
        {content.eldersNote && <p className="pc-note">{content.eldersNote}</p>}
      </div>}
      {greeting && <p className="pc-dear" data-reveal>Dear {greeting},</p>}
      {content.intro && <p className="pc-intro" data-reveal>{content.intro}</p>}
      {photo && <figure className="pc-photo" data-reveal>
        <Corners all />
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
    </section>,
    hero: () => <section className="pc-section pc-hero" aria-label={coupleTitle}>
      <div className="pc-panel" data-reveal>
        <GaraBand className="is-top" /><GaraBand className="is-bottom" />
        <Corners all />
        {content.title && <p className="pc-hero-title">{content.title}</p>}
        <h1 className="pc-names">
          <span className="pc-name" ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="pc-amp" aria-hidden="true">&amp;</span><span className="pc-sr"> and </span>
            <span className="pc-name" ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="pc-date">{longDate(page.date)}</p>
        <div className="pc-actions">
          {events.length > 0 && <button type="button" className="pc-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
          {rsvp && <a className="pc-button is-line" href="#rsvp" onClick={toRsvp}>{Icon.sparkle}Reply to Us</a>}
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="pc-section pc-couple" aria-labelledby="pc-couple">
      <Slab seed={2} />
      <Head kicker="Stepping over the threshold together" title="Hand in Hand" id="pc-couple" />
      <div className="pc-pair">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="pc-pair-and" aria-hidden="true" data-reveal>&amp;</p>}
          <article className="pc-card pc-person" data-reveal>
            <Corners />
            <p className="pc-kicker">{label}</p>
            {person.honorific && <p className="pc-honorific">{person.honorific}</p>}
            <h3>{person.name}</h3>
            {person.parents && <>
              <p className="pc-label">{person.parentLabel}</p>
              <p className="pc-parents">{person.parents}</p>
            </>}
          </article>
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="pc-section pc-events" aria-labelledby="pc-events">
      <Slab seed={4} />
      <Head kicker="A fresh pattern every morning" title="The Wedding Days" id="pc-events" />
      {sharedPlace && <p className="pc-allat" data-reveal>
        {Icon.pin}<span>Every celebration is at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Functions events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="pc-section pc-rsvp" id="rsvp" aria-labelledby="pc-rsvp">
      <div className="pc-card pc-sheet" data-reveal>
        <Corners all />
        <Head kicker="A place is set for you" title="Will You Be There?" id="pc-rsvp" />
        {content.rsvpBy && <p className="pc-lede">Kindly tell us by {longDate(content.rsvpBy)}</p>}
        <div className="pc-rsvp-body">{rsvp}</div>
      </div>
    </section>,
    family: () => content.families.map((family, i) => <section className="pc-section pc-family" key={i} aria-labelledby={'pc-family-' + i}>
      <Slab seed={1 + i * 2} />
      <Head kicker="Everyone at home sends love" title={family.heading || 'From Our Families'} id={'pc-family-' + i} />
      <div className="pc-family-cards">
        {family.cards.map((card, j) => <article className="pc-card pc-family-card" key={j} data-reveal>
          <Corners />
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="pc-family-line" key={k}>
            {line.relation && <p className="pc-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="pc-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="pc-section pc-venue" aria-labelledby="pc-venue">
      <Slab seed={5} />
      <Head kicker="Follow the chalk to our door" title={places.length > 1 ? 'Where to Find Us' : 'Where We Gather'} id="pc-venue" />
      <div className="pc-places">
        {places.map(place => <article className="pc-card pc-place" key={place.place} data-reveal>
          <Corners />
          <DoorIcon />
          <h3>{place.place}</h3>
          {place.address && <p className="pc-address">{place.address}</p>}
          {!singlePlace && mapLink(place) && <a className="pc-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </article>)}
      </div>
      <div className="pc-actions" data-reveal>
        {events.length > 0 && <button type="button" className="pc-button" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {singlePlace && mapLink(places[0]) && <a className="pc-button is-line" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
      {content.dressCode && <div className="pc-dress" data-reveal>
        <p className="pc-kicker">What to wear</p>
        <p>{content.dressCode}</p>
      </div>}
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="pc-section pc-contacts" aria-labelledby="pc-contacts">
      <Slab seed={6} />
      <Head kicker="Just give us a ring" title="Who to Call" id="pc-contacts" />
      <div className="pc-contact-list">
        {content.contacts.map(contact => <article className="pc-card pc-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="pc-label">{contact.role}</p>}
          <div className="pc-contact-actions">
            <a className="pc-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="pc-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="pc-section pc-closing" aria-label="Closing">
      {options.toran !== false && <Toran className="pc-closing-toran" />}
      {content.closing && <p className="pc-closing-line" data-reveal>{content.closing}</p>}
      <p className="pc-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
      <p className="pc-soft" data-reveal>The door will be open and the chalk still fresh. Do come.</p>
      {content.hosts && <div className="pc-hosts" data-reveal>
        {content.regardsIntro && <p className="pc-soft">{content.regardsIntro}</p>}
        <p className="pc-elders">{content.hosts}</p>
      </div>}
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className={'t-parsi-chalk' + (options.chalkDust === false ? ' is-dustless' : '')} data-palette={palette} data-stage={stage}>
    <ChalkDefs />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={roll} onContinue={finish} />}
    {preview && <p className="pc-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="pc-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {options.toran !== false && <Toran className="pc-top-toran" />}
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      <div className="pc-doorstep" aria-hidden="true" data-reveal><ChalkRow count={17} shift={1} delay={i => .1 + i * .07} /></div>
    </Container>

    {music.available && open && <button type="button" className={'pc-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
