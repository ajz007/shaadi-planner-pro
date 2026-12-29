import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { EventArt, Icon, Medallion } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, usePetals, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { Balcao, Bougainvillea, ShellWindow, hiddenCount, rosetteTurn, tileVars } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Rufina:wght@400;700&family=Satisfy&family=DM+Sans:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-goan-azulejo-locked'

type Stage = 'closed' | 'turning' | 'turned' | 'leaving' | 'done'
type Wall = { s: number; cols: number; rows: number; x: number; y: number; c0: number; r0: number; pc: number; pr: number }

const css = (vars: Record<string, string | number>) => vars as CSSProperties
const ordinal = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']

// Lays the tile wall over the screen: whole tiles, centred, with a framed
// panel in the middle where the names appear.
function measure(): Wall {
  const w = window.innerWidth, h = window.innerHeight
  const phone = w < 640
  const s = phone ? w / 6 : Math.min(124, Math.max(84, Math.round(Math.min(w, h * 1.2) / 8)))
  const cols = phone ? 6 : Math.ceil(w / s), rows = Math.ceil(h / s)
  const pc = phone ? 6 : Math.min(cols, cols % 2 ? 7 : 8)
  const pr = Math.max(4, phone ? Math.min(9, rows - 3) : Math.min(rows - 2, 7))
  return { s, cols, rows, x: (w - cols * s) / 2, y: (h - rows * s) / 2, c0: Math.floor((cols - pc) / 2), r0: Math.floor((rows - pr) / 2), pc, pr }
}

function useWall() {
  const [wall, setWall] = useState(measure)
  useEffect(() => {
    let frame = 0
    const resize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setWall(measure())) }
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize) }
  }, [])
  return wall
}

// A painted border of small tiles around a plaque or panel.
function Frame({ vine }: { vine?: boolean }) {
  return <span className={'az-frame' + (vine ? ' is-vine' : '')} aria-hidden="true"><i className="is-t" /><i className="is-r" /><i className="is-b" /><i className="is-l" />
    <b className="is-tl" /><b className="is-tr" /><b className="is-br" /><b className="is-bl" /></span>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const wall = useWall()
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const tiles = useMemo(() => {
    const { cols, rows, c0, r0, pc, pr } = wall
    const cx = c0 + pc / 2 - .5, cy = r0 + pr / 2 - .5
    let seed = 41
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    return Array.from({ length: cols * rows }, (_, i) => {
      const r = Math.floor(i / cols), c = i % cols
      const inside = c >= c0 && c < c0 + pc && r >= r0 && r < r0 + pr
      const edgeRow = r === r0 || r === r0 + pr - 1, edgeCol = c === c0 || c === c0 + pc - 1
      const back = !inside ? 'star' : edgeRow && edgeCol ? 'corner' : edgeRow ? 'edge-h' : edgeCol ? 'edge-v' : 'glaze'
      return { back, turn: rosetteTurn(r, c), delay: Math.hypot(c - cx, (r - cy) * .9) * .085 + random() * .08, worn: random() < .14 }
    })
  }, [wall])
  const initials = names.filter(Boolean).map(name => name.charAt(0).toUpperCase())
  const sign = css({
    left: wall.x + (wall.c0 + 1) * wall.s + 'px', top: wall.y + (wall.r0 + 1) * wall.s + 'px',
    width: (wall.pc - 2) * wall.s + 'px', height: (wall.pr - 2) * wall.s + 'px',
  })
  const opened = stage !== 'closed'
  return <div className="az-opening" data-stage={stage} onClick={() => (stage === 'turning' || stage === 'turned') && onContinue()}>
    <div className="az-wall" aria-hidden="true" style={css({
      left: wall.x + 'px', top: wall.y + 'px', '--s': wall.s + 'px', gridTemplateColumns: `repeat(${wall.cols}, ${wall.s}px)`,
    })}>
      {tiles.map((tile, i) => <span key={i} className={'az-tile is-' + tile.back + (tile.worn ? ' is-worn' : '')}
        style={css({ '--d': tile.delay.toFixed(3) + 's', '--r': tile.turn + 'deg' })}>
        <i className="az-face" /><i className="az-face is-back" />
      </span>)}
    </div>
    <span className="az-glint" aria-hidden="true" />
    <Bougainvillea className="az-open-vine is-tl" seed={5} />
    <Bougainvillea className="az-open-vine is-br" seed={9} />

    <div className="az-sign" style={{ ...sign, '--s': wall.s + 'px' } as CSSProperties}>
      <div className="az-sign-text" aria-hidden={!opened}>
        {greeting && <span className="az-sign-dear">Dear {greeting},</span>}
        {title && <span className="az-sign-title">{title}</span>}
        <span className="az-sign-names">
          <span className="az-sign-name" ref={first}>{names[0]}</span>
          {names[1] && <><span className="az-sign-amp">&amp;</span><span className="az-sign-name" ref={second}>{names[1]}</span></>}
        </span>
        <span className="az-sign-date">{date}</span>
      </div>
      <button type="button" className="az-plaque" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
        aria-label={'Turn the tiles to open the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
        <Frame />
        <span className="az-plaque-nails" aria-hidden="true" />
        {greeting && <span className="az-plaque-dear">Dear {greeting},</span>}
        <span className="az-plaque-mono">{initials[0]}{initials[1] && <><em>&amp;</em>{initials[1]}</>}</span>
        <span className="az-plaque-cta">{Icon.hand}Turn the tiles</span>
      </button>
    </div>
    <p className="az-hint" aria-live="polite">{opened ? 'Tap anywhere to come inside' : hint || 'Tap the plaque to turn the tiles'}</p>
  </div>
}

function Head({ kicker, title, id }: { kicker: string; title: string; id: string }) {
  return <header className="az-head" data-reveal>
    <p className="az-kicker">{kicker}</p>
    <h2 id={id}>{title}</h2>
    <span className="az-rule" aria-hidden="true"><i /><i /><i /></span>
  </header>
}

// A row of tiles with something else painted on the back; a tap turns one over.
function TileStrip({ live, seed }: { live: boolean; seed: number }) {
  const [turned, setTurned] = useState<number[]>([])
  const spin = (event: MouseEvent) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>('[data-i]')
    if (!tile) return
    const i = Number(tile.dataset.i)
    setTurned(current => current.includes(i) ? current.filter(n => n !== i) : [...current, i])
  }
  return <div className="az-strip" data-reveal>
    <div className={'az-strip-row' + (live ? ' is-live' : '')} aria-hidden="true" onClick={live ? spin : undefined}>
      {Array.from({ length: 7 }, (_, i) => <span key={i} data-i={i} className={'az-spin' + (turned.includes(i) ? ' is-turned' : '')}
        style={css({ '--h': `var(--az-p-h${(i + seed) % hiddenCount})` })}>
        <i className="az-face" /><i className="az-face is-back" />
      </span>)}
    </div>
    {live && <p className="az-strip-hint">Tap a tile to see what is painted underneath</p>}
  </div>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="az-band az-countdown" aria-labelledby="az-count">
    <Head kicker="Until the music starts" title="Counting the Sunny Days" id="az-count" />
    <div className="az-ctiles" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label]) => <div className="az-ccell" key={label}>
        <div className="az-ctile"><strong>{String(value).padStart(2, '0')}</strong></div><span>{label}</span>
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
  return <ol className="az-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="az-day">
      <p className="az-street" data-reveal><span>Day {ordinal[d] ?? d + 1}</span>{dayLabel(dayEvents[0].startsAt, zone)}</p>
      <ol className="az-plaques">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="az-fn" data-reveal>
            <Frame />
            <span className="az-fn-icon"><EventArt icon={iconFor(event, style)} /></span>
            <h3>{event.name}</h3>
            {style?.subtitle && <p className="az-fn-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
            <p className="az-fn-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
            {!sharedPlace && event.place && <p className="az-fn-place">
              {Icon.pin}<span>{event.place}</span>
              {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
            </p>}
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function GoanAzulejo({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'azul')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const petals = useRef<HTMLCanvasElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  usePetals(petals, open && options.petals !== false, palette)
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
  const turnTiles = () => {
    if (still) { finish(); return }
    go('turning')
    later(2300, () => { if (stageRef.current === 'turning') go('turned') })
    later(6400, () => { if (stageRef.current === 'turned') finish() })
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
  const spin = options.spinTiles !== false

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="az-band az-blessing" aria-label="Blessings">
      <div className="az-panel" data-reveal>
        <Frame vine />
        {content.symbols.length > 0 && <div className="az-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="az-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="az-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="az-grace">
          {content.blessingIntro && <p className="az-soft">{content.blessingIntro}</p>}
          <p className="az-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="az-grace">
          {content.eldersIntro && <p className="az-soft">{content.eldersIntro}</p>}
          <p className="az-elders">{content.elders}</p>
          {content.eldersNote && <p className="az-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="az-rule" aria-hidden="true"><i /><i /><i /></span>}
        {greeting && <p className="az-dear">Dear {greeting},</p>}
        {content.intro && <p className="az-intro">{content.intro}</p>}
        {photo && <figure className="az-photo">
          <Frame />
          <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        </figure>}
      </div>
    </section>,
    hero: () => <section className="az-band az-hero" aria-label={coupleTitle}>
      <div className="az-facade">
        <ShellWindow className="az-win is-l" /><ShellWindow className="az-win is-r" />
        <div className="az-nameplate" data-reveal>
          <Frame vine />
          {content.title && <p className="az-hero-title">{content.title}</p>}
          <h1 className="az-names">
            <span className="az-name" ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="az-amp" aria-hidden="true">&amp;</span><span className="az-sr"> and </span>
              <span className="az-name" ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="az-date">{longDate(page.date)}</p>
        </div>
        <div className="az-actions" data-reveal>
          {events.length > 0 && <button type="button" className="az-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
          {rsvp && <a className="az-button is-line" href="#rsvp" onClick={toRsvp}>{Icon.sparkle}Send Your Reply</a>}
        </div>
      </div>
      <div className="az-porch" aria-hidden="true">
        <Bougainvillea className="az-porch-vine is-l" seed={13} />
        <Bougainvillea className="az-porch-vine is-r" seed={21} />
        <Balcao className="az-balcao" />
      </div>
      <TileStrip live={spin} seed={0} />
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="az-band az-couple" aria-labelledby="az-couple">
      <Head kicker="Waving from the window" title="The Two of Us" id="az-couple" />
      <div className="az-windows">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="az-windows-and" aria-hidden="true" data-reveal>&amp;</p>}
          <article className="az-window" data-reveal>
            <p className="az-kicker">{label}</p>
            {person.honorific && <p className="az-honorific">{person.honorific}</p>}
            <h3>{person.name}</h3>
            {person.parents && <>
              <p className="az-label">{person.parentLabel}</p>
              <p className="az-parents">{person.parents}</p>
            </>}
          </article>
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="az-band az-events" aria-labelledby="az-events">
      <Head kicker="Come early, stay late" title="The Celebrations" id="az-events" />
      {sharedPlace && <p className="az-allat" data-reveal>
        {Icon.pin}<span>Everything happens at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Functions events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="az-band az-rsvp" id="rsvp" aria-labelledby="az-rsvp">
      <div className="az-panel" data-reveal>
        <Frame vine />
        <Head kicker="Save us a seat on the balcão" title="Will You Come?" id="az-rsvp" />
        {content.rsvpBy && <p className="az-lede">Please tell us by {longDate(content.rsvpBy)}</p>}
        <div className="az-rsvp-body">{rsvp}</div>
      </div>
    </section>,
    family: () => content.families.map((family, i) => <section className="az-band az-family" key={i} aria-labelledby={'az-family-' + i}>
      <div className="az-panel" data-reveal>
        <Frame vine />
        <Head kicker="The whole house is waiting" title={family.heading || 'With Love from Our Families'} id={'az-family-' + i} />
        <div className="az-family-cards">
          {family.cards.map((card, j) => <article className="az-family-card" key={j}>
            {card.title && <h3>{card.title}</h3>}
            {card.lines.map((line, k) => <div className="az-family-line" key={k}>
              {line.relation && <p className="az-label">{line.relation}</p>}
              {lines(line.names).map(name => <p className="az-family-name" key={name}>{name}</p>)}
            </div>)}
          </article>)}
        </div>
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="az-band az-venue" aria-labelledby="az-venue">
      <Head kicker="Look for the house with the flowers" title={places.length > 1 ? 'Where to Find Us' : 'Where We Celebrate'} id="az-venue" />
      <div className="az-houses">
        {places.map(place => <article className="az-house" key={place.place} data-reveal>
          <div className="az-houseplate"><Frame /><h3>{place.place}</h3></div>
          {place.address && <p className="az-address">{place.address}</p>}
          {!singlePlace && mapLink(place) && <a className="az-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </article>)}
      </div>
      <div className="az-actions" data-reveal>
        {events.length > 0 && <button type="button" className="az-button" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {singlePlace && mapLink(places[0]) && <a className="az-button is-line" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
      {content.dressCode && <div className="az-dress" data-reveal>
        <p className="az-kicker">What to wear</p>
        <p>{content.dressCode}</p>
      </div>}
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="az-band az-contacts" aria-labelledby="az-contacts">
      <div className="az-panel" data-reveal>
        <Frame vine />
        <Head kicker="Ring the bell anytime" title="Call the Family" id="az-contacts" />
        <div className="az-contact-list">
          {content.contacts.map(contact => <article className="az-contact" key={contact.name + contact.phone}>
            <h3>{contact.name}</h3>
            {contact.role && <p className="az-label">{contact.role}</p>}
            <div className="az-contact-actions">
              <a className="az-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="az-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </article>)}
        </div>
      </div>
    </section>,
    closing: () => <section className="az-band az-closing" aria-label="Closing">
      <div className="az-arch" aria-hidden="true">
        <Bougainvillea className="az-arch-vine is-l" seed={17} /><Bougainvillea className="az-arch-vine is-r" seed={29} />
      </div>
      {content.closing && <p className="az-closing-line" data-reveal>{content.closing}</p>}
      <p className="az-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
      <p className="az-soft" data-reveal>The door is open and the porch is swept. See you there.</p>
      {content.hosts && <div className="az-hosts" data-reveal>
        {content.regardsIntro && <p className="az-soft">{content.regardsIntro}</p>}
        <p className="az-elders">{content.hosts}</p>
      </div>}
      <TileStrip live={spin} seed={3} />
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-goan-azulejo" data-palette={palette} data-stage={stage} style={tileVars}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={turnTiles} onContinue={finish} />}
    {preview && <p className="az-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="az-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      <span className="az-plinth" aria-hidden="true" />
    </Container>
    <canvas ref={petals} className="az-petals" aria-hidden="true" />

    {music.available && open && <button type="button" className={'az-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
