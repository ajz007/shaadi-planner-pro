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
import { Basin, Cypress, GardenPlan, Inlay, Parterre, Rosette, Shrub } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Forum&family=Sorts+Mill+Goudy:ital@0;1&family=Figtree:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-charbagh-fountains-locked'
const terraces = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']

type Stage = 'closed' | 'flowing' | 'revealed' | 'leaving' | 'done'

function Fit({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useFitText(ref, text)
  return <span className={className}><span ref={ref}>{text}</span></span>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const couple = names.filter(Boolean).join(' and ')
  return <div className="ch-opening" data-stage={stage} onClick={onContinue}>
    <div className="ch-op-glow" aria-hidden="true" />
    <header className="ch-op-head">
      {greeting && <p className="ch-op-dear">Dear {greeting},</p>}
      {title && <p className="ch-op-title">{title}</p>}
      <p className="ch-op-date">{date}</p>
    </header>
    <div className="ch-op-garden">
      <button type="button" className="ch-op-plan" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
        aria-label={'Let the water run and open the wedding invitation of ' + couple}>
        <GardenPlan className="ch-plan" />
        <span className="ch-op-pulse" aria-hidden="true" />
      </button>
      <div className="ch-op-pavilion" aria-hidden={stage === 'closed'}>
        <div className="ch-oct-inner">
          <p className="ch-op-weds">the wedding of</p>
          <Fit text={names[0]} className="ch-op-name" />
          {names[1] && <><span className="ch-op-amp">&amp;</span><Fit text={names[1]} className="ch-op-name" /></>}
        </div>
      </div>
    </div>
    <p className="ch-op-hint" aria-live="polite">
      {stage === 'revealed' ? 'Tap anywhere to enter the garden' : stage === 'closed' ? (hint || 'Touch the pavilion to let the water run') : ' '}
    </p>
  </div>
}

const drops = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2
  const d = 34 + (i % 3) * 12
  return { '--x': (Math.cos(a) * d).toFixed(0) + 'px', '--y': (Math.sin(a) * d).toFixed(0) + 'px', '--dl': (i % 4) * 0.04 + 's' } as CSSProperties
})

// A basin on the channel. When fountains are on, a tap throws a spray and
// sends ripples running down the water.
function Fountain({ live }: { live: boolean }) {
  const [bursts, setBursts] = useState(0)
  if (!live) return <span className="ch-fountain"><Basin className="ch-basin" /></span>
  return <button type="button" className="ch-fountain" aria-label="Play the fountain" onClick={() => setBursts(n => n + 1)}>
    <Basin className="ch-basin" />
    {bursts > 0 && <span className="ch-spray" key={bursts} aria-hidden="true">
      {drops.map((style, i) => <i key={i} style={style} />)}
      <b /><b className="is-late" />
      <span className="ch-wavelets"><em /><em /><em /></span>
    </span>}
  </button>
}

// A cypress walk between sections, with a fountain on the channel.
function Walk({ live }: { live: boolean }) {
  const row = (side: string) => <div className={'ch-walk-row is-' + side} aria-hidden="true">
    {[0, 1, 2, 3, 4, 5, 6].map(i => i % 2 ? <Shrub key={i} className="ch-shrub" /> : <Cypress key={i} className="ch-cypress" />)}
  </div>
  return <div className="ch-walk" data-reveal>
    {row('l')}<Fountain live={live} />{row('r')}
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="ch-head" data-reveal>
    {kicker && <p className="ch-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Inlay />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="ch-section ch-countdown" aria-labelledby="ch-count">
    <p className="ch-plaque" id="ch-count" data-reveal>Until the fountains play</p>
    <div className="ch-quarters" data-reveal role="timer" aria-live="off">
      {cells.map(([value, label]) => <div className="ch-quarter" key={label}>
        <strong>{String(value).padStart(2, '0')}</strong><span>{label}</span>
      </div>)}
      <Basin className="ch-quarters-basin" />
    </div>
  </section>
}

function Pavilion({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="ch-tablet ch-person" data-reveal>
    <Rosette />
    <p className="ch-label">{label}</p>
    {person.honorific && <p className="ch-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="ch-person-parents">
      <p className="ch-label is-soft">{person.parentLabel}</p>
      <p className="ch-parents">{person.parents}</p>
    </div>}
  </article>
}

function Beds({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="ch-terraces">
    {[...days.values()].map((dayEvents, d) => {
      const gardens: InvitationEvent[][] = []
      for (let i = 0; i < dayEvents.length; i += 4) gardens.push(dayEvents.slice(i, i + 4))
      return <li key={dayEvents[0].id} className="ch-terrace">
        <p className="ch-plaque ch-terrace-label" data-reveal>
          {days.size > 1 && <b>Terrace {terraces[d] ?? d + 1}</b>}
          <span>{dayLabel(dayEvents[0].startsAt, zone)}</span>
        </p>
        {gardens.map(garden => <ol key={garden[0].id} className="ch-garden" data-count={garden.length} data-reveal>
          {garden.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            return <li key={event.id} className="ch-bed">
              <span className="ch-bed-icon"><EventArt icon={iconFor(event, style)} /></span>
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="ch-bed-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="ch-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="ch-bed-place">
                {Icon.pin}<span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
              </p>}
            </li>
          })}
          {garden.length === 3 && <li className="ch-bed is-lawn" aria-hidden="true"><Parterre className="ch-lawn" /></li>}
          {garden.length >= 3 && <li className="ch-garden-basin" aria-hidden="true"><Basin /></li>}
        </ol>)}
      </li>
    })}
  </ol>
}

function Families({ content, walk }: { content: InvitationContent; walk: ReactNode }) {
  return <>{content.families.map((family, i) => <Fragment key={i}>{i > 0 && walk}<section className="ch-section ch-panel ch-families" aria-labelledby={'ch-family-' + i}>
    <Head kicker="Those who tend this garden" title={family.heading || 'With love, our families'} id={'ch-family-' + i} />
    <div className="ch-grid">
      {family.cards.map((card, j) => <article className="ch-tablet ch-family" key={j} data-reveal>
        {card.title && <h3>{card.title}</h3>}
        {card.lines.map((line, k) => <div className="ch-family-line" key={k}>
          {line.relation && <p className="ch-label is-soft">{line.relation}</p>}
          {lines(line.names).map(name => <p className="ch-name" key={name}>{name}</p>)}
        </div>)}
      </article>)}
    </div>
  </section></Fragment>)}</>
}

export default function CharbaghFountains({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'sandstone')
  const live = options.fountains !== false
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
  const eager = useRef(false)
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 900, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 950, music.start)
  }
  // Water runs out from the centre into the four channels, the jets rise one
  // by one, and the pavilion roof parts on the names. A tap while the water
  // is still running waits for the pavilion to open.
  const release = () => {
    if (still) { finish(); return }
    go('flowing')
    later(2300, () => {
      if (stageRef.current !== 'flowing') return
      go('revealed')
      if (eager.current) later(600, finish)
    })
    later(7600, () => { if (stageRef.current === 'revealed') finish() })
  }
  const proceed = () => {
    if (stageRef.current === 'revealed') finish()
    else if (stageRef.current === 'flowing') eager.current = true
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
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']
  const walk = <Walk live={live} />

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="ch-section ch-panel ch-blessing" aria-label="Blessings">
      {content.symbols.length > 0 && <div className="ch-symbols" data-reveal>
        {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
      </div>}
      {content.invocation && <p className="ch-invocation" data-reveal lang="hi">{content.invocation}</p>}
      {content.shloka && <p className="ch-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {(content.invocation || content.shloka) && (content.deity || content.elders) && <Inlay />}
      {content.deity && <div className="ch-blessed" data-reveal>
        {content.blessingIntro && <p className="ch-soft">{content.blessingIntro}</p>}
        <p className="ch-deity">{content.deity}</p>
      </div>}
      {content.elders && <div className="ch-blessed" data-reveal>
        {content.eldersIntro && <p className="ch-soft">{content.eldersIntro}</p>}
        <p className="ch-elders">{content.elders}</p>
        {content.eldersNote && <p className="ch-note">{content.eldersNote}</p>}
      </div>}
      {coverPhotoSrc(page.design) && <figure className="ch-photo" data-reveal>
        <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
      {content.intro && <p className="ch-intro" data-reveal>{content.intro}</p>}
    </section>,
    hero: () => <section className="ch-section ch-hero" aria-label={coupleTitle}>
      <div className="ch-hero-plot">
        <div className="ch-hero-cross" aria-hidden="true" />
        <Parterre className="ch-hero-bed is-tl" /><Parterre className="ch-hero-bed is-tr" />
        <Parterre className="ch-hero-bed is-bl" /><Parterre className="ch-hero-bed is-br" />
        <div className="ch-oct ch-hero-oct" data-reveal>
          <div className="ch-oct-inner">
            {content.title && <p className="ch-hero-title">{content.title}</p>}
            <h1 className="ch-names">
              <span className="ch-name-line"><span ref={firstName}>{names[0]}</span></span>
              {names[1] && <><span className="ch-amp">&amp;</span><span className="ch-name-line"><span ref={secondName}>{names[1]}</span></span></>}
            </h1>
            <p className="ch-date">{longDate(page.date)}</p>
          </div>
        </div>
      </div>
      <div className="ch-actions" data-reveal>
        {events.length > 0 && <button type="button" className="ch-button" onClick={calendar}>{Icon.calendar}Save the date</button>}
        {rsvp && <a className="ch-button is-quiet" href="#rsvp" onClick={toRsvp}>Reply</a>}
      </div>
      <p className="ch-scroll" aria-hidden="true"><span />Follow the water</p>
    </section>,
    countdown: () => target > Date.now() && <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="ch-section ch-panel ch-couple" aria-labelledby="ch-couple">
      <Head kicker="Two paths, one garden" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="ch-couple" />
      <div className="ch-pair" data-count={shownPeople.length}>
        {shownPeople.map(([label, person]) => <Pavilion key={label} label={label} person={person} />)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="ch-section ch-events" aria-labelledby="ch-events">
      <div className="ch-panel ch-events-head">
        <Head kicker="Walk the garden with us" title="The Celebrations" id="ch-events" />
        {sharedPlace && <a className="ch-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        </a>}
      </div>
      <Beds events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="ch-section ch-panel ch-rsvp" id="rsvp" aria-labelledby="ch-rsvp">
      <Head kicker="A seat by the water" title="Will you walk with us?" id="ch-rsvp" />
      {content.rsvpBy && <p className="ch-soft ch-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="ch-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.length > 0 && <Families content={content} walk={walk} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="ch-section ch-panel ch-venue" aria-labelledby="ch-venue">
      <Head kicker="Where the garden waits" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="ch-venue" />
      <div className="ch-venue-body">
        <GardenPlan className="ch-plan ch-venue-plan" />
        <div className="ch-venue-text">
          {places.map(place => <div className="ch-place" key={place.place} data-reveal>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="ch-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="ch-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="ch-place" data-reveal>
            <p className="ch-label is-soft">What to wear</p>
            <p className="ch-address">{content.dressCode}</p>
          </div>}
        </div>
      </div>
      <div className="ch-actions" data-reveal>
        {events.length > 0 && <button type="button" className="ch-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {sharedPlace && mapLink(events[0]) && <a className="ch-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="ch-section ch-panel ch-contacts" aria-labelledby="ch-contacts">
      <Head kicker="At the garden gate" title="Ask the family" id="ch-contacts" />
      <ul className="ch-contact-list">
        {content.contacts.map(contact => <li className="ch-tablet ch-contact" key={contact.name + contact.phone} data-reveal>
          <span className="ch-initial" aria-hidden="true">{contact.name.trim().charAt(0)}</span>
          <div className="ch-contact-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="ch-label is-soft">{contact.role}</p>}
          </div>
          <div className="ch-contact-actions">
            <a className="ch-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="ch-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </section>,
    closing: () => <section className="ch-section ch-closing" aria-label="Closing">
      <div className="ch-closing-trees" aria-hidden="true"><Cypress className="ch-cypress" /><Cypress className="ch-cypress" /></div>
      <div className="ch-oct ch-closing-oct" data-reveal>
        <div className="ch-oct-inner">
          {content.closing && <p className="ch-closing-line">{content.closing}</p>}
          <p className="ch-closing-names" ref={closingNames}>{names[0]}{names[1] && <><em> &amp; </em>{names[1]}</>}</p>
          <Inlay />
          {sharedPlace && <p className="ch-note">{sharedPlace}{events[0].address && <><br />{events[0].address}</>}</p>}
        </div>
      </div>
      {content.hosts && <div className="ch-panel ch-hosts" data-reveal>
        {content.regardsIntro && <p className="ch-soft">{content.regardsIntro}</p>}
        <p className="ch-hosts-names">{content.hosts}</p>
      </div>}
    </section>,
  }

  const Container = embedded ? 'div' : 'main'
  return <div className="t-charbagh-fountains" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={release} onContinue={proceed} />}
    {preview && <p className="ch-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="ch-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <div className="ch-channel" aria-hidden="true"><i /></div>
      {greeting && <p className="ch-greeting">Dear {greeting},</p>}
      {order.map((key, i) => {
        const section = render[key]()
        return <Fragment key={key}><SectionAnchor section={key} />{section && i > 0 && walk}{section}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>
      })}
      <div className="ch-end" aria-hidden="true"><Basin /></div>
    </Container>

    {music.available && open && <button type="button" className={'ch-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
