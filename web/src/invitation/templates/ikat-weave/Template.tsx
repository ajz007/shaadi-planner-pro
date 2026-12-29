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
import { Backdrop, Band, FunctionDiamond, OpeningCloth, Shuttle, Strip, useViewport } from './art'
import type { StripMotif } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500;12..96,600;12..96,700;12..96,800&family=Petrona:ital,wght@1,400;1,500&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-ikat-weave-locked'
const COLUMN = 720

type Stage = 'closed' | 'aligning' | 'aligned' | 'leaving' | 'done'

const two = (n: number) => String(n).padStart(2, '0')

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const [width, height] = useViewport()
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const label = names.filter(Boolean).join(' and ')
  const settled = stage === 'aligned' || stage === 'leaving'
  return <div className="ik-opening" data-stage={stage} onClick={() => settled && onContinue()}>
    <OpeningCloth width={width} height={height} />
    <div className="ik-label" aria-hidden={!settled}>
      {greeting && <span className="ik-label-dear">Dear {greeting},</span>}
      <span className="ik-label-title">{title || 'Wedding Invitation'}</span>
      <span className="ik-label-names">
        <span className="ik-label-name" ref={first}>{names[0]}</span>
        {names[1] && <><span className="ik-label-amp"><span>&amp;</span></span><span className="ik-label-name" ref={second}>{names[1]}</span></>}
      </span>
      <span className="ik-label-date">{date}</span>
    </div>
    <button type="button" className="ik-tag" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (settled) onContinue() }}
      aria-label={'Pull the threads into line to open the wedding invitation of ' + label}>
      <span className="ik-tag-hole" aria-hidden="true" />
      {greeting && <span className="ik-tag-dear">For {greeting}</span>}
      <span className="ik-tag-kicker">Still on the loom</span>
      <span className="ik-tag-title">A wedding, woven</span>
      <Shuttle className="ik-tag-shuttle" />
      <span className="ik-tag-cta">Tap to pull the threads</span>
    </button>
    <p className="ik-hint" aria-live="polite">{settled ? 'Tap anywhere to unroll the cloth'
      : stage === 'aligning' ? 'Setting every thread in its place…' : hint || 'Tap the tag to pull the threads into line'}</p>
  </div>
}

function Panel({ motif, seed, className = '', children, ...rest }: { motif: StripMotif; seed: number; className?: string; children: ReactNode } & Record<string, unknown>) {
  return <div className={'ik-panel ' + className} data-reveal {...rest}>
    <Strip motif={motif} seed={seed} />
    <div className="ik-panel-body">{children}</div>
    <Strip motif={motif} seed={seed + 50} />
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="ik-head">
    {kicker && <p className="ik-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="ik-section ik-countdown" aria-labelledby="ik-count">
    <p className="ik-on-ground" id="ik-count" data-reveal>Skeins left to dye before we celebrate</p>
    <div className="ik-skeins" role="timer" aria-live="off" data-reveal>
      {cells.map(([value, label], i) => <div className="ik-skein" key={label} style={{ '--i': i } as CSSProperties}>
        <span className="ik-skein-body"><i className="ik-skein-tie" /><strong>{value}</strong><i className="ik-skein-tie" /></span>
        <span className="ik-skein-label">{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person, motif, seed }: { label: string; person: InvitationPerson; motif: StripMotif; seed: number }) {
  return <Panel motif={motif} seed={seed} className="ik-person">
    <p className="ik-kicker">{label}</p>
    {person.honorific && <p className="ik-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <>
      <p className="ik-label-small">{person.parentLabel}</p>
      <p className="ik-parents">{person.parents}</p>
    </>}
  </Panel>
}

function Pattern({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <div className="ik-warp">
    <span className="ik-warp-line" aria-hidden="true" />
    <ol className="ik-days">
      {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="ik-day">
        <p className="ik-day-tag" data-reveal><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
        <ol className="ik-fns">
          {dayEvents.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            number++
            return <li key={event.id} className={'ik-fn' + (number % 2 ? ' is-odd' : ' is-even')} data-reveal>
              <span className="ik-fn-mark" aria-hidden="true">
                <FunctionDiamond seed={number * 17} />
                <span className="ik-fn-icon"><EventArt icon={iconFor(event, style)} /></span>
              </span>
              <div className="ik-fn-card">
                <p className="ik-fn-meta"><span className="ik-fn-no">No. {two(number)}</span><span className="ik-fn-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</span></p>
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="ik-fn-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                {!sharedPlace && event.place && <p className="ik-fn-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </li>
          })}
        </ol>
      </li>)}
    </ol>
  </div>
}

export default function IkatWeave({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'indigo-madder')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [shake, setShake] = useState(0)
  const [width, height] = useViewport()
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
    later(still ? 0 : 950, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1000, music.start)
  }
  const align = () => {
    if (still) { finish(); return }
    go('aligning')
    later(2100, () => { if (stageRef.current === 'aligning') go('aligned') })
    later(7000, () => { if (stageRef.current === 'aligned') finish() })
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
  const snapping = options.registerShift !== false && !still

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="ik-section ik-blessing" aria-label="Blessings">
      <Panel motif="diamonds" seed={3}>
        {content.symbols.length > 0 && <div className="ik-symbols">
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="ik-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="ik-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="ik-grace">
          {content.blessingIntro && <p className="ik-soft">{content.blessingIntro}</p>}
          <p className="ik-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="ik-grace">
          {content.eldersIntro && <p className="ik-soft">{content.eldersIntro}</p>}
          <p className="ik-elders">{content.elders}</p>
          {content.eldersNote && <p className="ik-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="ik-knot" aria-hidden="true"><i /><b /><i /></span>}
        {greeting && <p className="ik-dear">Dear {greeting},</p>}
        {content.intro && <p className="ik-intro">{content.intro}</p>}
        {photo && <figure className="ik-photo">
          <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        </figure>}
      </Panel>
    </section>,
    hero: () => <section className="ik-section ik-hero" aria-label={coupleTitle}>
      <div className="ik-hero-cloth" data-reveal>
        <Band className="ik-hero-band is-l" height={900} width={48} motif="arrows" seed={21} live />
        <Band className="ik-hero-band is-r" height={900} width={48} motif="arrows" seed={22} live />
        <div className="ik-hero-text">
          {content.title && <p className="ik-hero-title">{content.title}</p>}
          <h1 className="ik-names">
            <span className="ik-name" ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="ik-amp" aria-hidden="true"><span>&amp;</span></span><span className="ik-sr"> and </span>
              <span className="ik-name" ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="ik-date">{longDate(page.date)}</p>
          <div className="ik-actions">
            {events.length > 0 && <button type="button" className="ik-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
            {rsvp && <a className="ik-button is-line" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
          </div>
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="ik-section" aria-labelledby="ik-couple">
      <p className="ik-on-ground" data-reveal>Two threads, one cloth</p>
      <h2 className="ik-ground-title" id="ik-couple" data-reveal>{shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]}</h2>
      <div className={'ik-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <span className="ik-pair-and" aria-hidden="true" data-reveal><span>&amp;</span></span>}
          <Person label={label} person={person} motif={i ? 'chevrons' : 'arrows'} seed={30 + i} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="ik-section ik-events" aria-labelledby="ik-events">
      <p className="ik-on-ground" data-reveal>The pattern of our days</p>
      <h2 className="ik-ground-title" id="ik-events" data-reveal>The Celebrations</h2>
      {sharedPlace && <p className="ik-where" data-reveal>
        {Icon.pin}<span>Every gathering at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <Pattern events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="ik-section ik-rsvp" id="rsvp" aria-labelledby="ik-rsvp">
      <Panel motif="chevrons" seed={41}>
        <Head kicker="Weave yourself in" title="Will You Be There?" id="ik-rsvp" />
        {content.rsvpBy && <p className="ik-lede">Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="ik-rsvp-body">{rsvp}</div>
      </Panel>
    </section>,
    family: () => content.families.map((family, i) => <section className="ik-section" key={i} aria-labelledby={'ik-family-' + i}>
      <p className="ik-on-ground" data-reveal>The hands behind the loom</p>
      <h2 className="ik-ground-title" id={'ik-family-' + i} data-reveal>{family.heading || 'Our Families'}</h2>
      <div className="ik-family">
        {family.cards.map((card, j) => <Panel key={j} motif={j % 2 ? 'chevrons' : 'diamonds'} seed={60 + i * 10 + j} className="ik-family-card">
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="ik-family-line" key={k}>
            {line.relation && <p className="ik-label-small">{line.relation}</p>}
            {lines(line.names).map(name => <p className="ik-family-name" key={name}>{name}</p>)}
          </div>)}
        </Panel>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="ik-section" aria-labelledby="ik-venue">
      <Panel motif="arrows" seed={71} className="ik-venue">
        <Head kicker="Follow the thread to" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'Where We Gather' : 'What to Wear')} id="ik-venue" />
        <div className="ik-venue-list">
          {places.map(place => <div className="ik-venue-item" key={place.place}>
            {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
            {place.address && <p>{place.address}</p>}
            {!sharedPlace && places.length > 1 && mapLink(place) && <a className="ik-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
          </div>)}
          {content.dressCode && <div className="ik-venue-item is-dress">
            <p className="ik-label-small">What to wear</p>
            <p>{content.dressCode}</p>
          </div>}
        </div>
        <div className="ik-actions">
          {events.length > 0 && <button type="button" className="ik-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="ik-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </Panel>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="ik-section" aria-labelledby="ik-contacts">
      <p className="ik-on-ground" data-reveal>Found a loose thread?</p>
      <h2 className="ik-ground-title" id="ik-contacts" data-reveal>Ask Us Anything</h2>
      <div className="ik-contacts">
        {content.contacts.map((contact, i) => <Panel key={contact.name + contact.phone} motif={i % 2 ? 'arrows' : 'diamonds'} seed={80 + i} className="ik-contact">
          <h3>{contact.name}</h3>
          {contact.role && <p className="ik-label-small">{contact.role}</p>}
          <div className="ik-contact-actions">
            <a className="ik-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="ik-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </Panel>)}
      </div>
    </section>,
    closing: () => <section className="ik-section ik-closing" aria-label="Closing">
      <Panel motif="diamonds" seed={91}>
        {content.closing && <p className="ik-closing-line">{content.closing}</p>}
        <p className="ik-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
        <p className="ik-soft">The cloth is not finished until you are woven in.</p>
        {content.hosts && <div className="ik-hosts">
          {content.regardsIntro && <p className="ik-soft">{content.regardsIntro}</p>}
          <p className="ik-elders">{content.hosts}</p>
        </div>}
        {snapping && <button type="button" className="ik-button is-line ik-shake" onClick={() => setShake(n => n + 1)}>Give the cloth a shake</button>}
      </Panel>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-ikat-weave" data-palette={palette} data-stage={stage} data-snap={snapping ? 'on' : 'off'} data-shake={shake ? shake % 2 ? 'a' : 'b' : undefined}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={align} onContinue={finish} />}
    <div className="ik-backdrop" aria-hidden="true">
      <Backdrop width={width} height={height} column={Math.min(width - 32, COLUMN)} />
    </div>
    {preview && <p className="ik-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="ik-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'ik-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
