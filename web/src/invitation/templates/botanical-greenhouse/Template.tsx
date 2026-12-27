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
import { Cloche, Door, Fanlight, Fern, Pavilion, Specimen, Sprig, Wing } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Libre+Caslon+Display&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=La+Belle+Aurore&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-botanical-greenhouse-locked'

type Stage = 'closed' | 'opening' | 'lit' | 'leaving' | 'done'

const two = (n: number) => String(n).padStart(2, '0')
const roman = (n: number) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'][n] ?? String(n)

// Invented field-guide names for each kind of function.
const latin: Record<string, string> = {
  haldi: 'Curcuma laetitiae', mehendi: 'Lawsonia amoris', sangeet: 'Cantus nocturnus', baraat: 'Pompa equestris',
  varmala: 'Corona florum', pheras: 'Septem passus', vidaai: 'Lacrima dulcis', reception: 'Convivium stellatum',
  rings: 'Anulus promissus', dinner: 'Mensa amicorum', diya: 'Lucerna aurea', kalash: 'Urna benedicta',
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const label = names.filter(Boolean).join(' and ')
  return <div className="gb-opening" data-stage={stage} onClick={() => stage === 'closed' ? onOpen() : stage === 'lit' && onContinue()}>
    <div className="gb-sky" aria-hidden="true"><span className="gb-sun" /><span className="gb-haze" /></div>
    <p className="gb-sky-line" aria-hidden="true"><b>You are invited</b><span>to a wedding under glass</span></p>
    <div className="gb-front">
      <Wing className="gb-wing is-l" />
      <div className="gb-pavilion">
        <Pavilion />
        <span className="gb-plaque" aria-hidden="true">
          <span className="gb-plaque-title">{title || 'Wedding Invitation'}</span>
          <span className="gb-plaque-date">{date}</span>
        </span>
        <button type="button" className="gb-doors" data-open
          onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'lit') onContinue() }}
          aria-label={'Open the glasshouse doors to the wedding invitation of ' + label}>
          <span className="gb-door is-l"><Door /></span>
          <span className="gb-door is-r"><Door /></span>
          <span className="gb-tag" aria-hidden="true"><i className="gb-tag-string" />
            <span className="gb-tag-card">{greeting ? <>Dear {greeting},<small>do come in</small></> : <>Welcome<small>do come in</small></>}</span>
          </span>
        </button>
      </div>
      <Wing className="gb-wing is-r" />
    </div>
    <div className="gb-inside" aria-hidden="true">
      <span className="gb-beams"><i /><i /><i /><i /></span>
      <Fern className="gb-inside-fern is-tl" /><Fern className="gb-inside-fern is-tr" />
      <Fern className="gb-inside-fern is-l" /><Fern className="gb-inside-fern is-r" flip />
      <span className="gb-lattice" />
    </div>
    <div className="gb-label" aria-hidden={stage === 'closed'}>
      <span className="gb-label-sheet">
        <i className="gb-tape is-a" /><i className="gb-tape is-b" />
        <Sprig className="gb-label-sprig" />
        {greeting && <span className="gb-label-dear">Dear {greeting},</span>}
        <span className="gb-label-title">{title || 'Wedding Invitation'}</span>
        <span className="gb-label-names">
          <span className="gb-label-name" ref={first}>{names[0]}</span>
          {names[1] && <><span className="gb-label-amp">&amp;</span><span className="gb-label-name" ref={second}>{names[1]}</span></>}
        </span>
        <span className="gb-label-box"><span className="gb-label-latin">Amor perennis</span><span>In full bloom · {date}</span></span>
      </span>
    </div>
    <p className="gb-hint" aria-live="polite">{stage === 'lit' || stage === 'leaving' ? 'Tap anywhere to wander in'
      : stage === 'opening' ? 'The doors swing open…' : hint || 'Tap the glass doors to step inside'}</p>
  </div>
}

// A glass case: its pane fogs over and clears as it scrolls into view.
function Case({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={'gb-case ' + (className ?? '')} data-reveal>
    {children}
    <span className="gb-bolt is-tl" aria-hidden="true" /><span className="gb-bolt is-tr" aria-hidden="true" />
    <span className="gb-bolt is-bl" aria-hidden="true" /><span className="gb-bolt is-br" aria-hidden="true" />
    <span className="gb-mist" aria-hidden="true" />
  </div>
}

function Head({ no, latin: name, title, id }: { no?: number; latin: string; title: string; id: string }) {
  return <header className="gb-head" data-reveal>
    <p className="gb-no"><i />{no ? 'Specimen ' + roman(no) : 'Under glass'}<i /></p>
    <h2 id={id}>{title}</h2>
    <p className="gb-latin">{name}</p>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="gb-section gb-countdown" aria-labelledby="gb-count">
    <Head latin="Tempus florendi" title="Until the First Bloom" id="gb-count" />
    <div className="gb-cloches" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label], i) => <div className="gb-jar" key={label} style={{ '--i': i } as CSSProperties}>
        <Cloche /><strong>{value}</strong><span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person, index }: { label: string; person: InvitationPerson; index: number }) {
  return <Case className="gb-person">
    <span className="gb-person-plant" aria-hidden="true"><Specimen index={index} /><i className="gb-tape is-c" /></span>
    <div className="gb-person-text">
      <p className="gb-hand">{label}</p>
      {person.honorific && <p className="gb-honorific">{person.honorific}</p>}
      <h3>{person.name}</h3>
      {person.parents && <p className="gb-parents"><span>{person.parentLabel}</span>{person.parents}</p>}
    </div>
  </Case>
}

function Folios({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="gb-folios">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="gb-folio">
      <p className="gb-folio-tag" data-reveal><span>Folio {roman(d + 1)}</span>{dayLabel(dayEvents[0].startsAt, zone)}</p>
      <ol className="gb-sheets">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const icon = iconFor(event, style)
          const link = mapLink(event)
          number++
          return <li key={event.id} className={'gb-sheet' + (number % 2 ? '' : ' is-flip')} data-reveal>
            <span className="gb-sheet-plant" aria-hidden="true">
              <Specimen index={number - 1} /><i className="gb-tape is-a" /><i className="gb-tape is-b" />
            </span>
            <div className="gb-sheet-label">
              <p className="gb-sheet-no">Sheet No. {two(number)}</p>
              <div className="gb-sheet-head">
                <span className="gb-sheet-icon"><EventArt icon={icon} /></span>
                <h3>{event.name}</h3>
              </div>
              {style?.subtitle && <p className="gb-sheet-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <dl className="gb-data">
                <div><dt>Time</dt><dd>{style?.timeLabel || timeLabel(event.startsAt, zone)}</dd></div>
                {!sharedPlace && event.place && <div><dt>Locality</dt><dd>{event.place}
                  {link && <> <a href={link} target="_blank" rel="noreferrer">Directions</a></>}</dd></div>}
              </dl>
              <p className="gb-sheet-latin">{latin[icon] ?? 'Gaudium commune'}</p>
            </div>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function BotanicalGreenhouse({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'fern-linen')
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
  const openDoors = () => {
    if (stageRef.current !== 'closed') return
    if (still) { finish(); return }
    go('opening')
    later(2400, () => { if (stageRef.current === 'opening') go('lit') })
    later(7600, () => { if (stageRef.current === 'lit') finish() })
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
  const singlePlace = sharedPlace || (places.length === 1 ? places[0].place : '')

  // Specimen numbers follow the sections actually shown.
  let count = 0
  const no = () => ++count

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="gb-section gb-blessing" aria-label="Blessings">
      <Case className="gb-etched">
        {content.symbols.length > 0 && <div className="gb-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="gb-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="gb-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="gb-grace">
          {content.blessingIntro && <p className="gb-soft">{content.blessingIntro}</p>}
          <p className="gb-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="gb-grace">
          {content.eldersIntro && <p className="gb-soft">{content.eldersIntro}</p>}
          <p className="gb-elders">{content.elders}</p>
          {content.eldersNote && <p className="gb-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <Sprig className="gb-rule-sprig" />}
        {greeting && <p className="gb-dear">Dear {greeting},</p>}
        {content.intro && <p className="gb-intro">{content.intro}</p>}
      </Case>
      {photo && <figure className="gb-photo" data-reveal>
        <span className="gb-photo-frame"><img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
        <Sprig className="gb-photo-sprig is-l" /><Sprig className="gb-photo-sprig is-r" />
      </figure>}
    </section>,
    hero: () => <section className="gb-hero" aria-label={coupleTitle}>
      <div className="gb-arch" data-reveal>
        <Fanlight className="gb-arch-fan" />
        <div className="gb-arch-text">
          {content.title && <p className="gb-hero-title">{content.title}</p>}
          <h1 className="gb-names">
            <span className="gb-name" ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="gb-amp" aria-hidden="true">&amp;</span><span className="gb-sr"> and </span>
              <span className="gb-name" ref={secondName}>{names[1]}</span></>}
          </h1>
          <Sprig className="gb-hero-sprig" />
          <p className="gb-hero-date">{longDate(page.date)}</p>
          {singlePlace && <p className="gb-hero-place">{singlePlace}</p>}
          <div className="gb-actions">
            {events.length > 0 && <button type="button" className="gb-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
            {rsvp && <a className="gb-button is-line" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
          </div>
        </div>
        <span className="gb-mist" aria-hidden="true" />
      </div>
      <Fern className="gb-hero-fern is-l" /><Fern className="gb-hero-fern is-r" flip />
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="gb-section gb-couple" aria-labelledby="gb-couple">
      <Head no={no()} latin="Duo amantes" title={shownPeople.length > 1 ? 'The Pair' : shownPeople[0][0]} id="gb-couple" />
      <div className={'gb-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="gb-pair-and" aria-hidden="true" data-reveal>&amp;</p>}
          <Person label={label} person={person} index={i ? 3 : 0} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="gb-section gb-events" aria-labelledby="gb-events">
      <Head no={no()} latin="Festa nuptialia" title="The Celebrations" id="gb-events" />
      {sharedPlace && <p className="gb-where" data-reveal>
        {Icon.pin}<span>Every celebration grows at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Folios events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="gb-section gb-rsvp" id="rsvp" aria-labelledby="gb-rsvp">
      <Head no={no()} latin="Responde, amice" title="Will You Join Us in the Garden?" id="gb-rsvp" />
      {content.rsvpBy && <p className="gb-lede" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="gb-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="gb-section gb-family-section" key={i} aria-labelledby={'gb-family-' + i}>
      <Head no={no()} latin="Radices familiae" title={family.heading || 'Our Family'} id={'gb-family-' + i} />
      <div className="gb-family">
        {family.cards.map((card, j) => <article className="gb-index" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="gb-index-line" key={k}>
            {line.relation && <p className="gb-index-rel">{line.relation}</p>}
            {lines(line.names).map(name => <p className="gb-index-name" key={name}>{name}</p>)}
          </div>)}
          <i className="gb-index-hole" aria-hidden="true" />
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="gb-section" aria-labelledby="gb-venue">
      <Head no={no()} latin="Locus inventionis" title={singlePlace || (places.length ? 'Where We Gather' : 'What to Wear')} id="gb-venue" />
      <Case className="gb-locality">
        <div className="gb-locality-list">
          {places.map(place => <div className="gb-locality-item" key={place.place}>
            <p className="gb-field">Locality</p>
            {!singlePlace && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!singlePlace && mapLink(place) && <a className="gb-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="gb-locality-item is-dress">
            <p className="gb-field">Field notes · what to wear</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="gb-actions">
          {events.length > 0 && <button type="button" className="gb-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {singlePlace && mapLink(places[0]) && <a className="gb-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </Case>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="gb-section" aria-labelledby="gb-contacts">
      <Head no={no()} latin="Hortulani" title="Ask Our Gardeners" id="gb-contacts" />
      <div className="gb-tags">
        {content.contacts.map(contact => <div className="gb-tag-wrap" key={contact.name + contact.phone} data-reveal><article className="gb-plant-tag">
          <i className="gb-plant-tag-hole" aria-hidden="true" />
          <h3>{contact.name}</h3>
          {contact.role && <p className="gb-hand is-small">{contact.role}</p>}
          <div className="gb-tag-actions">
            <a className="gb-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="gb-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article></div>)}
      </div>
    </section>,
    closing: () => <section className="gb-section gb-closing" aria-label="Closing">
      <Case className="gb-closing-case">
        <Fern className="gb-closing-fern" />
        {content.closing && <p className="gb-closing-line">{content.closing}</p>}
        <p className="gb-soft">as we begin to grow together</p>
        <p className="gb-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
        {content.hosts && <div className="gb-hosts">
          {content.regardsIntro && <p className="gb-soft">{content.regardsIntro}</p>}
          <p className="gb-elders">{content.hosts}</p>
        </div>}
        <p className="gb-closing-latin">Hortus noster, cor nostrum</p>
      </Case>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-botanical-greenhouse" data-palette={palette} data-stage={stage} data-mist={options.condensation === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={openDoors} onContinue={finish} />}
    <div className="gb-backdrop" aria-hidden="true">
      <span className="gb-frame-grid" /><span className="gb-light" />
      <Fern className="gb-back-fern is-l" /><Fern className="gb-back-fern is-r" flip />
    </div>
    {preview && <p className="gb-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="gb-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'gb-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
