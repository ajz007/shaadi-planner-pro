import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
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
import { Diya, FarBank, LanternBoat, LeafHull, Pavilion, Petal, Steps } from './art'
import { useGathering } from './gather'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Kurale&family=Fanwood+Text:ital@0;1&family=Urbanist:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-ghat-diyas-locked'
const interactive = 'a, button, input, select, textarea, label, summary, details, .invite-panel, .gd-card'

type Stage = 'closed' | 'drifting' | 'gathered' | 'leaving' | 'done'
type Floater = { id: number; x: number; y: number; time: number; sway: number }

const two = (n: number) => String(n).padStart(2, '0')

function Opening({ names, title, date, greeting, hint, stage, palette, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; palette: string
  onOpen: (launch: () => void) => void; onContinue: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const lamp = useRef<HTMLButtonElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLSpanElement>(null)
  const amp = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const gathering = useGathering(canvas, palette)
  const stars = useMemo(() => Array.from({ length: 26 }, () => ({ x: Math.random() * 100, y: Math.random() * 30, d: -Math.random() * 4 })), [])
  const launch = () => {
    const from = lamp.current?.getBoundingClientRect()
    if (!from) return
    const text = [first.current, amp.current, second.current].filter((element): element is HTMLSpanElement => !!element)
    gathering.current.launch(from, text, water.current?.getBoundingClientRect().top ?? 0)
  }
  const label = names.filter(Boolean).join(' and ')
  return <div className="gd-opening" data-stage={stage} onClick={() => stage !== 'closed' && onContinue()}>
    <div className="gd-op-sky" aria-hidden="true">
      {stars.map((star, i) => <i key={i} style={{ left: star.x + '%', top: star.y + '%', '--d': star.d + 's' } as CSSProperties} />)}
      <span className="gd-op-sun" /><span className="gd-op-moon" />
    </div>
    <FarBank className="gd-op-bank" />
    <div className="gd-op-water" ref={water} aria-hidden="true"><FarBank className="gd-op-mirror" /><span className="gd-op-path" /><span className="gd-op-shimmer" /></div>
    <canvas className="gd-op-canvas" ref={canvas} aria-hidden="true" />
    <div className="gd-op-top">
      {greeting && <p className="gd-op-dear">Dear {greeting},</p>}
      <p className="gd-op-kicker">{title || 'An evening by the river'}</p>
    </div>
    <div className="gd-op-words" aria-hidden={stage === 'closed'}>
      <p className="gd-op-names">
        <span className="gd-op-name" ref={first}>{names[0]}</span>
        {names[1] && <><span className="gd-op-amp" ref={amp}>&amp;</span><span className="gd-op-name" ref={second}>{names[1]}</span></>}
      </p>
      <p className="gd-op-date">{date}</p>
    </div>
    <div className="gd-op-ghat" aria-hidden="true">
      <i /><i /><i /><i />
      {[1, 2, 3, 4].map(n => <Diya key={n} className={'gd-op-small is-' + n} />)}
    </div>
    <button type="button" className="gd-op-lamp" data-open ref={lamp}
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(launch); else onContinue() }}
      aria-label={'Set the diyas afloat and open the wedding invitation of ' + label}>
      <span className="gd-op-ring" aria-hidden="true" />
      <Diya boat className="gd-op-diya" />
    </button>
    <p className="gd-op-hint" aria-live="polite">{stage === 'gathered' || stage === 'leaving' ? 'Tap anywhere to walk down to the water'
      : stage === 'drifting' ? 'The diyas are setting out…' : hint || <>Tap the diya to set it afloat for {names[0]}{names[1] && <> &amp; {names[1]}</>}’s wedding</>}</p>
  </div>
}

function Head({ kicker, title, id, flip }: { kicker?: string; title: string; id: string; flip?: boolean }) {
  return <header className="gd-head" data-reveal>
    <Steps flip={flip} />
    {kicker && <p className="gd-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="gd-section gd-countdown" aria-labelledby="gd-count">
    <Head kicker="A lamp for every day we wait" title="Until the Evening" id="gd-count" flip />
    <div className="gd-lamps" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label], i) => <div className="gd-lamp-cell" key={label} style={{ '--i': i } as CSSProperties}>
        <Diya boat className="gd-lamp-diya" />
        <strong>{value}</strong><span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="gd-person" data-reveal>
    <Pavilion className="gd-person-cap" />
    <div className="gd-card gd-person-card">
      <p className="gd-label">{label}</p>
      {person.honorific && <p className="gd-honorific">{person.honorific}</p>}
      <h3>{person.name}</h3>
      {person.parents && <>
        <span className="gd-flicker" aria-hidden="true" />
        <p className="gd-label is-soft">{person.parentLabel}</p>
        <p className="gd-parents">{person.parents}</p>
      </>}
    </div>
  </article>
}

// Each day is a stone landing; its functions float below it on leaf boats.
function River({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="gd-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="gd-day">
      <p className="gd-landing" data-reveal><span className="gd-landing-no">Day {d + 1}</span><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className="gd-boats">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          number++
          return <li key={event.id} className={'gd-boat' + (number % 2 ? ' is-odd' : ' is-even')} data-reveal>
            <div className="gd-boat-bob" style={{ '--bob': (number % 3) * -1.3 + 's' } as CSSProperties}>
              <article className="gd-card gd-boat-card">
                <span className="gd-boat-icon"><EventArt icon={iconFor(event, style)} /></span>
                <p className="gd-boat-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="gd-boat-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                {!sharedPlace && event.place && <p className="gd-boat-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </article>
              <span className="gd-hull" aria-hidden="true">
                <LeafHull className="gd-hull-art" />
                <Diya className="gd-hull-diya is-a" /><Diya className="gd-hull-diya is-b" />
                <Petal className="gd-hull-petal is-a" /><Petal className="gd-hull-petal is-b" /><Petal className="gd-hull-petal is-c" />
              </span>
            </div>
            <span className="gd-boat-glow" aria-hidden="true" />
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function GhatDiyas({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'dusk-gold')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [floaters, setFloaters] = useState<Floater[]>([])
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const mirrored = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const floatOn = options.floatDiyas !== false && !still
  useReveal(root, open)
  useFitText(firstName, names[0])
  useFitText(secondName, names[1])
  useFitText(mirrored, names[1] || names[0])
  const petals = useMemo(() => Array.from({ length: 14 }, (_, i) => ({
    x: 8 + Math.random() * 84, time: 16 + Math.random() * 14, delay: -Math.random() * 30, size: 9 + Math.random() * 8, tone: i % 3,
  })), [])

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
    later(still ? 0 : 900, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 950, music.start)
  }
  const setAfloat = (launch: () => void) => {
    if (still) { finish(); return }
    go('drifting')
    launch()
    later(2300, () => { if (stageRef.current === 'drifting') go('gathered') })
    later(7400, () => { if (stageRef.current === 'gathered') finish() })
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
  const float = (x: number, y: number) => setFloaters(current => [...current.slice(-7), {
    id: Date.now() + Math.random(), x, y, time: 9 + Math.random() * 4, sway: Math.random() * 60 - 30,
  }])
  const tapRiver = (event: MouseEvent) => {
    if (!open || !floatOn || (event.target as Element).closest(interactive)) return
    const box = root.current?.getBoundingClientRect()
    if (box) float(event.clientX - box.left, event.clientY - box.top)
  }
  const floatMany = () => {
    const box = root.current?.getBoundingClientRect()
    if (!box) return
    const y = window.innerHeight * .45 - box.top
    ;[-.22, 0, .22].forEach((dx, i) => later(i * 260, () => float(box.width * (.5 + dx), y + i * 14)))
  }

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="gd-section gd-blessing" aria-label="Blessings">
      <div className="gd-card gd-niche" data-reveal>
        {content.symbols.length > 0 && <div className="gd-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="gd-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="gd-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="gd-grace">
          {content.blessingIntro && <p className="gd-soft">{content.blessingIntro}</p>}
          <p className="gd-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="gd-grace">
          {content.eldersIntro && <p className="gd-soft">{content.eldersIntro}</p>}
          <p className="gd-elders">{content.elders}</p>
          {content.eldersNote && <p className="gd-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <Diya className="gd-niche-diya" />}
        {greeting && <p className="gd-dear">Dear {greeting},</p>}
        {content.intro && <p className="gd-intro">{content.intro}</p>}
      </div>
      {photo && <figure className="gd-photo" data-reveal>
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
    </section>,
    hero: () => <section className="gd-hero" aria-label={coupleTitle}>
      <FarBank className="gd-hero-bank" />
      <div className="gd-hero-text">
        {content.title && <p className="gd-kicker gd-hero-title" data-reveal>{content.title}</p>}
        <h1 className="gd-names" data-reveal>
          <span className="gd-name" ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="gd-amp" aria-hidden="true">&amp;</span><span className="gd-sr"> and </span>
            <span className="gd-name" ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="gd-reflection" aria-hidden="true"><span ref={mirrored}>{names[1] || names[0]}</span></p>
        <p className="gd-date" data-reveal>{longDate(page.date)}</p>
        <div className="gd-hero-lamps" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <Diya key={i} boat className="gd-hero-diya" style={{ '--i': i } as CSSProperties} />)}</div>
        <div className="gd-actions" data-reveal>
          {events.length > 0 && <button type="button" className="gd-button" onClick={calendar}>{Icon.calendar}Keep the Date</button>}
          {rsvp && <a className="gd-button is-line" href="#rsvp" onClick={toRsvp}>Send Your Reply</a>}
        </div>
        {floatOn && <p className="gd-tip" aria-hidden="true">Tap the river to float a diya</p>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="gd-section" aria-labelledby="gd-couple">
      <Head kicker="Two lamps, one river" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="gd-couple" />
      <div className={'gd-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="gd-pair-and" aria-hidden="true" data-reveal>&amp;</p>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="gd-section gd-events" aria-labelledby="gd-events">
      <Head kicker="Carried along on the current" title="Every Celebration" id="gd-events" flip />
      {sharedPlace && <p className="gd-where" data-reveal>
        {Icon.pin}<span>All on the same shore: <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <River events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="gd-section gd-rsvp" id="rsvp" aria-labelledby="gd-rsvp">
      <Head kicker="Before the lamps are lit" title="Will You Join Us on the Steps?" id="gd-rsvp" />
      {content.rsvpBy && <p className="gd-lede" data-reveal>Kindly let us know by {longDate(content.rsvpBy)}</p>}
      <div className="gd-card gd-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="gd-section" key={i} aria-labelledby={'gd-family-' + i}>
      <Head kicker="The ones who light the way" title={family.heading || 'Our Families'} id={'gd-family-' + i} flip={i % 2 === 0} />
      <div className="gd-family">
        {family.cards.map((card, j) => <article className="gd-card gd-tablet" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="gd-family-line" key={k}>
            {line.relation && <p className="gd-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="gd-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="gd-section" aria-labelledby="gd-venue">
      <Head kicker="Where the steps meet the water" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'Where We Gather' : 'What to Wear')} id="gd-venue" />
      <div className="gd-card gd-venue" data-reveal>
        <LanternBoat className="gd-venue-boat" />
        <div className="gd-venue-list">
          {places.map(place => <div className="gd-venue-item" key={place.place}>
            {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!sharedPlace && places.length > 1 && mapLink(place) && <a className="gd-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="gd-venue-item is-dress">
            <p className="gd-label">What to wear</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="gd-actions">
          {events.length > 0 && <button type="button" className="gd-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="gd-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="gd-section" aria-labelledby="gd-contacts">
      <Head kicker="Call across the water" title="Reach the Family" id="gd-contacts" flip />
      <div className="gd-contacts">
        {content.contacts.map(contact => <article className="gd-card gd-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="gd-label">{contact.role}</p>}
          <div className="gd-contact-actions">
            <a className="gd-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="gd-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="gd-section gd-closing" aria-label="Closing">
      <Steps />
      <div className="gd-closing-body" data-reveal>
        {content.closing && <p className="gd-closing-line">{content.closing}</p>}
        <p className="gd-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
        <p className="gd-soft">The steps will be lit, and a place kept for you by the water.</p>
        {content.hosts && <div className="gd-hosts">
          {content.regardsIntro && <p className="gd-soft">{content.regardsIntro}</p>}
          <p className="gd-elders">{content.hosts}</p>
        </div>}
      </div>
      <div className="gd-closing-row" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map(i => <Diya key={i} className="gd-closing-diya" style={{ '--i': i } as CSSProperties} />)}</div>
      {floatOn && <button type="button" className="gd-button is-line gd-float-button" data-reveal onClick={floatMany}>
        <Diya className="gd-button-diya" />Float a Diya for Us
      </button>}
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-ghat-diyas" data-palette={palette} data-stage={stage} data-petals={options.petals === false ? 'off' : 'on'} onClick={tapRiver}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} palette={palette} onOpen={setAfloat} onContinue={finish} />}
    <div className="gd-backdrop" aria-hidden="true">
      <span className="gd-bank-l" /><span className="gd-bank-r" />
      <span className="gd-river"><i /></span>
      {options.petals !== false && <span className="gd-petals">{petals.map((petal, i) => <Petal key={i} className={'gd-petal is-' + petal.tone}
        style={{ left: petal.x + '%', width: petal.size, '--t': petal.time + 's', '--dl': petal.delay + 's' } as CSSProperties} />)}</span>}
    </div>
    {preview && <p className="gd-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="gd-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      {floaters.map(floater => <span className="gd-floater" key={floater.id} aria-hidden="true"
        style={{ left: floater.x, top: floater.y, '--t': floater.time + 's', '--sx': floater.sway + 'px' } as CSSProperties}
        onAnimationEnd={event => { if (event.target === event.currentTarget) setFloaters(current => current.filter(item => item.id !== floater.id)) }}>
        <span className="gd-floater-bob"><Diya boat className="gd-floater-diya" /></span>
      </span>)}
    </Container>

    {music.available && open && <button type="button" className={'gd-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
