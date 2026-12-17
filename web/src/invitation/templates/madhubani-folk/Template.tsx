import { Fragment, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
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
import { Defs, MotifArt, OpeningPainting, River, Roundel, Sprig, SymbolMark, motifFor } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Rakkas&family=Karma:wght@400;500;600;700&family=Patrick+Hand&family=Amita:wght@400;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-madhubani-folk-locked'

type Stage = 'sketch' | 'colour' | 'ready' | 'leaving' | 'done'
type Band = 'teeth' | 'hatch' | 'dots' | 'zigzag' | 'scallop' | 'checks'
const tones = ['red', 'yellow', 'green', 'blue'] as const

// A patterned border band between two panels of the painting. It draws
// itself in from the left when it scrolls into view.
function Band({ kind }: { kind: Band }) {
  return <div className="mf-band" data-kind={kind} data-reveal aria-hidden="true"><i className="mf-band-cover" /></div>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  return <div className="mf-opening" data-stage={stage} onClick={() => stage === 'ready' && onContinue()}>
    <div className="mf-op-top">
      {greeting && <p className="mf-op-dear">Dear {greeting},</p>}
      <p className="mf-op-title"><Sprig />{title || 'Shubh Vivah'}<Sprig className="is-flip" /></p>
    </div>
    <button type="button" className="mf-op-paint" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'sketch') onOpen(); else if (stage === 'ready') onContinue() }}
      aria-label={'Colour in the painting and open the wedding invitation of ' + couple}>
      <OpeningPainting />
    </button>
    <div className="mf-op-words">
      <p className="mf-op-names">
        <span ref={first}>{names[0]}</span>
        {names[1] && <><em>&amp;</em><span ref={second}>{names[1]}</span></>}
      </p>
      <p className="mf-op-date">{date}</p>
    </div>
    <p className="mf-op-hint" aria-live="polite">{stage === 'ready' ? 'Tap anywhere to step into the painting' : stage === 'colour' ? 'Painting the colours in…' : hint ||
      (reducedMotion() ? 'Tap the painting to open your invitation' : 'Tap the painting to fill it with colour')}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="mf-head" data-reveal>
    {kicker && <p className="mf-kicker"><Sprig />{kicker}<Sprig className="is-flip" /></p>}
    <h2 id={id}>{title}</h2>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="mf-panel mf-countdown" aria-labelledby="mf-count">
    <Band kind="dots" />
    <div className="mf-inner">
      <p className="mf-kicker" id="mf-count" data-reveal><Sprig />Counting the sleeps<Sprig className="is-flip" /></p>
      <div className="mf-count" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label], i) => <div className="mf-tile" data-tone={tones[i]} key={label}>
          <strong>{String(value).padStart(2, '0')}</strong><span>{label}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Person({ label, person, flip }: { label: string; person: InvitationPerson; flip: boolean }) {
  const name = useRef<HTMLHeadingElement>(null)
  useFitText(name, person.name)
  return <article className="mf-box mf-person" data-reveal>
    <div className={'mf-person-fish mf-paint' + (flip ? ' is-flip' : '')}><MotifArt motif="onefish" /></div>
    <p className="mf-tag">{label}</p>
    {person.honorific && <p className="mf-honorific">{person.honorific}</p>}
    <div className="mf-fit"><h3 ref={name}>{person.name}</h3></div>
    {person.parents && <>
      <p className="mf-label">{person.parentLabel}</p>
      <p className="mf-parents">{person.parents}</p>
    </>}
  </article>
}

function Functions({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let count = 0
  return <ol className="mf-days">
    {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="mf-day">
      <p className="mf-day-label" data-reveal><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className={'mf-fns' + (dayEvents.length === 1 ? ' is-single' : '')}>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const n = count++
          return <li key={event.id} className="mf-fn" data-reveal>
            <div className="mf-fn-art mf-paint" data-tone={tones[n % tones.length]}>
              <MotifArt motif={motifFor[iconFor(event, style)]} />
              <span className="mf-fn-no">{n + 1}</span>
            </div>
            <div className="mf-fn-body">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="mf-fn-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="mf-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="mf-fn-place">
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
  return <>{content.families.map((family, i) => <section className="mf-panel mf-families" key={i} aria-labelledby={'mf-family-' + i}>
    <Band kind={i % 2 ? 'checks' : 'teeth'} />
    <div className="mf-inner">
      <Head kicker="The hands behind the brush" title={family.heading || 'Our Families'} id={'mf-family-' + i} />
      <div className={'mf-family-grid' + (family.cards.length === 1 ? ' is-single' : '')}>
        {family.cards.map((card, j) => <article className="mf-box mf-family" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="mf-family-line" key={k}>
            {line.relation && <p className="mf-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="mf-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function MadhubaniFolk({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'primary')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('sketch')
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

  const stageRef = useRef<Stage>('sketch')
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 850, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 600, music.start)
  }
  const colourIn = () => {
    if (still) { finish(); return }
    go('colour')
    later(1900, () => { if (stageRef.current === 'colour') go('ready') })
    later(6800, () => { if (stageRef.current === 'ready') finish() })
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

  const render: Record<SectionKey, () => ReactNode> = {
    hero: () => <section className="mf-panel mf-hero" aria-label={coupleTitle}>
      <Band kind="teeth" />
      <div className="mf-inner mf-hero-body">
        {greeting && <p className="mf-dear" data-reveal>Dear {greeting},</p>}
        {content.title && <p className="mf-kicker mf-hero-title" data-reveal><Sprig />{content.title}<Sprig className="is-flip" /></p>}
        <div className="mf-hero-sun mf-paint" data-reveal><MotifArt motif="sun" /></div>
        <div className="mf-hero-stage">
          <div className="mf-hero-bird is-l mf-paint" data-reveal><MotifArt motif="peacock" /></div>
          <h1 className="mf-names" data-reveal>
            <span ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="mf-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
          </h1>
          <div className="mf-hero-bird is-r mf-paint" data-reveal><MotifArt motif="peacock" /></div>
        </div>
        <p className="mf-date" data-reveal><span>{longDate(page.date)}</span></p>
        <div className="mf-actions" data-reveal>
          {events.length > 0 && <button type="button" className="mf-button" onClick={calendar}>{Icon.calendar}Mark the date</button>}
          {rsvp && <a className="mf-button is-line" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
        </div>
      </div>
    </section>,
    blessing: () => hasBlessing && <section className="mf-panel mf-blessing" aria-label="Blessings">
      <Band kind="hatch" />
      <div className="mf-inner">
        {content.symbols.length > 0 && <div className="mf-symbols" data-reveal>
          {content.symbols.map((symbol, i) => <Roundel key={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0}>
            <SymbolMark symbol={symbol} />
          </Roundel>)}
        </div>}
        {content.invocation && <p className="mf-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="mf-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="mf-blessed" data-reveal>
          {content.blessingIntro && <p className="mf-soft">{content.blessingIntro}</p>}
          <p className="mf-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="mf-blessed" data-reveal>
          {content.eldersIntro && <p className="mf-soft">{content.eldersIntro}</p>}
          <p className="mf-elders">{content.elders}</p>
          {content.eldersNote && <p className="mf-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="mf-photo" data-reveal>
          <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        </figure>}
        {content.intro && <p className="mf-intro" data-reveal>{content.intro}</p>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="mf-panel mf-couple" aria-labelledby="mf-couple">
      <Band kind="zigzag" />
      <div className="mf-inner">
        <Head kicker="Two lines, one picture" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="mf-couple" />
        <div className={'mf-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person], i) => <Person key={label} label={label} person={person} flip={i === 0} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="mf-panel mf-events" aria-labelledby="mf-events">
      <Band kind="scallop" />
      <div className="mf-inner">
        <Head kicker="A little painting for every ritual" title="The Ceremonies" id="mf-events" />
        {sharedPlace && <a className="mf-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>All at <strong>{sharedPlace}</strong></span>
        </a>}
        <Functions events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="mf-panel mf-rsvp" id="rsvp" aria-labelledby="mf-rsvp">
      <Band kind="hatch" />
      <div className="mf-inner">
        <Head kicker="Add your colour to the day" title="Will you be there?" id="mf-rsvp" />
        {content.rsvpBy && <p className="mf-soft mf-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="mf-box mf-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="mf-panel mf-venue" aria-labelledby="mf-venue">
      <Band kind="zigzag" />
      <div className="mf-inner">
        <Head kicker="Where the courtyard fills up" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="mf-venue" />
        <div className="mf-venue-card" data-reveal>
          <div className="mf-venue-art mf-paint"><MotifArt motif="hut" /></div>
          <div className="mf-venue-body">
            {places.map(place => <div className="mf-place" key={place.place}>
              {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
              {place.address && <p className="mf-address">{place.address}</p>}
              {!sharedPlace && mapLink(place) && <a className="mf-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
            </div>)}
            {content.dressCode && <div className="mf-attire">
              <p className="mf-label">What to wear</p>
              <p>{content.dressCode}</p>
            </div>}
            <div className="mf-actions">
              {events.length > 0 && <button type="button" className="mf-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
              {sharedPlace && mapLink(events[0]) && <a className="mf-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
            </div>
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="mf-panel mf-contacts-panel" aria-labelledby="mf-contacts">
      <Band kind="dots" />
      <div className="mf-inner">
        <Head kicker="For a ride, a route or a question" title="Call the Family" id="mf-contacts" />
        <ul className={'mf-contacts' + (content.contacts.length === 1 ? ' is-single' : '')}>
          {content.contacts.map(contact => <li className="mf-box mf-contact" key={contact.name + contact.phone} data-reveal>
            <h3>{contact.name}</h3>
            {contact.role && <p className="mf-label">{contact.role}</p>}
            <div className="mf-contact-actions">
              <a className="mf-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="mf-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="mf-panel mf-closing" aria-label="Closing">
      <Band kind="scallop" />
      <div className="mf-inner mf-closing-body">
        <div className="mf-closing-sun mf-paint" data-reveal><MotifArt motif="sun" /></div>
        {content.closing && <p className="mf-closing-line" data-reveal>{content.closing}</p>}
        <p className="mf-soft" data-reveal>We will be waiting with open arms at the wedding of</p>
        <p className="mf-closing-names" ref={closingNames} data-reveal>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="mf-blessed" data-reveal>
          <p className="mf-closing-place">{sharedPlace}</p>
          {events[0].address && <p className="mf-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="mf-blessed" data-reveal>
          {content.regardsIntro && <p className="mf-soft">{content.regardsIntro}</p>}
          <p className="mf-hosts">{content.hosts}</p>
        </div>}
        <div className="mf-closing-fish mf-paint" data-reveal><MotifArt motif="fish" /></div>
      </div>
      <River />
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-madhubani-folk" ref={root} data-palette={palette} data-stage={stage} data-paint={options.paintOnScroll === false || still ? 'still' : 'scroll'}>
    <Defs />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={colourIn} onContinue={finish} />}
    {preview && <p className="mf-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="mf-main" aria-hidden={!open && stage !== 'leaving'}>
      <div className="mf-painting">
        {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
        <Band kind="checks" />
      </div>
    </Container>

    {music.available && open && <button type="button" className={'mf-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
