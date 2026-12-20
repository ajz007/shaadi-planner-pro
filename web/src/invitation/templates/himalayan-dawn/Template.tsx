import { Fragment, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'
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
import { Cairn, Hills, Peak, Profile, RidgeBand, SnowRange, Summit } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Libre+Caslon+Display&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Outfit:wght@300;400;500;600&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-himalayan-dawn-locked'

type Stage = 'closed' | 'rising' | 'risen' | 'leaving' | 'done'
type Echo = { id: number; tilt: number }

const two = (n: number) => String(n).padStart(2, '0')
const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven']

// The signature touch: as the guest scrolls, the sky warms (--hd-p, 0 to 1)
// and every ridge band drifts at its own depth (--d, its distance from the
// middle of the screen). Only CSS variables change; transforms do the rest.
function useMountainScroll(root: RefObject<HTMLDivElement | null>, active: boolean) {
  useEffect(() => {
    const element = root.current
    if (!element || !active || reducedMotion()) return
    let frame = 0
    const update = () => {
      frame = 0
      const height = window.innerHeight
      const max = Math.max(1, document.documentElement.scrollHeight - height)
      element.style.setProperty('--hd-p', Math.min(1, window.scrollY / max).toFixed(3))
      element.querySelectorAll<HTMLElement>('[data-parallax]').forEach(band => {
        const box = band.getBoundingClientRect()
        if (box.bottom < -200 || box.top > height + 200) return
        band.style.setProperty('--d', ((box.top + box.height / 2 - height / 2) / height).toFixed(3))
      })
    }
    const queue = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', queue, { passive: true })
    window.addEventListener('resize', queue)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', queue); window.removeEventListener('resize', queue) }
  }, [root, active])
}

function Landscape() {
  return <>
    <span className="hd-sun-wrap"><span className="hd-sun" /></span>
    <SnowRange className="hd-layer is-0" />
    <Hills layer={0} className="hd-layer is-1" />
    <span className="hd-mist is-high" />
    <Hills layer={1} className="hd-layer is-2" />
    <Hills layer={2} className="hd-layer is-3" />
    <span className="hd-mist is-low" />
    <Hills layer={3} className="hd-layer is-4" />
  </>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const label = names.filter(Boolean).join(' and ')
  return <div className="hd-opening" data-stage={stage} onClick={() => stage === 'risen' && onContinue()}>
    <span className="hd-sky is-night" aria-hidden="true" />
    <span className="hd-sky is-dawn" aria-hidden="true" />
    <span className="hd-sky is-morning" aria-hidden="true" />
    <span className="hd-stars" aria-hidden="true" />
    <div className="hd-op-land" aria-hidden="true"><Landscape /><span className="hd-night" /></div>
    <div className="hd-op-pre">
      {greeting && <p className="hd-op-dear">Dear {greeting},</p>}
      <p className="hd-op-title">{title || 'Wedding Invitation'}</p>
      <p className="hd-op-wait">A new day is about to begin</p>
      <p className="hd-op-pill"><span className="hd-op-hint-sun" />{hint || 'Tap to watch the sun rise'}</p>
    </div>
    <div className="hd-op-text">
      {greeting && <p className="hd-op-dear">Dear {greeting},</p>}
      <p className="hd-op-title">{title || 'Wedding Invitation'}</p>
      <p className="hd-op-names">
        <span className="hd-op-name" ref={first}>{names[0]}</span>
        {names[1] && <><span className="hd-op-amp">&amp;</span><span className="hd-op-name" ref={second}>{names[1]}</span></>}
      </p>
      <p className="hd-op-date">{date}</p>
      <p className="hd-op-next">Tap anywhere to begin the journey</p>
    </div>
    <button type="button" className="hd-op-button" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'risen') onContinue() }}
      aria-label={'Watch the sun rise and open the wedding invitation of ' + label}>
      <span className="hd-sr" aria-live="polite">{stage === 'closed' ? '' : 'The sun has risen. Tap anywhere to continue.'}</span>
    </button>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="hd-head" data-reveal>
    {kicker && <p className="hd-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Profile />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[String(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="hd-section hd-countdown" aria-labelledby="hd-count">
    <p className="hd-kicker" id="hd-count" data-reveal>Every step brings us closer</p>
    <div className="hd-peaks" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label], i) => <div className="hd-peak-cell" key={label} style={{ '--i': i } as CSSProperties}>
        <Peak />
        <strong>{value}</strong>
        <span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="hd-card hd-person" data-reveal>
    <p className="hd-label">{label}</p>
    {person.honorific && <p className="hd-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="hd-person-parents">
      <p className="hd-label is-soft">{person.parentLabel}</p>
      <p className="hd-parents">{person.parents}</p>
    </div>}
  </article>
}

function Trail({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="hd-trail">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="hd-day">
      <p className="hd-day-sign" data-reveal>
        <span className="hd-day-no">Day {words[d] ?? d + 1}</span>
        <span className="hd-day-date">{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className="hd-stops">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          number++
          const top = number === events.length && events.length > 1
          return <li key={event.id} className={'hd-stop' + (number % 2 ? ' is-odd' : ' is-even') + (top ? ' is-top' : '')} data-reveal>
            <span className="hd-marker" aria-hidden="true">
              {top ? <Summit /> : <><Cairn /><span className="hd-marker-no">{number}</span></>}
            </span>
            <div className="hd-card hd-stop-card">
              <p className="hd-stop-camp">{top ? 'The summit' : 'Camp ' + (words[number - 1] ?? number)}</p>
              <div className="hd-stop-row">
                <span className="hd-stop-icon"><EventArt icon={iconFor(event, style)} /></span>
                <div className="hd-stop-text">
                  <h3>{event.name}</h3>
                  {style?.subtitle && <p className="hd-stop-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                </div>
              </div>
              <p className="hd-stop-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="hd-stop-place">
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

export default function HimalayanDawn({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'alpine-dawn')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [echoes, setEchoes] = useState<Echo[]>([])
  const shell = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  useMountainScroll(shell, open)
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
    later(still ? 0 : 1000, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1050, music.start)
  }
  const sunrise = () => {
    if (still) { finish(); return }
    go('rising')
    later(2300, () => { if (stageRef.current === 'rising') go('risen') })
    later(7300, () => { if (stageRef.current === 'risen') finish() })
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
  const callOut = () => setEchoes(current => [...current.slice(-2), { id: Date.now(), tilt: Math.random() * 6 - 3 }])
  const single = places.length === 1 || !!sharedPlace

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="hd-section hd-blessing" aria-label="Blessings">
      <span className="hd-rays" aria-hidden="true" />
      {content.symbols.length > 0 && <div className="hd-symbols" data-reveal>
        {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
      </div>}
      {content.invocation && <p className="hd-invocation" data-reveal lang="hi">{content.invocation}</p>}
      {content.shloka && <p className="hd-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
      {content.deity && <div className="hd-grace" data-reveal>
        {content.blessingIntro && <p className="hd-soft">{content.blessingIntro}</p>}
        <p className="hd-caps">{content.deity}</p>
      </div>}
      {content.elders && <div className="hd-grace" data-reveal>
        {content.eldersIntro && <p className="hd-soft">{content.eldersIntro}</p>}
        <p className="hd-elders">{content.elders}</p>
        {content.eldersNote && <p className="hd-note">{content.eldersNote}</p>}
      </div>}
      {(greeting || content.intro) && <Profile className="is-quiet" />}
      {greeting && <p className="hd-dear" data-reveal>Dear {greeting},</p>}
      {content.intro && <p className="hd-intro" data-reveal>{content.intro}</p>}
      {photo && <figure className="hd-photo" data-reveal>
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
    </section>,
    hero: () => <section className="hd-hero" aria-label={coupleTitle}>
      <div className="hd-hero-text">
        {content.title && <p className="hd-hero-title" data-reveal>{content.title}</p>}
        <h1 className="hd-names" data-reveal>
          <span className="hd-name" ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="hd-amp" aria-hidden="true">&amp;</span><span className="hd-sr"> and </span>
            <span className="hd-name" ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="hd-date" data-reveal>{longDate(page.date)}</p>
        <div className="hd-actions" data-reveal>
          {events.length > 0 && <button type="button" className="hd-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
          {rsvp && <a className="hd-button is-line" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
        </div>
      </div>
      <div className="hd-hero-land" data-parallax aria-hidden="true"><Landscape /></div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="hd-section hd-couple" aria-labelledby="hd-couple">
      <Head kicker="Two paths, one summit" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="hd-couple" />
      <div className={'hd-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <p className="hd-pair-and" aria-hidden="true" data-reveal><span>&amp;</span></p>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="hd-section hd-events" aria-labelledby="hd-events">
      <RidgeBand seed={1} />
      <Head kicker="From base camp to the summit" title="The Celebrations" id="hd-events" />
      {sharedPlace && <p className="hd-where" data-reveal>
        {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Trail events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="hd-section hd-rsvp" id="rsvp" aria-labelledby="hd-rsvp">
      <Head kicker="Pack your bags" title="Will You Make the Journey?" id="hd-rsvp" />
      {content.rsvpBy && <p className="hd-lede" data-reveal>Kindly tell us by {longDate(content.rsvpBy)}</p>}
      <div className="hd-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="hd-section hd-family-section" key={i} aria-labelledby={'hd-family-' + i}>
      {i === 0 && <RidgeBand seed={2} />}
      <Head kicker="Waiting for you at the top" title={family.heading || 'Our Families'} id={'hd-family-' + i} />
      <div className="hd-family">
        {family.cards.map((card, j) => <article className="hd-card hd-family-card" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="hd-family-line" key={k}>
            {line.relation && <p className="hd-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="hd-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="hd-section hd-venue-section" aria-labelledby="hd-venue">
      <Head kicker="Where the road leads" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'Where We Gather' : 'What to Wear')} id="hd-venue" />
      <div className="hd-card hd-venue" data-reveal>
        <div className="hd-venue-list">
          {places.map(place => <div className="hd-venue-item" key={place.place}>
            {!single && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!single && mapLink(place) && <a className="hd-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="hd-venue-item is-dress">
            <p className="hd-label">What to wear</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="hd-actions">
          {events.length > 0 && <button type="button" className="hd-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {single && places[0] && mapLink(places[0]) && <a className="hd-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="hd-section" aria-labelledby="hd-contacts">
      <Head kicker="Lost on the way?" title="Call Us Anytime" id="hd-contacts" />
      <div className="hd-contacts">
        {content.contacts.map(contact => <article className="hd-card hd-contact" key={contact.name + contact.phone} data-reveal>
          <h3>{contact.name}</h3>
          {contact.role && <p className="hd-label">{contact.role}</p>}
          <div className="hd-contact-actions">
            <a className="hd-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="hd-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="hd-closing" aria-label="Closing">
      <div className="hd-closing-text">
        {content.closing && <p className="hd-closing-line" data-reveal>{content.closing}</p>}
        <p className="hd-closing-names" data-reveal>{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
        <p className="hd-soft" data-reveal>The mountains are calling, and so are we.</p>
        {content.hosts && <div className="hd-hosts" data-reveal>
          {content.regardsIntro && <p className="hd-soft">{content.regardsIntro}</p>}
          <p className="hd-elders">{content.hosts}</p>
        </div>}
        {options.echo !== false && !still && <div className="hd-echo-wrap" data-reveal>
          <button type="button" className="hd-button is-line" onClick={callOut}>{Icon.chat}Call Across the Valley</button>
          {echoes.map(echo => <span className="hd-echo" key={echo.id} aria-hidden="true" style={{ '--tilt': echo.tilt + 'deg' } as CSSProperties}
            onAnimationEnd={event => { if (event.target === event.currentTarget) setEchoes(current => current.filter(item => item.id !== echo.id)) }}>
            <i>See you up there!</i><i>See you up there!</i><i>See you up there!</i>
          </span>)}
        </div>}
      </div>
      <div className="hd-closing-land" data-parallax aria-hidden="true"><Landscape /></div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-himalayan-dawn" ref={shell} data-palette={palette} data-stage={stage} data-mist={options.mist === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={sunrise} onContinue={finish} />}
    <div className="hd-backdrop" aria-hidden="true">
      <span className="hd-back is-cool" /><span className="hd-back is-warm" />
      <span className="hd-back-glow" />
    </div>
    {preview && <p className="hd-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="hd-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'hd-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
