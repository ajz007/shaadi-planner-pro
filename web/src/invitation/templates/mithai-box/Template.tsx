import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { Icon, Medallion } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { Bow, Corner, Petal, Sweet, Varq, sweetNames, sweetsFor } from './art'
import type { SweetKind } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Yellowtail&family=Abril+Fatface&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Outfit:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-mithai-box-locked'
const layers = ['one', 'two', 'three', 'four', 'five', 'six', 'seven']
const trayKinds: SweetKind[] = ['laddoo', 'kaju', 'jalebi', 'barfi', 'jamun', 'peda', 'coconut', 'rasgulla', 'soan']

type Stage = 'closed' | 'untying' | 'lifting' | 'open' | 'leaving' | 'done'
type Shower = { id: number; left: number; delay: number; time: number; spin: number; kind: SweetKind }

const two = (n: number) => String(n).padStart(2, '0')

// A sweet guests can nibble: three bites, then a fresh one takes its place.
function Bite({ kind, label, enabled, className }: { kind: SweetKind; label: string; enabled: boolean; className?: string }) {
  const [bitten, setBitten] = useState(0)
  const [fresh, setFresh] = useState(0)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!enabled) return <span className={'mb-bite is-still' + (className ? ' ' + className : '')}><Sweet kind={kind} /></span>
  const bite = () => {
    if (bitten >= 3) return
    const next = bitten + 1
    setBitten(next)
    if (next === 3) timer.current = window.setTimeout(() => { setBitten(0); setFresh(n => n + 1) }, 1500)
  }
  return <button type="button" className={'mb-bite' + (className ? ' ' + className : '')} data-bitten={bitten} onClick={bite}
    aria-label={bitten >= 3 ? 'All gone! A fresh ' + sweetNames[kind] + ' is on its way' : 'Take a bite of the ' + sweetNames[kind] + ' for ' + label}>
    <Sweet key={fresh} kind={kind} bitten={bitten} className={fresh ? 'is-fresh' : undefined} />
    {bitten > 0 && <span className="mb-nom" key={'n' + bitten} aria-hidden="true">{bitten >= 3 ? 'All gone!' : 'Yum!'}</span>}
  </button>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const petals = useMemo(() => [[6, 12, 20], [84, 8, 140], [12, 78, 75], [88, 70, 210], [70, 92, 300], [24, 94, 40], [94, 40, 100]], [])
  const label = names.filter(Boolean).join(' and ')
  const ready = stage === 'open' || stage === 'leaving'
  return <div className="mb-opening" data-stage={stage} onClick={() => stage === 'open' && onContinue()}>
    <div className="mb-table" aria-hidden="true">
      {petals.map(([x, y, r], i) => <Petal key={i} className="mb-table-petal" style={{ left: x + '%', top: y + '%', '--r': r + 'deg' } as CSSProperties} />)}
    </div>
    <div className="mb-stage">
      <div className="mb-box">
        <span className="mb-shadow" aria-hidden="true" />
        <div className="mb-tray" aria-hidden="true">
          <span className="mb-tray-foil" />
          <span className="mb-tray-grid">{trayKinds.map((kind, i) => <span key={kind} className="mb-tray-cell" style={{ '--i': i } as CSSProperties}><Sweet kind={kind} /></span>)}</span>
        </div>
        <div className="mb-lid">
          <div className="mb-lid-front">
            <Corner className="is-tl" /><Corner className="is-tr" /><Corner className="is-bl" /><Corner className="is-br" />
            <span className="mb-band is-v" aria-hidden="true" /><span className="mb-band is-h" aria-hidden="true" />
            <span className="mb-sticker" aria-hidden="true"><small>Freshly made</small><b>Pehla Meetha</b><small>for the wedding</small></span>
            <span className="mb-knot" aria-hidden="true">
              <Bow className="is-lid" />
              <span className="mb-tag"><span className="mb-tag-hole" />{greeting ? <b className="is-for">{greeting}</b> : <>Specially<b>for you</b></>}</span>
            </span>
          </div>
          <div className="mb-lid-inside">
            <span className="mb-lid-paper" aria-hidden="true" />
            <Corner className="is-tl" /><Corner className="is-tr" /><Corner className="is-bl" /><Corner className="is-br" />
            <Varq className="mb-lid-varq" />
            {greeting && <span className="mb-lid-dear">Dear {greeting},</span>}
            <span className="mb-lid-title">{title || 'Wedding Invitation'}</span>
            <span className="mb-lid-names">
              <span className="mb-lid-name" ref={first}>{names[0]}</span>
              {names[1] && <><span className="mb-lid-amp">&amp;</span><span className="mb-lid-name" ref={second}>{names[1]}</span></>}
            </span>
            <span className="mb-lid-date">{date}</span>
          </div>
        </div>
        <button type="button" className="mb-untie" data-open
          onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'open') onContinue() }}
          aria-label={'Untie the ribbon to open the wedding invitation of ' + label} />
      </div>
    </div>
    <p className="mb-hint" aria-live="polite">{ready ? 'Tap anywhere to dig in' : stage === 'closed' ? hint || 'Tap the bow to untie your box of sweets' : 'Untying the ribbon…'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="mb-head" data-reveal>
    {kicker && <p className="mb-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="mb-rule" aria-hidden="true"><i /><Varq className="mb-rule-varq" /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="mb-section mb-countdown" aria-labelledby="mb-count">
    <p className="mb-kicker" id="mb-count" data-reveal>Until the first sweet is shared</p>
    <div className="mb-katli" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label], i) => <div className="mb-katli-piece" key={label} style={{ '--i': i } as CSSProperties}>
        <span className="mb-katli-face"><strong>{value}</strong></span><span className="mb-katli-label">{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="mb-cell mb-person" data-reveal>
    <div className="mb-liner">
      <p className="mb-label">{label}</p>
      {person.honorific && <p className="mb-honorific">{person.honorific}</p>}
      <h3>{person.name}</h3>
      {person.parents && <>
        <span className="mb-dots" aria-hidden="true" />
        <p className="mb-label is-soft">{person.parentLabel}</p>
        <p className="mb-parents">{person.parents}</p>
      </>}
    </div>
  </article>
}

function Layers({ events, content, zone, sharedPlace, bites }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string; bites: boolean }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  const sweets = sweetsFor(events.map(event => iconFor(event, content.events[event.id])))
  const kindOf = new Map(events.map((event, i) => [event.id, sweets[i]]))
  return <ol className="mb-layers">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="mb-layer">
      <p className="mb-layer-band" data-reveal>
        {days.size > 1 && <span className="mb-layer-no">Layer {layers[d] ?? d + 1}</span>}
        <span>{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className={'mb-pieces' + (dayEvents.length === 1 ? ' is-one' : dayEvents.length === 2 ? ' is-two' : '')}>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const kind = kindOf.get(event.id) ?? 'laddoo'
          const link = mapLink(event)
          return <li key={event.id} className="mb-cell mb-piece" data-reveal>
            <div className="mb-piece-sweet">
              <Bite kind={kind} label={event.name} enabled={bites} />
              <p className="mb-flavour">{sweetNames[kind]}</p>
            </div>
            <div className="mb-piece-text">
              <p className="mb-piece-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="mb-piece-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              {!sharedPlace && event.place && <p className="mb-piece-place">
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

export default function MithaiBox({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'pistachio')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [shower, setShower] = useState<Shower[]>([])
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const bites = options.bites !== false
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
  const untie = () => {
    if (still) { finish(); return }
    go('untying')
    later(850, () => { if (stageRef.current === 'untying') go('lifting') })
    later(2250, () => { if (stageRef.current === 'lifting') go('open') })
    later(7400, () => { if (stageRef.current === 'open') finish() })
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
  const share = () => setShower(current => [...current.slice(-12), ...Array.from({ length: 7 }, (_, i) => ({
    id: Date.now() + i, left: 6 + i * 13 + Math.random() * 8, delay: Math.random() * 0.6, time: 2.6 + Math.random() * 1.4,
    spin: Math.random() * 360 - 180, kind: trayKinds[Math.floor(Math.random() * trayKinds.length)],
  }))])

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="mb-section mb-blessing" aria-label="Blessings">
      <div className="mb-cell" data-reveal>
        <div className="mb-liner mb-blessing-liner">
          {content.symbols.length > 0 && <div className="mb-symbols">
            {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
          </div>}
          {content.invocation && <p className="mb-invocation" lang="hi">{content.invocation}</p>}
          {content.shloka && <p className="mb-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
          {content.deity && <div className="mb-grace">
            {content.blessingIntro && <p className="mb-soft">{content.blessingIntro}</p>}
            <p className="mb-caps">{content.deity}</p>
          </div>}
          {content.elders && <div className="mb-grace">
            {content.eldersIntro && <p className="mb-soft">{content.eldersIntro}</p>}
            <p className="mb-elders">{content.elders}</p>
            {content.eldersNote && <p className="mb-note">{content.eldersNote}</p>}
          </div>}
          {(greeting || content.intro) && <span className="mb-rule" aria-hidden="true"><i /><Varq className="mb-rule-varq" /><i /></span>}
          {greeting && <p className="mb-dear">Dear {greeting},</p>}
          {content.intro && <p className="mb-intro">{content.intro}</p>}
        </div>
      </div>
      {photo && <figure className="mb-photo" data-reveal>
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
    </section>,
    hero: () => <section className="mb-hero" aria-label={coupleTitle}>
      <div className="mb-hero-lid" data-reveal>
        <Corner className="is-tl" /><Corner className="is-tr" /><Corner className="is-bl" /><Corner className="is-br" />
        <Bow className="mb-hero-bow" />
        <div className="mb-hero-paper">
          {content.title && <p className="mb-hero-title">{content.title}</p>}
          <h1 className="mb-names">
            <span className="mb-name" ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="mb-amp" aria-hidden="true">&amp;</span><span className="mb-sr"> and </span>
              <span className="mb-name" ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="mb-date">{longDate(page.date)}</p>
          <div className="mb-actions">
            {events.length > 0 && <button type="button" className="mb-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
            {rsvp && <a className="mb-button is-line" href="#rsvp" onClick={toRsvp}>Reply to us</a>}
          </div>
        </div>
      </div>
      <div className="mb-hero-tray" data-reveal>
        {(['laddoo', 'kaju', 'jalebi', 'barfi'] as SweetKind[]).map(kind => <Bite key={kind} kind={kind} label="the couple" enabled={bites} className="mb-hero-sweet" />)}
      </div>
      {bites && <p className="mb-tip" data-reveal>Go on, tap a sweet and take a bite</p>}
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="mb-section" aria-labelledby="mb-couple">
      <Head kicker="The sweetest match" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="mb-couple" />
      <div className={'mb-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="mb-pair-and" aria-hidden="true" data-reveal><span>&amp;</span></p>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="mb-section mb-events" aria-labelledby="mb-events">
      <Head kicker="A sweet for every celebration" title="What’s in the Box" id="mb-events" />
      {sharedPlace && <p className="mb-where" data-reveal>
        {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Layers events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} bites={bites} />
    </section>,
    rsvp: () => rsvp && <section className="mb-section mb-rsvp" id="rsvp" aria-labelledby="mb-rsvp">
      <Head kicker="Shall we save you a piece?" title="Will You Join Us?" id="mb-rsvp" />
      {content.rsvpBy && <p className="mb-lede" data-reveal>Kindly let us know by {longDate(content.rsvpBy)}</p>}
      <div className="mb-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="mb-section" key={i} aria-labelledby={'mb-family-' + i}>
      <Head kicker="Packed with love by" title={family.heading || 'Our Families'} id={'mb-family-' + i} />
      <div className="mb-family">
        {family.cards.map((card, j) => <article className="mb-cell" key={j} data-reveal>
          <div className="mb-liner mb-family-card">
            {card.title && <h3>{card.title}</h3>}
            {card.lines.map((line, k) => <div className="mb-family-line" key={k}>
              {line.relation && <p className="mb-label">{line.relation}</p>}
              {lines(line.names).map(name => <p className="mb-family-name" key={name}>{name}</p>)}
            </div>)}
          </div>
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="mb-section" aria-labelledby="mb-venue">
      <Head kicker="Delivered with love to" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'Where We Gather' : 'What to Wear')} id="mb-venue" />
      <div className="mb-label-card" data-reveal>
        <span className="mb-label-string" aria-hidden="true" />
        <div className="mb-label-rows">
          {places.map(place => <div className="mb-label-row" key={place.place}>
            <p className="mb-label">{places.length > 1 ? 'Venue' : 'Address'}</p>
            {places.length > 1 && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!sharedPlace && places.length > 1 && mapLink(place) && <a className="mb-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="mb-label-row">
            <p className="mb-label">What to wear</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="mb-actions">
          {events.length > 0 && <button type="button" className="mb-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="mb-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="mb-section" aria-labelledby="mb-contacts">
      <Head kicker="Questions? We’re a call away" title="Ring the Family" id="mb-contacts" />
      <div className="mb-contacts">
        {content.contacts.map(contact => <article className="mb-cell" key={contact.name + contact.phone} data-reveal>
          <div className="mb-liner mb-contact">
            <h3>{contact.name}</h3>
            {contact.role && <p className="mb-label">{contact.role}</p>}
            <div className="mb-contact-actions">
              <a className="mb-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="mb-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="mb-section mb-closing" aria-label="Closing">
      <div className="mb-closing-box" data-reveal>
        <span className="mb-band is-v" aria-hidden="true" /><span className="mb-band is-h" aria-hidden="true" />
        <Bow className="mb-closing-bow" />
        <div className="mb-closing-paper">
          {content.closing && <p className="mb-closing-line">{content.closing}</p>}
          <p className="mb-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
          <p className="mb-soft">Come hungry, leave happy.</p>
          {content.hosts && <div className="mb-hosts">
            {content.regardsIntro && <p className="mb-soft">{content.regardsIntro}</p>}
            <p className="mb-elders">{content.hosts}</p>
          </div>}
        </div>
      </div>
      {options.sweetShower !== false && !still && <button type="button" className="mb-button is-share" data-reveal onClick={share}>
        {Icon.sparkle}Share the Sweets
      </button>}
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-mithai-box" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={untie} onContinue={finish} />}
    <div className="mb-backdrop" aria-hidden="true" />
    <div className="mb-walls" aria-hidden="true" />
    {preview && <p className="mb-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="mb-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {shower.map(piece => <div className="mb-falling" key={piece.id} aria-hidden="true"
      style={{ left: piece.left + '%', '--dl': piece.delay + 's', '--t': piece.time + 's', '--spin': piece.spin + 'deg' } as CSSProperties}
      onAnimationEnd={event => { if (event.target === event.currentTarget) setShower(current => current.filter(item => item.id !== piece.id)) }}>
      <Sweet kind={piece.kind} />
    </div>)}

    {music.available && open && <button type="button" className={'mb-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
