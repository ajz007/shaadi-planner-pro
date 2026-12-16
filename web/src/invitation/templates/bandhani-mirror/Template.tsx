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
import { Abhla, Bunting, ClothArt, Dandiya, DotDiamond, Knot, Leheriya, MedallionRing, Mirror, Roundel, SymbolMark, ringMirrors } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Yatra+One&family=Hind+Vadodara:wght@400;500;600;700&family=Kalam:wght@400&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-bandhani-mirror-locked'

type Stage = 'closed' | 'unfolding' | 'open' | 'leaving' | 'done'
// Swatches cycle through the dyed fabrics; 'l' is a leheriya swatch.
const fabrics = ['0', 'l', '2', '1', '3'] as const
const tilts = [-.8, .7, -.4, .9, -.6]

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  return <div className="bm-opening" data-stage={stage} onClick={() => stage === 'open' && onContinue()}>
    <Bunting className="is-opening" />
    <div className="bm-op-top">
      {greeting && <p className="bm-op-dear">Dear {greeting},</p>}
      <p className="bm-op-title">{title || 'Shubh Vivah'}</p>
    </div>
    <button type="button" className="bm-op-cloth" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'open') onContinue() }}
      aria-label={'Untie the knot and unfold the wedding invitation of ' + couple}>
      <span className="bm-op-shadow" />
      <span className="bm-fold">
        <span className="bm-pane is-tl"><span className="bm-face at-tl"><ClothArt /></span></span>
        <span className="bm-pane is-bl">
          <span className="bm-face at-bl"><ClothArt /></span>
          <span className="bm-face is-back is-x at-tl"><ClothArt /></span>
        </span>
        <span className="bm-right">
          <span className="bm-pane is-tr">
            <span className="bm-face at-tr"><ClothArt /></span>
            <span className="bm-face is-back is-y at-tl"><ClothArt /></span>
          </span>
          <span className="bm-pane is-br">
            <span className="bm-face at-br"><ClothArt /></span>
            <span className="bm-face is-back is-x at-tr"><ClothArt /></span>
          </span>
        </span>
      </span>
      <span className="bm-op-face">
        <span className="bm-op-names">
          <span ref={first}>{names[0]}</span>
          {names[1] && <><em>&amp;</em><span ref={second}>{names[1]}</span></>}
        </span>
        <span className="bm-op-date">{date}</span>
      </span>
      <span className="bm-op-knot"><Knot /></span>
    </button>
    <p className="bm-op-hint" aria-live="polite">{stage === 'open' ? 'Tap anywhere to step inside' : stage === 'unfolding' ? 'Unfolding with love…' : hint ||
      <>Tap the knot to unfold your invitation to {names[0]}{names[1] && <> &amp; {names[1]}</>}’s wedding</>}</p>
  </div>
}

function Head({ kicker, title, id, light }: { kicker?: string; title: string; id: string; light?: boolean }) {
  return <header className={'bm-head' + (light ? ' is-light' : '')} data-reveal>
    <Abhla />
    {kicker && <p className="bm-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="bm-dots" aria-hidden="true"><i /><i /><i /><i /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="bm-section bm-countdown bm-dyed" data-fabric="1" aria-labelledby="bm-count">
    <Leheriya className="is-edge" />
    <div className="bm-count-body">
      <p className="bm-count-kicker" id="bm-count" data-reveal><span>Until the colours fly</span></p>
      <div className="bm-count" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label]) => <div className="bm-count-cell" key={label}>
          <Roundel className="is-count"><strong>{String(value).padStart(2, '0')}</strong></Roundel>
          <span className="bm-count-label">{label}</span>
        </div>)}
      </div>
    </div>
    <Leheriya className="is-edge" />
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="bm-frame bm-person" data-reveal>
    <p className="bm-tag">{label}</p>
    {person.honorific && <p className="bm-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <>
      <span className="bm-stitch" aria-hidden="true" />
      <p className="bm-label">{person.parentLabel}</p>
      <p className="bm-parents">{person.parents}</p>
    </>}
  </article>
}

function Swatches({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let count = 0
  return <ol className="bm-days">
    {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="bm-day">
      <p className="bm-day-label" data-reveal><span className="bm-day-pin" aria-hidden="true" />{dayLabel(dayEvents[0].startsAt, zone)}</p>
      <ol className={'bm-swatches' + (dayEvents.length === 1 ? ' is-single' : '')}>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const n = count++
          const fabric = fabrics[n % fabrics.length]
          return <li key={event.id} className="bm-swatch" data-reveal style={{ '--tilt': tilts[n % tilts.length] + 'deg' } as CSSProperties}>
            <div className={'bm-swatch-cloth' + (fabric === 'l' ? '' : ' bm-dyed')} data-fabric={fabric}>
              {fabric === 'l' && <Leheriya className="is-fill" />}
              <Roundel className="is-event"><EventArt icon={iconFor(event, style)} /></Roundel>
              <span className="bm-swatch-no">No. {String(n + 1).padStart(2, '0')}</span>
            </div>
            <div className="bm-swatch-body">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="bm-swatch-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="bm-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="bm-swatch-place">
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
  return <>{content.families.map((family, i) => <section className="bm-section bm-families" key={i} aria-labelledby={'bm-family-' + i}>
    <Head kicker="Woven into this day" title={family.heading || 'Our Families'} id={'bm-family-' + i} />
    <div className={'bm-family-grid' + (family.cards.length === 1 ? ' is-single' : '')}>
      {family.cards.map((card, j) => <article className="bm-frame bm-family" key={j} data-reveal>
        {card.title && <h3>{card.title}</h3>}
        {card.lines.map((line, k) => <div className="bm-family-line" key={k}>
          {line.relation && <p className="bm-label">{line.relation}</p>}
          {lines(line.names).map(name => <p className="bm-name" key={name}>{name}</p>)}
        </div>)}
      </article>)}
    </div>
  </section>)}</>
}

// Each mirror's glint follows its height on screen, so the light sweeps
// across the mirrors as the guest scrolls.
function useGlints(root: RefObject<HTMLElement | null>, active: boolean, refresh: unknown) {
  useEffect(() => {
    const element = root.current
    if (!element || !active || reducedMotion()) return
    const mirrors = [...element.querySelectorAll<HTMLElement>('[data-glint]')]
    let frame = 0
    const update = () => {
      frame = 0
      const height = window.innerHeight
      for (const mirror of mirrors) {
        const box = mirror.getBoundingClientRect()
        if (box.bottom < -40 || box.top > height + 40) continue
        mirror.style.setProperty('--g', ((box.top + box.height / 2) / height).toFixed(3))
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [root, active, refresh])
}

export default function BandhaniMirror({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'leheriya')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  useGlints(root, open && options.mirrorGlint !== false, invitation)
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
    later(still ? 0 : 950, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 650, music.start)
  }
  const unfold = () => {
    if (still) { finish(); return }
    go('unfolding')
    later(2250, () => { if (stageRef.current === 'unfolding') go('open') })
    later(7300, () => { if (stageRef.current === 'open') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || coverPhotoSrc(page.design))
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const corners = <>{['is-tl', 'is-tr', 'is-bl', 'is-br'].map(corner => <DotDiamond key={corner} className={'bm-corner ' + corner} />)}</>

  const render: Record<SectionKey, () => ReactNode> = {
    hero: () => <section className="bm-section bm-hero bm-dyed" data-fabric="0" aria-label={coupleTitle}>
      <Bunting className="is-hero" count={17} />
      {corners}
      <div className="bm-hero-body">
        {greeting && <p className="bm-hero-dear" data-reveal>Dear {greeting},</p>}
        <div className="bm-medallion" data-reveal>
          <MedallionRing />
          {ringMirrors.map(([x, y], i) => <Mirror key={i} className="is-ring" style={{ left: 50 + x + '%', top: 50 + y + '%' }} />)}
          <div className="bm-medallion-face">
            {content.title && <p className="bm-hero-title">{content.title}</p>}
            <h1 className="bm-names">
              <span ref={firstName}>{names[0]}</span>
              {names[1] && <><span className="bm-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
            </h1>
            <p className="bm-date">{longDate(page.date)}</p>
          </div>
        </div>
        <div className="bm-actions" data-reveal>
          {events.length > 0 && <button type="button" className="bm-button is-bright" onClick={calendar}>{Icon.calendar}Keep the date</button>}
          {rsvp && <a className="bm-button is-light" href="#rsvp" onClick={toRsvp}>Reply with love</a>}
        </div>
      </div>
      <Leheriya className="is-edge" />
    </section>,
    blessing: () => hasBlessing && <section className="bm-section bm-blessing" aria-label="Blessings">
      {content.symbols.length > 0 && <div className="bm-symbols" data-reveal>
        {content.symbols.map((symbol, i) => <Roundel key={symbol} className={'is-symbol' + ((content.symbols.length === 3 ? i === 1 : i === 0) ? ' is-large' : '')}>
          <SymbolMark symbol={symbol} />
        </Roundel>)}
      </div>}
      {content.invocation && <p className="bm-invocation" data-reveal lang="hi">{content.invocation}</p>}
      {content.shloka && <p className="bm-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {(content.deity || content.elders) && <span className="bm-dots is-wide" aria-hidden="true"><i /><i /><i /><i /><i /></span>}
      {content.deity && <div className="bm-blessed" data-reveal>
        {content.blessingIntro && <p className="bm-soft">{content.blessingIntro}</p>}
        <p className="bm-deity">{content.deity}</p>
      </div>}
      {content.elders && <div className="bm-blessed" data-reveal>
        {content.eldersIntro && <p className="bm-soft">{content.eldersIntro}</p>}
        <p className="bm-elders">{content.elders}</p>
        {content.eldersNote && <p className="bm-note">{content.eldersNote}</p>}
      </div>}
      {coverPhotoSrc(page.design) && <figure className="bm-photo" data-reveal>
        <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        {['is-tl', 'is-tr', 'is-bl', 'is-br'].map(corner => <Mirror key={corner} className={'is-corner ' + corner} />)}
      </figure>}
      {content.intro && <p className="bm-intro" data-reveal>{content.intro}</p>}
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="bm-section bm-couple" aria-labelledby="bm-couple">
      <Head kicker="Two threads, one knot" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="bm-couple" />
      <div className={'bm-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <span className="bm-pair-sticks" aria-hidden="true"><Dandiya /></span>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="bm-section bm-events" aria-labelledby="bm-events">
      <Head kicker="A swatch for every function" title="The Celebrations" id="bm-events" />
      {sharedPlace && <a className="bm-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
        {Icon.pin}<span>Every function at <strong>{sharedPlace}</strong></span>
      </a>}
      <Swatches events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="bm-section bm-rsvp" id="rsvp" aria-labelledby="bm-rsvp">
      <Head kicker="Save us a twirl" title="Will you join the circle?" id="bm-rsvp" />
      {content.rsvpBy && <p className="bm-soft bm-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="bm-frame bm-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="bm-section bm-venue" aria-labelledby="bm-venue">
      <Head kicker="Where the lights are strung" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="bm-venue" />
      <div className="bm-venue-card" data-reveal>
        <Leheriya className="is-strip" />
        <div className="bm-venue-body">
          {places.map(place => <div className="bm-place" key={place.place}>
            <span className="bm-pin" aria-hidden="true">{Icon.pin}</span>
            <div>
              {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
              {place.address && <p className="bm-address">{place.address}</p>}
              {!sharedPlace && mapLink(place) && <a className="bm-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
            </div>
          </div>)}
          {content.dressCode && <div className="bm-attire">
            <p className="bm-label">What to wear</p>
            <p>{content.dressCode}</p>
          </div>}
          <div className="bm-actions">
            {events.length > 0 && <button type="button" className="bm-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="bm-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="bm-section bm-contacts-section" aria-labelledby="bm-contacts">
      <Head kicker="Rides, directions, anything at all" title="Ring the Family" id="bm-contacts" />
      <ul className={'bm-contacts' + (content.contacts.length === 1 ? ' is-single' : '')}>
        {content.contacts.map(contact => <li className="bm-contact" key={contact.name + contact.phone} data-reveal>
          <div className="bm-contact-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="bm-label">{contact.role}</p>}
          </div>
          <div className="bm-contact-actions">
            <a className="bm-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="bm-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </section>,
    closing: () => <section className="bm-section bm-closing bm-dyed" data-fabric="3" aria-label="Closing">
      <Leheriya className="is-edge" />
      {corners}
      <div className="bm-closing-body">
        <div className="bm-frame bm-closing-card" data-reveal>
          <Abhla className="is-closing" />
          {content.closing && <p className="bm-closing-line">{content.closing}</p>}
          <p className="bm-soft">Come, dance with us at the wedding of</p>
          <p className="bm-closing-names" ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
          {sharedPlace && <div className="bm-blessed">
            <p className="bm-closing-place">{sharedPlace}</p>
            {events[0].address && <p className="bm-note">{events[0].address}</p>}
          </div>}
          {content.hosts && <div className="bm-blessed">
            {content.regardsIntro && <p className="bm-soft">{content.regardsIntro}</p>}
            <p className="bm-hosts">{content.hosts}</p>
          </div>}
          <Dandiya className="is-closing" />
        </div>
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-bandhani-mirror" ref={root} data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={unfold} onContinue={finish} />}
    {preview && <p className="bm-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="bm-main" aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'bm-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
