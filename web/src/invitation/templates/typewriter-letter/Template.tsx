import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { CoffeeRing, Envelope, FountainPen, Pencil, KEY_COUNT, PaperClip, PencilArrow, PencilLoop, PencilMap, PencilWave, PressedFlower, Scissors, Typewriter } from './art'
import type { FlowerKind } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Cutive+Mono&family=Courier+Prime:ital,wght@0,400;0,700;1,400&family=Caveat:wght@500;600&family=Mrs+Saint+Delafield&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-typewriter-letter-locked'
const dayWords = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']
const flowers: FlowerKind[] = ['daisy', 'fern', 'sprig']

type Stage = 'closed' | 'typing' | 'typed' | 'leaving' | 'done'
type Kind = 'dear' | 'title' | 'names' | 'line' | 'date'
type Line = { kind: Kind; text: string; slots: number; scale: number }
type Step = { line: number; col: number }

// A small, steady wobble per character, like a worn ribbon striking unevenly.
const wobble = (text: string, i: number) => (text.charCodeAt(i) * 7 + i * 3) % 4

// Text that types itself in, one character at a time, once its section is in
// view (the parent gets .is-in from useReveal). Screen readers get plain text.
function Typed({ text, start = 0 }: { text: string; start?: number }) {
  let index = start
  return <><span className="tl-sr">{text}</span><span className="tl-typed" aria-hidden="true">
    {text.split(/(\s+)/).map((word, w) => /^\s+$/.test(word) ? <Fragment key={w}>{word}</Fragment>
      : <span className="tl-word" key={w}>{[...word].map((char, c) => {
        const i = index++
        return <span key={c} className={'tl-ch is-v' + wobble(word, c)} style={{ '--i': i } as CSSProperties}>{char}</span>
      })}</span>)}
    <span className="tl-caret" style={{ '--i': index } as CSSProperties} />
  </span></>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const nameRef = useRef<HTMLSpanElement>(null)
  const coupleLine = names[0] + (names[1] ? ' & ' + names[1] : '')
  useFitText(nameRef, coupleLine)
  const paperLines = useMemo(() => {
    const list: Line[] = []
    if (greeting) list.push({ kind: 'dear', text: 'Dear ' + greeting + ',', slots: 1, scale: 1 })
    if (title) list.push({ kind: 'title', text: title.toUpperCase(), slots: 1, scale: 1 })
    list.push({ kind: 'names', text: coupleLine, slots: 2, scale: 2 })
    list.push({ kind: 'line', text: names[1] ? 'are getting married' : 'is getting married', slots: 1, scale: 1 })
    list.push({ kind: 'date', text: date, slots: 1, scale: 1 })
    return list
  }, [greeting, title, coupleLine, names, date])
  const first = paperLines[0].kind === 'dear' ? 1 : 0
  // Every keystroke and carriage return, in order.
  const steps = useMemo(() => {
    const list: Step[] = []
    for (let line = first; line < paperLines.length; line++) {
      list.push({ line, col: 0 })
      for (let col = 1; col <= paperLines[line].text.length; col++) list.push({ line, col })
    }
    return list
  }, [paperLines, first])
  const [at, setAt] = useState(-1)
  useEffect(() => {
    if (stage !== 'typing') return
    // The whole sheet types in about two seconds, so the page is ready by the
    // time the studio preview taps to continue.
    const chars = steps.length - (paperLines.length - first)
    const pace = Math.max(16, Math.min(48, (1950 - (paperLines.length - first) * 120) / Math.max(chars, 1)))
    let i = -1, timer = 0
    const next = () => {
      i++
      setAt(i)
      if (i >= steps.length - 1) return
      timer = window.setTimeout(next, steps[i + 1].col === 0 ? 130 : pace)
    }
    timer = window.setTimeout(next, 120)
    return () => clearTimeout(timer)
  }, [stage, steps, paperLines.length, first])

  const finished = stage === 'typed' || stage === 'leaving'
  const step: Step = finished ? { line: paperLines.length - 1, col: paperLines[paperLines.length - 1].text.length }
    : stage === 'typing' && at >= 0 ? steps[Math.min(at, steps.length - 1)] : { line: first ? 0 : -1, col: 0 }
  const typedUpTo = (line: number) => line < first || line < step.line ? Infinity : line === step.line ? step.col : 0
  let below = 0
  for (let line = Math.max(step.line, 0) + 1; line < paperLines.length; line++) below += paperLines[line].slots
  if (step.line < 0) below += paperLines[0].slots
  const current = paperLines[Math.max(step.line, 0)]
  // The carriage moves so the character being typed sits under the type guide.
  const shift = stage === 'typing' && at >= 0 ? -(step.col - current.text.length / 2) * .6 * current.scale : 0
  const keystroke = stage === 'typing' && at >= 0 && step.col > 0 ? at : 0
  const char = keystroke ? current.text.charCodeAt(step.col - 1) : 0
  const pressed = !keystroke ? -2 : current.text[step.col - 1] === ' ' ? -1 : (char * 13 + step.col) % KEY_COUNT

  return <div className="tl-opening" data-stage={stage} onClick={() => stage !== 'closed' && onContinue()}>
    <span className="tl-lamp" aria-hidden="true" />
    <div className="tl-props" aria-hidden="true">
      <CoffeeRing className="is-desk" /><Pencil className="is-desk" />
      <PressedFlower kind="daisy" className="is-desk" /><Envelope className="is-desk" />
    </div>
    <div className="tl-desk">
      <div className="tl-feed"><div className="tl-clipper">
        <div className="tl-paper" style={{ '--below': below, '--shift': shift.toFixed(2) } as CSSProperties} aria-hidden="true">
          {paperLines.map((line, l) => {
            const upTo = typedUpTo(l)
            return <p key={line.kind} className={'tl-paper-line is-' + line.kind} style={{ '--slots': line.slots } as CSSProperties}>
              <span ref={line.kind === 'names' ? nameRef : undefined}>
                {line.kind === 'dear' ? line.text
                  : [...line.text].map((ch, c) => <span key={c} className={'tl-ch is-v' + wobble(line.text, c) + (c < upTo ? ' is-on' : '')}>{ch}</span>)}
              </span>
            </p>
          })}
        </div>
      </div></div>
      <button type="button" className="tl-machine" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
        aria-label={'Type out the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
        <Typewriter pressed={pressed} stroke={keystroke} />
        <span className="tl-machine-tag">{Icon.hand}Press a key</span>
      </button>
    </div>
    <p className="tl-hint" aria-live="polite">{finished ? 'Tap anywhere to read the whole letter'
      : stage === 'typing' ? 'Typing…' : hint || 'Press a key and we’ll type it out for you'}</p>
  </div>
}

function Head({ title, note, id, flip }: { title: string; note?: string; id: string; flip?: boolean }) {
  return <header className={'tl-head' + (flip ? ' is-flip' : '')} data-reveal>
    <h2 id={id}><Typed text={title} /></h2>
    {note && <p className="tl-note">{note}<PencilArrow className="tl-note-arrow" /></p>}
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const part = (value: number, one: string, many: string) => <><b className="tl-num">{String(value).padStart(2, '0')}</b> {value === 1 ? one : many}</>
  return <section className="tl-section tl-ps" aria-labelledby="tl-ps">
    <p data-reveal><span className="tl-ps-mark" id="tl-ps">P.S.</span>{' '}
      <span role="timer" aria-live="off">Only {part(time.days, 'day', 'days')}, {part(time.hours, 'hour', 'hours')}, {part(time.minutes, 'minute', 'minutes')} and{' '}
        {part(time.seconds, 'second', 'seconds')} to go.</span> We are counting every one of them.</p>
    <p className="tl-note is-ps" data-reveal>see you very soon!</p>
  </section>
}

function Itinerary({ events, content, zone, sharedPlace, keepsakes }: {
  events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string; keepsakes: boolean
}) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="tl-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className={'tl-slip' + (d % 2 ? ' is-odd' : '')} data-reveal>
      <PaperClip className={d % 2 ? 'is-right' : 'is-left'} />
      {keepsakes && d % 2 === 0 && <PressedFlower kind={flowers[(d / 2) % flowers.length]} className="tl-slip-flower" />}
      <p className="tl-slip-day"><span>Day {dayWords[d] ?? d + 1}</span>{dayLabel(dayEvents[0].startsAt, zone)}</p>
      <ol className="tl-rows">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="tl-row">
            <p className="tl-row-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
            <div className="tl-row-body">
              <h3><EventArt icon={iconFor(event, style)} /><span>{event.name}</span></h3>
              {style?.subtitle && <p className="tl-row-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              {!sharedPlace && event.place && <p className="tl-row-place">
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

export default function TypewriterLetter({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'cream-ink')
  const keepsakes = options.keepsakes !== false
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
    later(still ? 0 : 800, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 850, music.start)
  }
  const type = () => {
    if (still) { finish(); return }
    go('typing')
    later(2350, () => { if (stageRef.current === 'typing') go('typed') })
    later(7300, () => { if (stageRef.current === 'typed') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const singlePlace = sharedPlace || (places.length === 1 ? places[0].place : '')
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['the bride', content.bride], ['the groom', content.groom]] : [['the groom', content.groom], ['the bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const photo = coverPhotoSrc(page.design)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || photo || greeting)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="tl-section tl-blessing" aria-label="Blessings">
      {content.symbols.length > 0 && <div className="tl-stamps" data-reveal>
        {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
      </div>}
      {content.invocation && <p className="tl-invocation" lang="hi" data-reveal>{content.invocation}</p>}
      {content.shloka && <p className="tl-shloka" lang="sa" data-reveal>{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {content.deity && <div className="tl-grace" data-reveal>
        {content.blessingIntro && <p>{content.blessingIntro}</p>}
        <p className="tl-caps">{content.deity}</p>
      </div>}
      {content.elders && <div className="tl-grace" data-reveal>
        {content.eldersIntro && <p>{content.eldersIntro}</p>}
        <p className="tl-caps">{content.elders}</p>
        {content.eldersNote && <p className="tl-note is-inline">{content.eldersNote}</p>}
      </div>}
      {(greeting || content.intro) && <div className="tl-salute" data-reveal>
        {greeting && <p className="tl-dear">Dear {greeting},</p>}
        {content.intro && <p className="tl-intro">{content.intro}</p>}
      </div>}
      {photo && <figure className="tl-photo" data-reveal>
        <PaperClip className="is-photo" />
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        <figcaption className="tl-note is-inline">the two of us</figcaption>
      </figure>}
    </section>,
    hero: () => <section className="tl-section tl-hero" aria-label={coupleTitle}>
      {content.title && <p className="tl-hero-title" data-reveal><Typed text={content.title} /></p>}
      <h1 className="tl-names" data-reveal>
        <span className="tl-name" ref={firstName}>{names[0]}</span>
        {names[1] && <><span className="tl-amp" aria-hidden="true">&amp;</span><span className="tl-sr"> and </span>
          <span className="tl-name" ref={secondName}>{names[1]}</span></>}
      </h1>
      <div className="tl-date-wrap" data-reveal>
        <p className="tl-date">{longDate(page.date)}</p>
        <PencilLoop className="tl-date-loop" />
        <p className="tl-note is-date">circle this one!</p>
      </div>
      <div className="tl-actions" data-reveal>
        {events.length > 0 && <button type="button" className="tl-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
        {rsvp && <a className="tl-button is-line" href="#rsvp" onClick={toRsvp}>{Icon.chat}Write Back</a>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="tl-section tl-couple" aria-labelledby="tl-couple">
      <Head title="About the two of us" note="you know them already, but still" id="tl-couple" />
      <div className="tl-pair">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="tl-pair-and" aria-hidden="true" data-reveal>&amp;</p>}
          <article className="tl-person" data-reveal>
            <p className="tl-note is-label">{label}</p>
            {person.honorific && <p className="tl-honorific">{person.honorific}</p>}
            <h3>{person.name}</h3>
            <PencilWave className="tl-person-wave" />
            {person.parents && <>
              <p className="tl-label">{person.parentLabel}</p>
              <p className="tl-parents">{person.parents}</p>
            </>}
          </article>
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="tl-section tl-events" aria-labelledby="tl-events">
      <Head title="The itinerary" note="every day is a reason to dress up" id="tl-events" flip />
      {sharedPlace && <p className="tl-allat" data-reveal>
        {Icon.pin}<span>All of it happens at <strong>{sharedPlace}</strong>.</span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Itinerary events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} keepsakes={keepsakes} />
    </section>,
    rsvp: () => rsvp && <section className="tl-section tl-rsvp" id="rsvp" aria-labelledby="tl-rsvp">
      <div className="tl-tear" aria-hidden="true"><Scissors /><span /></div>
      <Head title="Please write back" note="it would make our day" id="tl-rsvp" />
      {content.rsvpBy && <p className="tl-lede" data-reveal>Kindly reply by {longDate(content.rsvpBy)}.</p>}
      <div className="tl-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="tl-section tl-family" key={i} aria-labelledby={'tl-family-' + i}>
      <Head title={family.heading || 'With love from home'} note="everyone at home sends their love" id={'tl-family-' + i} flip={i % 2 === 0} />
      <div className="tl-family-cards">
        {family.cards.map((card, j) => <article className="tl-family-card" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="tl-family-line" key={k}>
            {line.relation && <p className="tl-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="tl-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="tl-section tl-venue" aria-labelledby="tl-venue">
      <Head title="How to find us" note="X marks the spot" id="tl-venue" />
      <div className="tl-venue-grid">
        <div className="tl-addresses">
          {places.map(place => <article className="tl-address" key={place.place} data-reveal>
            <h3>{place.place}</h3>
            {place.address && <p>{place.address}</p>}
            {!singlePlace && mapLink(place) && <a className="tl-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </article>)}
        </div>
        {places.length > 0 && <PencilMap className="tl-venue-map" />}
      </div>
      <div className="tl-actions" data-reveal>
        {events.length > 0 && <button type="button" className="tl-button" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {singlePlace && mapLink(places[0]) && <a className="tl-button is-line" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
      {content.dressCode && <p className="tl-nb" data-reveal><b>N.B.</b> {content.dressCode}</p>}
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="tl-section tl-contacts" aria-labelledby="tl-contacts">
      <Head title="If you need anything" note="call us, any hour" id="tl-contacts" flip />
      <ul className="tl-directory">
        {content.contacts.map(contact => <li className="tl-contact" key={contact.name + contact.phone} data-reveal>
          <div className="tl-contact-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="tl-label">{contact.role}</p>}
          </div>
          <div className="tl-contact-actions">
            <a className="tl-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="tl-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </section>,
    closing: () => <section className="tl-section tl-closing" aria-label="Closing">
      {content.closing && <p className="tl-closing-line" data-reveal>{content.closing}.</p>}
      <div className="tl-signoff" data-reveal>
        <p>{content.regardsIntro || 'With all our love'},</p>
        {content.hosts && <p className="tl-hosts">{content.hosts}</p>}
      </div>
      <div className="tl-sign" data-reveal>
        <p className="tl-signature"><span className="tl-win"><span>{names[0]}{names[1] && <> &amp; {names[1]}</>}</span></span></p>
        <span className="tl-sign-line" aria-hidden="true" />
        <FountainPen className="tl-sign-pen" />
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-typewriter-letter" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={type} onContinue={finish} />}
    {preview && <p className="tl-preview">Preview · This is how your guests will see the invitation</p>}
    <div className="tl-desk-props" aria-hidden="true">
      <Envelope className="is-side" /><Pencil className="is-side" />
      {keepsakes && <><PressedFlower kind="fern" className="is-side" /><CoffeeRing className="is-side" /></>}
    </div>
    <Container className="tl-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <article className="tl-sheet">
        {keepsakes && <div className="tl-deco" aria-hidden="true">
          <CoffeeRing className="is-top" /><CoffeeRing className="is-bottom" />
        </div>}
        {keepsakes && <PressedFlower kind="sprig" className="tl-sheet-flower" />}
        <PaperClip className="is-sheet" />
        <p className="tl-re" data-reveal><b>Re:</b> a wedding, and you</p>
        {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      </article>
    </Container>

    {music.available && open && <button type="button" className={'tl-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
