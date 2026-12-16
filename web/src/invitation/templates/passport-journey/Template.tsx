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
import { Barcode, Crest, FlightArc, Plane, Rosette, StampGlyph, SymbolSeal } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Gloock&family=Oswald:wght@500;600&family=Albert+Sans:ital,wght@0,400;0,500;0,600;1,400&family=IBM+Plex+Mono:wght@400;500&family=Herr+Von+Muellerhoff&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-passport-journey-locked'

type Stage = 'closed' | 'opening' | 'revealed' | 'leaving' | 'done'
type Souvenir = { id: number; x: number; y: number; tilt: number; ink: number; shape: number }

// Bumps when a web font finishes loading, so fitted names are measured again
// in their real typeface.
function useFontTick() {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts
    const bump = () => setTick(t => t + 1)
    fonts?.addEventListener?.('loadingdone', bump)
    return () => fonts?.removeEventListener?.('loadingdone', bump)
  }, [])
  return '\u0000' + tick
}

const two = (n: number) => String(n).padStart(2, '0')
const tilts = [-5, 3.5, -2, 5.5, -4, 2.5]
const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]+/g, '<').replace(/^<+|<+$/g, '')

// The two machine-readable lines at the foot of an identity page, made from
// the couple's names, the date and the destination.
function mrz(names: [string, string], date: string, place: string) {
  const pad = (text: string) => (text + '<'.repeat(36)).slice(0, 36)
  return [
    pad('WED<' + [plain(names[0]) || 'GUEST', plain(names[1])].filter(Boolean).join('<<')),
    pad(date.replace(/-/g, '') + '<<' + (plain(place) || 'WITH<LOVE') + '<<'),
  ]
}

function IdentityPage({ names, title, date, place, photo, initials, refs, hero, children }: {
  names: [string, string]; title: string; date: string; place: string; photo?: string; initials: [string, string]
  refs: [React.RefObject<HTMLSpanElement | null>, React.RefObject<HTMLSpanElement | null>]; hero?: boolean; children?: ReactNode
}) {
  const [line1, line2] = mrz(names, date, place)
  const Names = hero ? 'h1' : 'span'
  const sign = useRef<HTMLSpanElement>(null)
  useFitText(sign, names.join('&') + useFontTick())
  return <span className={'pp-id' + (hero ? ' is-hero' : '')}>
    <Rosette className="is-id" />
    <span className="pp-id-strip"><span>Wedding Passport</span><span>Identity page</span></span>
    <span className="pp-id-body">
      <span className="pp-id-photo">
        {photo ? <img src={photo} alt="" /> : <span className="pp-id-mono" aria-hidden="true">
          <Rosette className="is-mono" /><span>{initials[0]}<i>&amp;</i>{initials[1]}</span>
        </span>}
      </span>
      <span className="pp-id-fields">
        <span className="pp-field"><span className="pp-field-label">Holders</span>
          <Names className="pp-id-names">
            <span className="pp-id-name" ref={refs[0]}>{names[0]}</span>
            {names[1] && <><span className="pp-sr"> and </span><span className="pp-id-name" ref={refs[1]}><i aria-hidden="true">&amp; </i>{names[1]}</span></>}
          </Names>
        </span>
        {title && <span className="pp-field"><span className="pp-field-label">Occasion</span><span className="pp-field-value">{title}</span></span>}
        <span className="pp-field"><span className="pp-field-label">Date of journey</span><span className="pp-field-value">{longDate(date)}</span></span>
        {place && <span className="pp-field"><span className="pp-field-label">Destination</span><span className="pp-field-value">{place}</span></span>}
      </span>
    </span>
    <span className="pp-id-sign"><span className="pp-signature-box"><span className="pp-signature" aria-hidden="true" ref={sign}>{names.filter(Boolean).join(' & ')}</span></span><span className="pp-field-label">Signature of holders</span></span>
    {children}
    <span className="pp-mrz" aria-hidden="true"><span>{line1}</span><span>{line2}</span></span>
  </span>
}

function Opening({ names, initials, title, date, place, photo, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; initials: [string, string]; title: string; date: string; place: string; photo?: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  const tick = useFontTick()
  useFitText(first, names[0] + tick)
  useFitText(second, names[1] + tick)
  const shown = stage === 'revealed' || stage === 'leaving'
  return <div className="pp-opening" data-stage={stage} onClick={() => stage === 'revealed' && onContinue()}>
    <div className="pp-desk-light" aria-hidden="true" />
    <div className="pp-stage">
      <button type="button" className="pp-booklet" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'revealed') onContinue() }}
        aria-label={'Open the wedding passport of ' + names.filter(Boolean).join(' and ')}>
        <span className="pp-booklet-pages" aria-hidden={!shown}>
          <IdentityPage names={names} title={title} date={date} place={place} photo={photo} initials={initials} refs={[first, second]}>
            <span className="pp-entry" aria-hidden="true">
              <span className="pp-entry-top">Admitted</span>
              <span className="pp-entry-mid">with love</span>
              <span className="pp-entry-date">{longDate(date)}</span>
            </span>
          </IdentityPage>
          <span className="pp-leaf is-3" /><span className="pp-leaf is-2" /><span className="pp-leaf is-1" />
        </span>
        <span className="pp-cover">
          <span className="pp-cover-front">
            <span className="pp-cover-title">Wedding<br />Passport</span>
            <span className="pp-cover-crest"><Crest /><span className="pp-cover-initials">{initials[0]}<i>&amp;</i>{initials[1]}</span></span>
            <span className="pp-cover-names">{names.filter(Boolean).join(' & ')}</span>
            {greeting && <span className="pp-cover-dear">Dear {greeting},</span>}
            <span className="pp-cover-valid">Valid for one celebration</span>
          </span>
          <span className="pp-cover-back">
            <span className="pp-request-title">A request</span>
            <span className="pp-request">The families of the holders warmly request that the bearer be welcomed at every celebration, fed generously, and given every assistance on the dance floor.</span>
          </span>
        </span>
      </button>
    </div>
    <p className="pp-hint" aria-live="polite">{shown ? 'Tap anywhere to begin the journey' : hint || 'Tap the passport to open your invitation'}</p>
  </div>
}

function Page({ label, className, labelledby, ariaLabel, id, children }: {
  label: string; className?: string; labelledby?: string; ariaLabel?: string; id?: string; children: ReactNode
}) {
  return <section className={'pp-page ' + (className ?? '')} id={id} aria-labelledby={labelledby} aria-label={ariaLabel}>
    <FlightArc />
    <div className="pp-sheet">
      <div className="pp-strip" aria-hidden="true"><span>Wedding Passport</span><span>{label}</span></div>
      {children}
      <span className="pp-folio" aria-hidden="true" />
    </div>
  </section>
}

function Head({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="pp-head" data-reveal>
    <p className="pp-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
    <span className="pp-wave" aria-hidden="true" />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <Page label="Departures" className="pp-countdown" labelledby="pp-count">
    <p className="pp-kicker" id="pp-count" data-reveal><Plane />Boarding begins in</p>
    <div className="pp-cells" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label]) => <div className="pp-cell" key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div>
  </Page>
}

function Traveller({ label, number, person }: { label: string; number: number; person: InvitationPerson }) {
  const name = useRef<HTMLSpanElement>(null)
  useFitText(name, person.name + useFontTick())
  const short = person.shortName || person.name.split(/\s+/)[0]
  return <article className="pp-traveller" data-reveal>
    <p className="pp-traveller-top"><span>Traveller {two(number)}</span><span>{label}</span></p>
    {person.honorific && <p className="pp-honorific">{person.honorific}</p>}
    <h3><span ref={name}>{person.name}</span></h3>
    {person.parents && <div className="pp-traveller-parents">
      <p className="pp-field-label">{person.parentLabel}</p>
      <p>{person.parents}</p>
    </div>}
    <p className="pp-traveller-sign"><span className="pp-signature" aria-hidden="true">{short}</span><span className="pp-field-label">Signature</span></p>
  </article>
}

function Stamps({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="pp-days">
    {[...days.values()].map((dayEvents, day) => <li key={dayEvents[0].id} className="pp-day">
      <p className="pp-day-head" data-reveal><span>Day {day + 1}</span>{dayLabel(dayEvents[0].startsAt, zone)}</p>
      <ol className="pp-stamps">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const n = number++
          return <li key={event.id} className={'pp-stamp is-shape-' + (n % 3)} data-reveal
            style={{ '--ink': `var(--pp-ink-${n % 4 + 1})`, '--tilt': tilts[n % tilts.length] + 'deg' } as CSSProperties}>
            <div className="pp-stamp-ink">
              <span className="pp-stamp-top">Entry · No. {two(n + 1)}</span>
              <StampGlyph icon={iconFor(event, style)} />
              <h3 className="pp-stamp-name">{event.name}</h3>
              <span className="pp-stamp-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</span>
            </div>
            {(style?.subtitle || (!sharedPlace && event.place)) && <div className="pp-stamp-notes">
              {style?.subtitle && <p className="pp-stamp-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              {!sharedPlace && event.place && <p className="pp-stamp-place">
                {Icon.pin}<span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
              </p>}
            </div>}
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function PassportJourney({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'navy')
  const names = coupleNames(content, page.design.heading || page.name)
  const initials: [string, string] = [names[0].charAt(0).toUpperCase(), (names[1] || names[0]).charAt(0).toUpperCase()]
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [souvenirs, setSouvenirs] = useState<Souvenir[]>([])
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  const tick = useFontTick()
  useFitText(firstName, names[0] + tick)
  useFitText(secondName, names[1] + tick)
  const closeFirst = useRef<HTMLSpanElement>(null)
  const closeSecond = useRef<HTMLSpanElement>(null)
  useFitText(closeFirst, names[0] + tick)
  useFitText(closeSecond, names[1] + tick)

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
    later(still ? 0 : 700, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 800, music.start)
  }
  const openPassport = () => {
    if (still) { finish(); return }
    go('opening')
    later(2200, () => { if (stageRef.current === 'opening') go('revealed') })
    later(7200, () => { if (stageRef.current === 'revealed') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const destination = sharedPlace || (places.length === 1 ? places[0].place : '')
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['Bride', content.bride], ['Groom', content.groom]] : [['Groom', content.groom], ['Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || coverPhotoSrc(page.design) || greeting)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const stampPassport = () => setSouvenirs(current => {
    const n = current.length ? current[current.length - 1].id + 1 : 1
    return [...current.slice(-5), { id: n, x: (n * .618 + Math.random() * .12) % 1, y: (n * .382 + .1 + Math.random() * .15) % 1, tilt: Math.random() * 24 - 12, ink: n % 4 + 1, shape: n % 2 }]
  })
  const firstTime = events.length ? (content.events[events[0].id]?.timeLabel || timeLabel(events[0].startsAt, page.timeZone)) : ''

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <Page label="Blessings" className="pp-blessing" ariaLabel="Blessings">
      {content.symbols.length > 0 && <div className="pp-seals" data-reveal>
        {content.symbols.map((symbol, i) => <SymbolSeal key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
      </div>}
      {content.invocation && <p className="pp-invocation" lang="hi" data-reveal>{content.invocation}</p>}
      {content.shloka && <p className="pp-shloka" lang="sa" data-reveal>{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {content.deity && <div className="pp-grace" data-reveal>
        {content.blessingIntro && <p className="pp-italic">{content.blessingIntro}</p>}
        <p className="pp-caps">{content.deity}</p>
      </div>}
      {content.elders && <div className="pp-grace" data-reveal>
        {content.eldersIntro && <p className="pp-italic">{content.eldersIntro}</p>}
        <p className="pp-elders">{content.elders}</p>
        {content.eldersNote && <p className="pp-note">{content.eldersNote}</p>}
      </div>}
      {(greeting || content.intro) && <span className="pp-wave" aria-hidden="true" />}
      {greeting && <p className="pp-dear" data-reveal>Dear {greeting},</p>}
      {content.intro && <p className="pp-intro" data-reveal>{content.intro}</p>}
      {coverPhotoSrc(page.design) && <figure className="pp-photo" data-reveal>
        <span className="pp-photo-print"><img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
        <span className="pp-photo-clip" aria-hidden="true" />
      </figure>}
    </Page>,
    hero: () => <section className="pp-hero" aria-label={coupleTitle}>
      <div className="pp-hero-book" data-reveal>
        <IdentityPage names={names} title={content.title} date={page.date} place={destination} initials={initials} refs={[firstName, secondName]} hero>
          <span className="pp-entry is-hero" aria-hidden="true">
            <span className="pp-entry-top">Admitted</span>
            <span className="pp-entry-mid">with love</span>
            <span className="pp-entry-date">{longDate(page.date)}</span>
          </span>
        </IdentityPage>
      </div>
      <div className="pp-actions" data-reveal>
        {events.length > 0 && <button type="button" className="pp-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
        {rsvp && <a className="pp-button is-line" href="#rsvp" onClick={toRsvp}>Reply to us</a>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <Page label="Travellers" labelledby="pp-couple">
      <Head kicker="Travelling together" title={shownPeople.length === 2 ? 'The Travellers' : 'The ' + shownPeople[0][0]} id="pp-couple" />
      <div className="pp-travellers">
        {shownPeople.map(([label, person], i) => <Traveller key={label} label={label} number={i + 1} person={person} />)}
      </div>
    </Page>,
    events: () => events.length > 0 && <Page label="Visas" labelledby="pp-events">
      <Head kicker="A stamp for every celebration" title="Entry Stamps" id="pp-events" />
      {sharedPlace && <p className="pp-port" data-reveal>
        <span className="pp-field-label">Port of entry</span>
        <strong>{sharedPlace}</strong>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
      </p>}
      <Stamps events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </Page>,
    rsvp: () => rsvp && <Page label="Arrival card" className="pp-rsvp" id="rsvp" labelledby="pp-rsvp">
      <Head kicker="Kindly declare" title="Will You Join the Journey?" id="pp-rsvp" />
      {content.rsvpBy && <p className="pp-lede" data-reveal>Please tell us by {longDate(content.rsvpBy)}</p>}
      <div className="pp-rsvp-body" data-reveal>{rsvp}</div>
    </Page>,
    family: () => content.families.map((family, i) => <Page label="Endorsements" key={i} labelledby={'pp-family-' + i}>
      <Head kicker="Endorsed with love by" title={family.heading || 'The Family'} id={'pp-family-' + i} />
      <div className="pp-notes">
        {family.cards.map((card, j) => <article className="pp-endorse" key={j} data-reveal>
          <span className="pp-endorse-no" aria-hidden="true">{two(j + 1)}</span>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="pp-endorse-line" key={k}>
            {line.relation && <p className="pp-field-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="pp-endorse-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </Page>),
    venue: () => (places.length > 0 || content.dressCode) && <Page label="Boarding pass" labelledby="pp-venue">
      <Head kicker="Your destination" title={destination || (places.length ? 'The Venues' : 'What to Wear')} id="pp-venue" />
      <div className="pp-pass" data-reveal>
        <div className="pp-pass-main">
          <p className="pp-pass-band"><Plane />Boarding pass<span>Admit all</span></p>
          {places.length > 0 && <div className="pp-pass-route">
            <div><p className="pp-field-label">From</p><p className="pp-pass-city">Wherever you are</p></div>
            <span className="pp-pass-dash" aria-hidden="true"><Plane /></span>
            <div><p className="pp-field-label">To</p><p className="pp-pass-city">{destination || places.length + ' venues'}</p></div>
          </div>}
          <div className="pp-pass-places">
            {places.map(place => <div className="pp-pass-place" key={place.place}>
              {!destination && <p className="pp-pass-name">{place.place}</p>}
              {place.address && <p>{place.address}</p>}
              {!sharedPlace && places.length > 1 && mapLink(place) && <a className="pp-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
            </div>)}
          </div>
          <div className="pp-pass-grid">
            <div><p className="pp-field-label">Date</p><p>{longDate(page.date)}</p></div>
            {firstTime && <div><p className="pp-field-label">Gates open</p><p>{firstTime}</p></div>}
            <div><p className="pp-field-label">Seat</p><p>With the family</p></div>
            {content.dressCode && <div className="is-wide"><p className="pp-field-label">Dress code</p><p>{content.dressCode}</p></div>}
          </div>
        </div>
        <div className="pp-pass-stub" aria-hidden="true">
          <p className="pp-field-label">Passenger</p>
          <p className="pp-pass-guest">{greeting || 'Our guest'}</p>
          <Barcode seed={coupleTitle + page.date} />
          <p className="pp-pass-code">{initials.join('')}{page.date.replace(/-/g, '').slice(2)}</p>
        </div>
      </div>
      <div className="pp-actions" data-reveal>
        {events.length > 0 && <button type="button" className="pp-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {destination && mapLink(places[0]) && <a className="pp-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
    </Page>,
    contacts: () => content.contacts.length > 0 && <Page label="Help desk" labelledby="pp-contacts">
      <Head kicker="Need a hand on the way?" title="Ask the Family" id="pp-contacts" />
      <div className="pp-contacts">
        {content.contacts.map(contact => <article className="pp-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="pp-field-label">{contact.role}</p>}
          <div className="pp-contact-actions">
            <a className="pp-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="pp-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </Page>,
    closing: () => <section className="pp-closing" aria-label="Closing">
      <span className="pp-closing-crest" data-reveal aria-hidden="true"><Crest /><span className="pp-cover-initials">{initials[0]}<i>&amp;</i>{initials[1]}</span></span>
      {content.closing && <p className="pp-closing-line" data-reveal>{content.closing}</p>}
      <p className="pp-closing-names" data-reveal><span ref={closeFirst}>{names[0]}</span>{names[1] && <><i>&amp;</i><span ref={closeSecond}>{names[1]}</span></>}</p>
      {content.hosts && <div className="pp-hosts" data-reveal>
        {content.regardsIntro && <p className="pp-italic">{content.regardsIntro}</p>}
        <p className="pp-hosts-names">{content.hosts}</p>
      </div>}
      {options.souvenirStamp !== false && <div className="pp-souvenir" data-reveal>
        <div className={'pp-tray' + (souvenirs.length ? ' has-stamps' : '')} aria-hidden="true">
          {souvenirs.map(stamp => <span key={stamp.id} className={'pp-souvenir-stamp is-shape-' + stamp.shape} style={{
            left: `calc((100% - 9.4rem) * ${stamp.x})`, top: `calc((100% - 7.8rem) * ${stamp.y})`, '--tilt': stamp.tilt + 'deg', '--ink': `var(--pp-ink-${stamp.ink})`,
          } as CSSProperties}>
            <span>See you there</span><b>{initials[0]} &amp; {initials[1]}</b><span>{longDate(page.date)}</span>
          </span>)}
        </div>
        <button type="button" className="pp-button is-foil" onClick={stampPassport}>{Icon.sparkle}Stamp my passport</button>
      </div>}
      <p className="pp-closing-valid" data-reveal><span>Valid for one celebration</span><span>Hugs are non-transferable</span></p>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-passport-journey" data-palette={palette} data-stage={stage} data-flight={options.flightPath === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} initials={initials} title={content.title} date={page.date} place={destination}
      photo={coverPhotoSrc(page.design)} greeting={greeting} hint={String(options.coverLine ?? '')} stage={stage} onOpen={openPassport} onContinue={finish} />}
    {preview && <p className="pp-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="pp-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'pp-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
