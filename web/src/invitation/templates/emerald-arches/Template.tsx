import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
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
import { Arch, Backdrop, Defs, DefsId, Frieze, LanternArt, Lanterns, Lattice, Rule, Star, SymbolMark } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Prata&family=Cardo:ital,wght@0,400;0,700;1,400&family=Jost:wght@400;500;600&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-emerald-arches-locked'
const slats = 6

// Re-fits names once the web fonts arrive: the display face is wider than the
// fallback, so a fit made before it loads can still overflow.
function useFontsLoaded() {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const set = document.fonts
    if (!set) return
    const loaded = () => setCount(value => value + 1)
    set.addEventListener('loadingdone', loaded)
    set.ready.then(loaded).catch(() => undefined)
    return () => set.removeEventListener('loadingdone', loaded)
  }, [])
  return count
}

type Stage = 'closed' | 'lit' | 'parted' | 'leaving' | 'done'

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  const loaded = useFontsLoaded()
  useFitText(first, names[0] + '|' + loaded)
  useFitText(second, names[1] + '|' + loaded)
  const couple = names.filter(Boolean).join(' and ')
  return <div className="ea-opening" data-stage={stage} onClick={() => stage === 'parted' && onContinue()}>
    <div className="ea-op-back" aria-hidden="true"><span className="ea-op-light" /></div>
    <div className="ea-op-reveal">
      <Arch kind="grand" className="is-opening" lamp="lit">
        {greeting && <p className="ea-op-dear">Dear {greeting},</p>}
        <p className="ea-op-title">{title || 'Shubh Vivah'}</p>
        <p className="ea-op-names">
          <span ref={first}>{names[0]}</span>
          {names[1] && <><em>&amp;</em><span ref={second}>{names[1]}</span></>}
        </p>
        <Rule />
        <p className="ea-op-date">{date}</p>
      </Arch>
    </div>
    <div className="ea-op-screen" aria-hidden="true">
      {Array.from({ length: slats }, (_, i) => <span key={i} className="ea-slat"
        style={{ '--i': i, '--d': Math.abs(i - (slats - 1) / 2) } as CSSProperties}><Lattice /></span>)}
    </div>
    <button type="button" className="ea-op-lamp" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'parted') onContinue() }}
      aria-label={'Light the lantern and open the wedding invitation of ' + couple}>
      <span className="ea-op-chain" /><LanternArt />
    </button>
    <div className="ea-op-plaque" aria-live="polite">
      {greeting && stage === 'closed' && <p className="ea-op-plaque-dear">Dear {greeting},</p>}
      <p>{stage === 'parted' ? 'Tap anywhere to step inside' : stage === 'lit' ? 'The arches part…' : hint ||
        <>Light the lantern to open your invitation to {names[0]}{names[1] && <> &amp; {names[1]}</>}’s wedding</>}</p>
    </div>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="ea-head" data-reveal>
    {kicker && <p className="ea-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Rule />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="ea-section ea-countdown" aria-labelledby="ea-count">
    <Frieze className="is-band" />
    <p className="ea-kicker" id="ea-count" data-reveal>Until the lanterns are lit</p>
    <div className="ea-count" data-reveal role="timer" aria-live="off">
      {cells.map(([value, label]) => <div className="ea-count-cell" key={label}>
        <Star className="is-count"><strong>{String(value).padStart(2, '0')}</strong></Star>
        <span>{label}</span>
      </div>)}
    </div>
    <Frieze className="is-band" />
  </section>
}

function Person({ label, person, refit }: { label: string; person: InvitationPerson; refit: string }) {
  const name = useRef<HTMLHeadingElement>(null)
  useFitText(name, person.name + '|' + refit)
  // A very long full name that still overflows at the smallest fitted size
  // wraps onto two lines instead.
  useLayoutEffect(() => {
    const element = name.current
    if (!element?.parentElement) return
    element.classList.remove('is-wrap')
    if (element.scrollWidth > element.parentElement.clientWidth + 1) {
      element.style.fontSize = ''
      element.classList.add('is-wrap')
    }
  }, [person.name, refit])
  return <article className="ea-person" data-reveal>
    <p className="ea-label">{label}</p>
    {person.honorific && <p className="ea-honorific">{person.honorific}</p>}
    <div className="ea-person-name"><h3 ref={name}>{person.name}</h3></div>
    {person.parents && <>
      <p className="ea-label is-soft">{person.parentLabel}</p>
      <p className="ea-parents">{person.parents}</p>
    </>}
  </article>
}

function Arcade({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="ea-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="ea-day">
      <p className="ea-day-plaque" data-reveal><span className="ea-day-no">Day {d + 1}</span><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className="ea-arcade">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="ea-bay" data-reveal>
            <Arch kind="bay">
              <Star className="is-event"><EventArt icon={iconFor(event, style)} /></Star>
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="ea-bay-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="ea-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="ea-bay-place">
                <span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">{Icon.nav}Directions</a>}
              </p>}
            </Arch>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function EmeraldArches({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'emerald')
  const lanterns = options.lanterns !== false
  const names = coupleNames(content, page.design.heading || page.name)
  const defs = 'ea' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const fontsLoaded = useFontsLoaded()
  useReveal(root, open)
  useFitText(firstName, names[0] + '|' + fontsLoaded + open)
  useFitText(secondName, names[1] + '|' + fontsLoaded + open)

  const coupleTitle = names.filter(Boolean).join(' & ')
  useFitText(closingNames, coupleTitle + '|' + fontsLoaded + open)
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
    later(still ? 50 : 600, music.start)
  }
  const light = () => {
    if (still) { finish(); return }
    go('lit')
    later(2200, () => { if (stageRef.current === 'lit') go('parted') })
    later(7200, () => { if (stageRef.current === 'parted') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || greeting || coverPhotoSrc(page.design))
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const hang = (count: 1 | 3 = 3) => lanterns ? <Lanterns count={count} /> : <Rule className="is-gap" />

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="ea-section ea-blessing" aria-label="Blessings">
      <Arch className="is-blessing">
        {content.symbols.length > 0 && <div className="ea-symbols" data-reveal>
          {content.symbols.map((symbol, i) => <Star key={symbol} className={'is-symbol' + ((content.symbols.length === 3 ? i === 1 : i === 0) ? ' is-large' : '')}>
            <SymbolMark symbol={symbol} />
          </Star>)}
        </div>}
        {content.invocation && <p className="ea-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="ea-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {(content.deity || content.elders) && <Rule className="is-small" />}
        {content.deity && <div className="ea-blessed" data-reveal>
          {content.blessingIntro && <p className="ea-soft">{content.blessingIntro}</p>}
          <p className="ea-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="ea-blessed" data-reveal>
          {content.eldersIntro && <p className="ea-soft">{content.eldersIntro}</p>}
          <p className="ea-elders">{content.elders}</p>
          {content.eldersNote && <p className="ea-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="ea-photo" data-reveal>
          <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={{ ...coverPhotoStyle(page.design), clipPath: `url(#${defs}-clip)` }} />
        </figure>}
        {greeting && <p className="ea-greeting" data-reveal>Dear {greeting},</p>}
        {content.intro && <p className="ea-intro" data-reveal>{content.intro}</p>}
      </Arch>
    </section>,
    hero: () => <section className="ea-section ea-hero" aria-label={coupleTitle}>
      {hang(3)}
      <Arch kind="grand" lamp={lanterns ? 'reveal' : undefined}>
        {content.title && <p className="ea-hero-title" data-reveal>{content.title}</p>}
        <h1 className="ea-names" data-reveal>
          <span ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="ea-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
        </h1>
        <Rule />
        <p className="ea-date" data-reveal>{longDate(page.date)}</p>
        <div className="ea-actions" data-reveal>
          {events.length > 0 && <button type="button" className="ea-button" onClick={calendar}>{Icon.calendar}Save the evening</button>}
          {rsvp && <a className="ea-button is-line" href="#rsvp" onClick={toRsvp}>Kindly reply</a>}
        </div>
      </Arch>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="ea-section ea-couple" aria-labelledby="ea-couple">
      {hang(1)}
      <Arch>
        <Head kicker="Beneath one arch" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="ea-couple" />
        <div className={'ea-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person], i) => <Fragment key={label}>
            {i > 0 && <Star className="is-join"><span className="ea-join-amp">&amp;</span></Star>}
            <Person label={label} person={person} refit={fontsLoaded + String(open)} />
          </Fragment>)}
        </div>
      </Arch>
    </section>,
    events: () => events.length > 0 && <section className="ea-section ea-events" aria-labelledby="ea-events">
      {hang(3)}
      <Head kicker="Evenings to remember" title="The Gatherings" id="ea-events" />
      {sharedPlace && <a className="ea-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
        {Icon.pin}<span>Every gathering at <strong>{sharedPlace}</strong></span>
      </a>}
      <Arcade events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="ea-section ea-rsvp" id="rsvp" aria-labelledby="ea-rsvp">
      {hang(1)}
      <Arch>
        <Head kicker="Kindly reply" title="Shall we keep a seat for you?" id="ea-rsvp" />
        {content.rsvpBy && <p className="ea-soft ea-center" data-reveal>We would love to hear by {longDate(content.rsvpBy)}</p>}
        <div className="ea-rsvp-body" data-reveal>{rsvp}</div>
      </Arch>
    </section>,
    family: () => content.families.length > 0 && <section className="ea-section ea-families" aria-label="Families">
      {hang(3)}
      {content.families.map((family, i) => <Arch key={i}>
        <Head kicker="With warmth from" title={family.heading || 'Our Families'} id={'ea-family-' + i} />
        <div className="ea-family-list">
          {family.cards.map((card, j) => <article className="ea-family" key={j} data-reveal>
            {card.title && <h3>{card.title}</h3>}
            {card.lines.map((line, k) => <div className="ea-family-line" key={k}>
              {line.relation && <p className="ea-label">{line.relation}</p>}
              {lines(line.names).map(name => <p className="ea-name" key={name}>{name}</p>)}
            </div>)}
          </article>)}
        </div>
      </Arch>)}
    </section>,
    venue: () => (places.length > 0 || content.dressCode) && <section className="ea-section ea-venue" aria-labelledby="ea-venue">
      {hang(1)}
      <Arch>
        <Head kicker="Where the lamps will glow" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="ea-venue" />
        <div className="ea-places">
          {places.map(place => <div className="ea-place" key={place.place} data-reveal>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="ea-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="ea-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
        </div>
        {content.dressCode && <div className="ea-attire" data-reveal>
          <p className="ea-label">What to wear</p>
          <p>{content.dressCode}</p>
        </div>}
        <div className="ea-actions" data-reveal>
          {events.length > 0 && <button type="button" className="ea-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {sharedPlace && mapLink(events[0]) && <a className="ea-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </Arch>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="ea-section ea-contacts-section" aria-labelledby="ea-contacts">
      {hang(1)}
      <Arch>
        <Head kicker="For anything you need" title="Reach the Family" id="ea-contacts" />
        <ul className="ea-contacts">
          {content.contacts.map(contact => <li className="ea-contact" key={contact.name + contact.phone} data-reveal>
            <div>
              <h3>{contact.name}</h3>
              {contact.role && <p className="ea-label is-soft">{contact.role}</p>}
            </div>
            <div className="ea-contact-actions">
              <a className="ea-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="ea-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </Arch>
    </section>,
    closing: () => <section className="ea-section ea-closing" aria-label="Closing">
      {hang(3)}
      <Arch kind="grand" lamp={lanterns ? 'reveal' : undefined}>
        {content.closing && <p className="ea-closing-line" data-reveal>{content.closing}</p>}
        <p className="ea-soft" data-reveal>as we celebrate the wedding of</p>
        <p className="ea-closing-names" ref={closingNames} data-reveal>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        <Rule />
        {sharedPlace && <div className="ea-blessed" data-reveal>
          <p className="ea-closing-place">{sharedPlace}</p>
          {events[0].address && <p className="ea-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="ea-blessed" data-reveal>
          {content.regardsIntro && <p className="ea-soft">{content.regardsIntro}</p>}
          <p className="ea-hosts">{content.hosts}</p>
        </div>}
      </Arch>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <DefsId.Provider value={defs}>
    <div className="t-emerald-arches" ref={root} data-palette={palette} data-stage={stage}>
      <Defs id={defs} />
      <div className="ea-backdrop" aria-hidden="true"><Backdrop /></div>
      {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
        stage={stage} onOpen={light} onContinue={finish} />}
      {preview && <p className="ea-preview">Preview · This is how your guests will see the invitation</p>}
      <Container className="ea-main" aria-hidden={!open && stage !== 'leaving'}>
        <Frieze className="is-top" />
        {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
        <Frieze className="is-bottom" />
      </Container>

      {music.available && open && <button type="button" className={'ea-music' + (music.blocked ? ' is-pulse' : '')}
        aria-pressed={music.playing} onClick={music.toggle}>
        {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
      </button>}
    </div>
  </DefsId.Provider>
}
