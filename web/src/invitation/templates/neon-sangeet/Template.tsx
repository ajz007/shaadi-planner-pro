import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'
import { EventArt, Icon } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { BrickWall, DanceFloor, DiscoBall, Led, Neon, NeonSymbol, PlugAndSocket, Specks, SwitchPlate, VelvetRope } from './art'
import type { NeonShape } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Neonderthaw&family=Tilt+Neon&family=Outfit:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@500;600&display=swap'
const lockClass = 't-neon-sangeet-locked'

type Stage = 'dark' | 'buzzing' | 'lit' | 'leaving' | 'done'
type Tone = 'a' | 'b'

// One run of neon on the opening sign: the unlit glass underneath and the lit
// tube on top, which flickers on at its own moment (--at).
function Tube({ text, className, at, fit }: { text: string; className: string; at: number; fit?: RefObject<HTMLSpanElement | null> }) {
  return <span className={'ns-tube ' + className} ref={fit} style={{ '--at': at + 's' } as CSSProperties}>
    <span className="ns-tube-off" aria-hidden="true">{text}</span>
    <span className="ns-tube-on">{text}</span>
  </span>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string
  stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const powered = stage !== 'dark'
  return <div className="ns-opening" data-stage={stage} onClick={() => (stage === 'buzzing' || stage === 'lit') && onContinue()}>
    <span className="ns-opening-wash" aria-hidden="true" />
    <span className="ns-opening-sides" aria-hidden="true">
      <Neon shape="bolt" className="ns-lamp is-b is-l" style={{ '--at': '2.6s' } as CSSProperties} />
      <Neon shape="heart" className="ns-lamp is-a is-r" style={{ '--at': '2.8s' } as CSSProperties} />
      <Neon shape="star" className="ns-lamp is-a is-l2" style={{ '--at': '3s' } as CSSProperties} />
      <Neon shape="disco" className="ns-lamp is-b is-r2" style={{ '--at': '3.1s' } as CSSProperties} />
    </span>
    <div className="ns-opening-in">
      {greeting && <p className="ns-dear">Dear {greeting},</p>}
      <div className="ns-sign" aria-hidden={!powered}>
        <Tube text={title || 'Let’s Celebrate'} className="ns-sign-title is-b" at={.5} />
        <Tube text={names[0]} className="ns-sign-name is-a" at={.9} fit={first} />
        <span className="ns-sign-row">
          <Neon shape="glasses" className="ns-lamp is-b" style={{ '--at': '1.9s' } as CSSProperties} />
          {names[1] && <Tube text="&" className="ns-sign-amp is-b" at={1.35} />}
          <Neon shape="notes" className="ns-lamp is-a" style={{ '--at': '2.4s' } as CSSProperties} />
        </span>
        {names[1] && <Tube text={names[1]} className="ns-sign-name is-a" at={1.65} fit={second} />}
        <Tube text={date} className="ns-sign-date is-b" at={2.15} />
      </div>
      <button type="button" className="ns-plug-button" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'dark') onOpen(); else onContinue() }}
        aria-label={'Plug in the sign and open the wedding invitation of ' + names.filter(Boolean).join(' and ')}>
        <PlugAndSocket />
        <span className="ns-plug-label">{Icon.hand}{powered ? 'Come on in' : 'Plug it in'}</span>
      </button>
      <p className="ns-hint" aria-live="polite">{powered ? 'Tap anywhere to step inside' : hint || 'Plug in the sign to switch on the party'}</p>
    </div>
  </div>
}

function Screws() {
  return <span className="ns-screws" aria-hidden="true"><i /><i /><i /><i /></span>
}

function Head({ kicker, title, id, shape, tone }: { kicker: string; title: string; id: string; shape: NeonShape; tone: Tone }) {
  return <header className="ns-head" data-tone={tone} data-reveal>
    <Neon shape={shape} className="ns-head-art" />
    <h2 id={id}><span className="ns-glow" data-text={title}>{title}</span></h2>
    <p className="ns-kicker">{kicker}</p>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Mins'], [time.seconds, 'Secs']]
  return <section className="ns-section ns-countdown" aria-labelledby="ns-count">
    <Head kicker="The speakers are warming up" title="Doors Open In" id="ns-count" shape="disco" tone="b" />
    <div className="ns-ledboard" role="timer" aria-live="off" data-reveal>
      <Screws />
      {cells.map(([value, label]) => <div className="ns-led-cell" key={label}>
        <Led text={String(value).padStart(2, '0')} />
        <span className="ns-led-label"><span className="ns-sr">{value} </span>{label}</span>
      </div>)}
    </div>
  </section>
}

function LineUp({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="ns-boards">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="ns-board" data-reveal>
      <Screws />
      <p className="ns-board-head"><span className="ns-board-no">Day {String(d + 1).padStart(2, '0')}</span><span>{dayLabel(dayEvents[0].startsAt, zone)}</span></p>
      <ol className="ns-acts">
        {dayEvents.map((event, i) => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="ns-act" data-tone={(i + d) % 2 ? 'b' : 'a'}>
            <span className="ns-act-icon"><EventArt icon={iconFor(event, style)} /></span>
            <div className="ns-act-body">
              <p className="ns-act-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              <h3><span className="ns-glow" data-text={event.name}>{event.name}</span></h3>
              {style?.subtitle && <p className="ns-act-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              {!sharedPlace && event.place && <p className="ns-act-place">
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

export default function NeonSangeet({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'pink-cyan')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('dark')
  const [neon, setNeon] = useState(false)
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

  const stageRef = useRef<Stage>('dark')
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 700, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 750, music.start)
  }
  const plugIn = () => {
    if (still) { finish(); return }
    go('buzzing')
    later(3000, () => { if (stageRef.current === 'buzzing') go('lit') })
    later(8000, () => { if (stageRef.current === 'lit') finish() })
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

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="ns-section ns-blessing" aria-label="Blessings">
      <div className="ns-panel ns-blessing-panel" data-reveal>
        <Screws />
        {content.symbols.length > 0 && <div className="ns-symbols">
          {content.symbols.map((symbol, i) => <NeonSymbol key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="ns-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="ns-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="ns-grace">
          {content.blessingIntro && <p className="ns-soft">{content.blessingIntro}</p>}
          <p className="ns-caps">{content.deity}</p>
        </div>}
        {content.elders && <div className="ns-grace">
          {content.eldersIntro && <p className="ns-soft">{content.eldersIntro}</p>}
          <p className="ns-elders">{content.elders}</p>
          {content.eldersNote && <p className="ns-note">{content.eldersNote}</p>}
        </div>}
        {(greeting || content.intro) && <span className="ns-rule" aria-hidden="true" />}
        {greeting && <p className="ns-greeting" data-tone="a"><span className="ns-glow" data-text={'Dear ' + greeting + ','}>Dear {greeting},</span></p>}
        {content.intro && <p className="ns-intro">{content.intro}</p>}
      </div>
      {photo && <figure className="ns-photo" data-reveal>
        <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
      </figure>}
    </section>,
    hero: () => <section className="ns-section ns-hero" aria-label={coupleTitle}>
      {options.discoBall !== false && <><DiscoBall className="ns-hero-disco" /><Specks count={28} className="ns-hero-specks" /></>}
      <div className="ns-hero-sign" data-reveal>
        <Screws />
        {content.title && <p className="ns-hero-title" data-tone="b"><span className="ns-glow" data-text={content.title}>{content.title}</span></p>}
        <h1 className="ns-names">
          <span className="ns-name ns-glow" data-tone="a" data-text={names[0]} ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="ns-amp-row" aria-hidden="true" data-tone="b"><i /><span className="ns-amp ns-glow" data-text="&">&amp;</span><i /></span>
            <span className="ns-sr"> and </span>
            <span className="ns-name ns-glow" data-tone="a" data-text={names[1]} ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="ns-hero-date">{longDate(page.date)}</p>
        <div className="ns-actions">
          {events.length > 0 && <button type="button" className="ns-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
          {rsvp && <a className="ns-button is-line" href="#rsvp" onClick={toRsvp}>{Icon.sparkle}Get on the List</a>}
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="ns-section ns-couple" aria-labelledby="ns-couple">
      <Head kicker="Top of the bill, all weekend" title="The Headliners" id="ns-couple" shape="heart" tone="a" />
      <div className="ns-pair">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <span className="ns-pair-heart" aria-hidden="true" data-tone="a" data-reveal><Neon shape="heart" /></span>}
          <article className="ns-card ns-person" data-tone={i ? 'b' : 'a'} data-reveal>
            <p className="ns-person-label"><span className="ns-glow" data-text={label}>{label}</span></p>
            {person.honorific && <p className="ns-honorific">{person.honorific}</p>}
            <h3>{person.name}</h3>
            {person.parents && <>
              <p className="ns-label">{person.parentLabel}</p>
              <p className="ns-parents">{person.parents}</p>
            </>}
          </article>
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="ns-section ns-events" aria-labelledby="ns-events">
      <Head kicker="A new set every night" title="The Line-up" id="ns-events" shape="notes" tone="b" />
      {sharedPlace && <p className="ns-allat" data-reveal>
        {Icon.pin}<span>Every set plays at <strong>{sharedPlace}</strong></span>
        {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
      </p>}
      <LineUp events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="ns-section ns-rsvp" id="rsvp" aria-labelledby="ns-rsvp">
      <Head kicker="Velvet rope, and no queue for you" title="On the Guest List?" id="ns-rsvp" shape="glasses" tone="a" />
      <VelvetRope className="ns-rsvp-rope" />
      {content.rsvpBy && <p className="ns-lede" data-reveal>Save your spot by {longDate(content.rsvpBy)}</p>}
      <div className="ns-card ns-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => content.families.map((family, i) => <section className="ns-section ns-family" key={i} aria-labelledby={'ns-family-' + i}>
      <Head kicker="The crew behind the party" title={family.heading || 'Our Families'} id={'ns-family-' + i} shape="star" tone={i % 2 ? 'a' : 'b'} />
      <div className="ns-family-cards">
        {family.cards.map((card, j) => <article className="ns-card ns-family-card" data-tone={(i + j) % 2 ? 'a' : 'b'} key={j} data-reveal>
          {card.title && <h3><span className="ns-glow" data-text={card.title}>{card.title}</span></h3>}
          {card.lines.map((line, k) => <div className="ns-family-line" key={k}>
            {line.relation && <p className="ns-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="ns-family-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="ns-section ns-venue" aria-labelledby="ns-venue">
      <Head kicker="Follow the glow" title={places.length > 1 ? 'Where the Party Is' : 'Find the Party'} id="ns-venue" shape="arrow" tone="b" />
      <div className="ns-places">
        {places.map(place => <article className="ns-card ns-place" data-tone="b" key={place.place} data-reveal>
          <span className="ns-place-pin">{Icon.pin}</span>
          <h3>{place.place}</h3>
          {place.address && <p className="ns-address">{place.address}</p>}
          {!singlePlace && mapLink(place) && <a className="ns-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </article>)}
        {content.dressCode && <article className="ns-card ns-dress" data-tone="a" data-reveal>
          <Neon shape="star" className="ns-dress-art" />
          <p className="ns-label">Dress code</p>
          <p className="ns-dress-text">{content.dressCode}</p>
        </article>}
      </div>
      <div className="ns-actions" data-reveal>
        {events.length > 0 && <button type="button" className="ns-button" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
        {singlePlace && mapLink(places[0]) && <a className="ns-button is-line" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="ns-section ns-contacts" aria-labelledby="ns-contacts">
      <Head kicker="Lost, late or need a lift?" title="Ring the Hosts" id="ns-contacts" shape="phone" tone="a" />
      <div className="ns-contact-list">
        {content.contacts.map((contact, i) => <article className="ns-card ns-contact" data-tone={i % 2 ? 'b' : 'a'} key={contact.name + contact.phone} data-reveal>
          <Neon shape="mic" className="ns-contact-art" />
          <h3>{contact.name}</h3>
          {contact.role && <p className="ns-label">{contact.role}</p>}
          <div className="ns-contact-actions">
            <a className="ns-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="ns-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </article>)}
      </div>
    </section>,
    closing: () => <section className="ns-section ns-closing" aria-label="Closing">
      <p className="ns-closing-sign" data-tone="a" data-reveal>
        <span className="ns-glow" data-text="See you on">See you on</span>
        <span className="ns-glow" data-text="the dance floor">the dance floor</span>
      </p>
      {content.closing && <p className="ns-closing-line" data-reveal>{content.closing}</p>}
      <p className="ns-closing-names" data-tone="b" data-reveal><span className="ns-glow" data-text={coupleTitle}>{coupleTitle}</span></p>
      {content.hosts && <div className="ns-hosts" data-reveal>
        {content.regardsIntro && <p className="ns-soft">{content.regardsIntro}</p>}
        <p className="ns-elders">{content.hosts}</p>
      </div>}
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-neon-sangeet" data-palette={palette} data-stage={stage} data-lights={neon ? 'off' : 'on'}>
    <div className="ns-room" aria-hidden="true"><BrickWall /><span className="ns-room-light" /></div>
    <div className="ns-dim" aria-hidden="true" />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} onOpen={plugIn} onContinue={finish} />}
    {preview && <p className="ns-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="ns-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      <DanceFloor />
    </Container>

    {options.lightSwitch !== false && open && <button type="button" className="ns-switch" aria-pressed={neon} onClick={() => setNeon(value => !value)}>
      <SwitchPlate /><span>{neon ? 'Lights Up' : 'Lights Down'}</span>
    </button>}
    {music.available && open && <button type="button" className={'ns-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
