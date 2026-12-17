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
import { Footprint, Gull, Lighthouse, Palm, Postmark, SandDollar, Shell, ShellRule, Shoreline, Stamp, Starfish, Steps, WaveTile } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Allura&family=DM+Serif+Display:ital@0;1&family=Quicksand:wght@500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-seaside-vows-locked'

type Stage = 'closed' | 'tide' | 'written' | 'leaving' | 'done'

// Sun glitter on the hero sea: left %, top %, width px, twinkle delay.
const glitter: [number, number, number, number][] = [
  [48, 8, 46, 0], [42, 20, 30, -1.2], [55, 26, 38, -2.1], [46, 38, 54, -.6], [38, 52, 24, -1.7], [57, 50, 30, -2.6], [50, 66, 40, -.3],
  [30, 30, 18, -1.4], [68, 34, 20, -2.3], [62, 72, 22, -1.1], [35, 76, 26, -2.8],
]
// The rhythm the stepping stones sway to across the shore.
const sway = [0, 1, 2, 1]

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  return <div className="sv-opening" data-stage={stage} onClick={() => stage === 'written' && onContinue()}>
    <div className="sv-opening-sand" aria-hidden="true" />
    <div className="sv-opening-wet" aria-hidden="true" />
    <div className="sv-opening-trail" aria-hidden="true">
      <Steps className="is-a" count={7} /><Steps className="is-b" count={7} />
    </div>
    <Starfish className="sv-opening-star" />
    <Shell className="sv-opening-pebble" />

    <div className="sv-writing">
      {greeting && <p className="sv-writing-dear">Dear {greeting},</p>}
      {title && <p className="sv-writing-title">{title}</p>}
      <p className="sv-writing-names" aria-label={couple}>
        <span ref={first}>{names[0]}</span>
        {names[1] && <><em aria-hidden="true">&amp;</em><span ref={second}>{names[1]}</span></>}
      </p>
      <svg className="sv-writing-heart" viewBox="0 0 200 40" aria-hidden="true" focusable="false">
        <path d="M6 22C40 30 70 12 100 22C130 32 160 14 194 22" />
      </svg>
      <p className="sv-writing-date">{date}</p>
    </div>

    <div className="sv-opening-call">
      {greeting && <p className="sv-opening-dear">Dear {greeting},</p>}
      <button type="button" className="sv-opening-shell" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
        aria-label={'Call in the tide and open the wedding invitation of ' + couple}>
        <span className="sv-opening-glow" aria-hidden="true" />
        <Shell />
      </button>
    </div>

    <div className="sv-opening-sea" aria-hidden="true">
      <div className="sv-lap is-back"><WaveTile /><WaveTile /></div>
      <div className="sv-lap is-front"><WaveTile /><WaveTile /></div>
    </div>
    <div className="sv-tide" aria-hidden="true">
      <div className="sv-tide-water is-lace"><WaveTile /><WaveTile /></div>
      <div className="sv-tide-water is-body"><WaveTile /><WaveTile /></div>
    </div>

    <p className="sv-opening-hint" aria-live="polite">
      {stage === 'written' ? 'Tap anywhere to walk down to the shore'
        : stage === 'closed' ? (hint || 'Tap the shell to call in the tide') : ' '}
    </p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="sv-head" data-reveal>
    {kicker && <p className="sv-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <ShellRule />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="sv-section sv-countdown" aria-labelledby="sv-count">
    <div className="sv-wrap">
      <p className="sv-kicker" id="sv-count" data-reveal>Until we meet by the water</p>
      <div className="sv-count" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label]) => <div className="sv-count-cell" key={label}>
          <SandDollar />
          <strong>{String(value).padStart(2, '0')}</strong>
          <span>{label}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Postcard({ label, person, variant }: { label: string; person: InvitationPerson; variant: 'palm' | 'shell' }) {
  return <article className={'sv-postcard is-' + variant} data-reveal>
    <div className="sv-postcard-top">
      <p className="sv-postcard-label">{label}</p>
      <Stamp className="sv-postcard-stamp" variant={variant} />
      <Postmark className="sv-postcard-mark" />
    </div>
    {person.honorific && <p className="sv-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="sv-postcard-lines">
      <p className="sv-label">{person.parentLabel}</p>
      <p className="sv-parents">{person.parents}</p>
    </div>}
  </article>
}

function Shore({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <ol className="sv-shore">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="sv-day">
      <p className="sv-sign" data-reveal>
        {days.size > 1 && <span className="sv-sign-n">Day {d + 1}</span>}
        <span className="sv-sign-date">{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className="sv-stones">
        {dayEvents.map((event, i) => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const k = sway[n++ % sway.length]
          return <li key={event.id} className="sv-stone-step" style={{ '--k': k } as CSSProperties} data-reveal>
            {i > 0 && <Steps className="sv-walk" count={4} />}
            <article className="sv-stone">
              <span className="sv-pool"><EventArt icon={iconFor(event, style)} /></span>
              <div className="sv-stone-text">
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="sv-stone-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                <p className="sv-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                {!sharedPlace && event.place && <p className="sv-stone-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </article>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="sv-section sv-families" key={i} aria-labelledby={'sv-family-' + i}>
    <div className="sv-wrap">
      <Head kicker="The people who brought us here" title={family.heading || 'Our Families'} id={'sv-family-' + i} />
      <div className="sv-grid">
        {family.cards.map((card, j) => <article className="sv-card sv-family" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="sv-family-line" key={k}>
            {line.relation && <p className="sv-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="sv-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function SeasideVows({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'aqua-sand')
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
    later(still ? 0 : 900, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1000, music.start)
  }
  // The wave rushes up, covers the sand, and pulls back with the names left
  // behind. A tap while the water is still moving lets it finish.
  const callTide = () => {
    if (still) { finish(); return }
    go('tide')
    later(2250, () => { if (stageRef.current === 'tide') go('written') })
    later(7400, () => { if (stageRef.current === 'written') finish() })
  }
  const proceed = () => { if (stageRef.current === 'written') finish() }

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
  const gulls = options.gulls !== false

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="sv-section sv-sky sv-blessing">
      {gulls && <div className="sv-gulls is-high" aria-hidden="true"><Gull className="is-a" /><Gull className="is-b" /></div>}
      <div className="sv-wrap">
        {content.symbols.length > 0 && <div className="sv-symbols" data-reveal>
          <span className="sv-symbols-sun" aria-hidden="true" />
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="sv-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="sv-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="sv-blessed" data-reveal>
          {content.blessingIntro && <p className="sv-soft">{content.blessingIntro}</p>}
          <p className="sv-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="sv-blessed" data-reveal>
          {content.eldersIntro && <p className="sv-soft">{content.eldersIntro}</p>}
          <p className="sv-elders">{content.elders}</p>
          {content.eldersNote && <p className="sv-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="sv-photo" data-reveal>
          <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
          <Starfish className="sv-photo-star" />
        </figure>}
        {content.intro && <p className="sv-intro" data-reveal>{content.intro}</p>}
      </div>
    </section>,
    hero: () => <section className="sv-section sv-hero" aria-label={coupleTitle}>
      <div className="sv-hero-sky">
        <Palm className="sv-hero-palm is-l" /><Palm className="sv-hero-palm is-r" />
        {gulls && <div className="sv-gulls" aria-hidden="true"><Gull className="is-a" /><Gull className="is-b" /><Gull className="is-c" /></div>}
        <div className="sv-wrap sv-hero-words">
          {content.title && <p className="sv-hero-title" data-reveal>{content.title}</p>}
          <h1 className="sv-names" data-reveal>
            <span ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="sv-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
          </h1>
        </div>
        <div className="sv-horizon" aria-hidden="true"><span className="sv-sun" /></div>
      </div>
      <div className="sv-hero-sea" aria-hidden="true">
        {glitter.map(([left, top, width, delay], i) => <i key={i} style={{ left: left + '%', top: top + '%', width: width + 'px', '--dl': delay + 's' } as CSSProperties} />)}
      </div>
      <Shoreline className="sv-hero-shore" />
      <div className="sv-wrap sv-hero-sand">
        <p className="sv-date" data-reveal>{longDate(page.date)}</p>
        <div className="sv-actions" data-reveal>
          {events.length > 0 && <button type="button" className="sv-button" onClick={calendar}>{Icon.calendar}Mark the date</button>}
          {rsvp && <a className="sv-button is-quiet" href="#rsvp" onClick={toRsvp}>Reply to us</a>}
        </div>
        <p className="sv-walk-on" aria-hidden="true"><Footprint left /><Footprint /><span>Walk on down</span></p>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="sv-section sv-couple" aria-labelledby="sv-couple">
      <div className="sv-wrap">
        <Head kicker="Two travellers, one shore" title={shownPeople.length > 1 ? 'The Two of Us' : shownPeople[0][0]} id="sv-couple" />
        <div className="sv-pair">
          {shownPeople.map(([label, person], i) => <Postcard key={label} label={label} person={person} variant={i ? 'shell' : 'palm'} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="sv-section sv-functions" aria-labelledby="sv-events">
      <div className="sv-wrap">
        <Head kicker="Follow the stepping stones" title="Days by the Water" id="sv-events" />
        {sharedPlace && <a className="sv-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Everything happens at <strong>{sharedPlace}</strong></span>
        </a>}
        <Shore events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="sv-section sv-rsvp" id="rsvp" aria-labelledby="sv-rsvp">
      <div className="sv-wrap">
        <Head kicker="Send word ashore" title="Will you be there?" id="sv-rsvp" />
        {content.rsvpBy && <p className="sv-soft sv-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="sv-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="sv-section sv-venue" aria-labelledby="sv-venue">
      <div className="sv-wrap">
        <Head kicker="Find your way to the shore" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="sv-venue" />
        <div className="sv-card sv-beacon" data-reveal>
          <Lighthouse className="sv-venue-art" />
          {places.map(place => <div className="sv-place" key={place.place}>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="sv-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="sv-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="sv-place is-attire">
            <p className="sv-label">What to wear</p>
            <p className="sv-address">{content.dressCode}</p>
          </div>}
          <div className="sv-actions">
            {events.length > 0 && <button type="button" className="sv-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="sv-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="sv-section" aria-labelledby="sv-contacts">
      <div className="sv-wrap">
        <Head kicker="If you lose your way" title="Call Us Anytime" id="sv-contacts" />
        <ul className="sv-contacts">
          {content.contacts.map((contact, i) => <li className="sv-card sv-contact" key={contact.name + contact.phone} data-reveal>
            {i % 2 ? <Starfish className="sv-contact-art" /> : <Shell className="sv-contact-art" />}
            <div className="sv-contact-who">
              <h3>{contact.name}</h3>
              {contact.role && <p className="sv-label">{contact.role}</p>}
            </div>
            <div className="sv-contact-actions">
              <a className="sv-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="sv-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="sv-section sv-closing" aria-label="Closing">
      <div className="sv-wrap">
        {content.closing && <p className="sv-closing-line" data-reveal>{content.closing}</p>}
        <p className="sv-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="sv-blessed" data-reveal>
          <p className="sv-elders">{sharedPlace}</p>
          {events[0].address && <p className="sv-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="sv-blessed" data-reveal>
          {content.regardsIntro && <p className="sv-soft">{content.regardsIntro}</p>}
          <p className="sv-hosts">{content.hosts}</p>
        </div>}
        <div className="sv-closing-walk" aria-hidden="true" data-reveal>
          <Steps className="is-a" count={6} /><Steps className="is-b" count={6} />
        </div>
      </div>
      <Shoreline className="sv-closing-shore" flip />
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-seaside-vows" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={callTide} onContinue={proceed} />}
    {preview && <p className="sv-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="sv-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {greeting && <p className="sv-greeting">Dear {greeting},</p>}
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {open && options.waveEdge !== false && <div className="sv-edge" aria-hidden="true">
      <div className="sv-edge-row is-back"><WaveTile /><WaveTile /></div>
      <div className="sv-edge-row is-front"><WaveTile /><WaveTile /></div>
    </div>}

    {music.available && open && <button type="button" className={'sv-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
