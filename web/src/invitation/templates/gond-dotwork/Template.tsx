import { Fragment, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { EventArt, Icon, Medallion } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc } from '../../photos'
import { Creature, Sawtooth, bird, bough, deer, fish, tree } from './art'
import type { Figure } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Shrikhand&family=Lexend:wght@300;400;500;600&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-gond-dotwork-locked'

type Stage = 'closed' | 'filling' | 'shown' | 'leaving' | 'done'
type Kind = 'bird' | 'deer' | 'fish' | 'tree'
const figures: Record<Kind, [Figure, string]> = {
  bird: [bird, '-16 0 384 334'], deer: [deer, '20 -22 236 232'], fish: [fish, '0 0 212 140'], tree: [tree, '0 30 242 236'],
}

function Beast({ kind, className, flip }: { kind: Kind; className?: string; flip?: boolean }) {
  const [figure, viewBox] = figures[kind]
  return <Creature figures={[{ figure }]} viewBox={viewBox} className={'is-' + kind + (flip ? ' is-flip ' : ' ') + (className ?? '')} />
}

// Big creatures beside a chapter on wide screens; on phones the first one
// becomes the chapter's little vignette above the heading.
function Flanks({ left, right }: { left: Kind; right: Kind }) {
  return <>
    <div className="gd-flank is-l" data-reveal><Beast kind={left} /></div>
    <div className="gd-flank is-r" data-reveal aria-hidden="true"><Beast kind={right} flip /></div>
  </>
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
  return <div className="gd-opening" data-stage={stage} onClick={onContinue}>
    <Sawtooth className="gd-op-saw is-top" />
    <div className="gd-op-sky" aria-hidden="true">
      <i className="is-a" /><i className="is-b" /><i className="is-c" /><i className="is-d" /><i className="is-e" />
    </div>
    <div className="gd-op-side is-l" aria-hidden="true"><Creature figures={[{ figure: deer }]} viewBox="20 -22 236 232" className="gd-op-art" /></div>
    <div className="gd-op-side is-r" aria-hidden="true"><Creature figures={[{ figure: fish }]} viewBox="0 0 212 140" className="gd-op-art is-flip" /></div>
    <div className="gd-op-top">
      {greeting && <p className="gd-op-dear">Dear {greeting},</p>}
      <p className="gd-op-line">A little bird is carrying news for you</p>
    </div>
    <button type="button" className="gd-op-button" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
      aria-label={'Fill the bird with colour and open the wedding invitation of ' + couple}>
      <span className="gd-op-halo" aria-hidden="true" />
      <span className="gd-op-flyer"><Creature figures={[{ figure: bird }]} viewBox="-16 0 384 334" className="gd-op-bird gd-op-art" /></span>
      <Creature figures={[{ figure: bough }]} viewBox="0 -16 600 96" className="gd-op-perch" />
    </button>
    <div className="gd-op-words">
      <p className="gd-op-hint" aria-live="polite">{stage === 'closed' ? (hint || 'Tap the bird to fill it with colour') : ' '}</p>
      <div className="gd-op-names" aria-hidden={stage === 'closed' || stage === 'filling'}>
        {title && <p className="gd-op-title">{title}</p>}
        <p className="gd-op-couple" aria-label={couple}>
          <span ref={first}>{names[0]}</span>
          {names[1] && <><em aria-hidden="true">&amp;</em><span ref={second}>{names[1]}</span></>}
        </p>
        <p className="gd-op-date">{date}</p>
        <p className="gd-op-next">{stage === 'shown' ? 'Tap anywhere to follow the bird' : ' '}</p>
      </div>
    </div>
    <Sawtooth className="gd-op-saw is-bottom" />
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="gd-head" data-reveal>
    {kicker && <p className="gd-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="gd-head-dots" aria-hidden="true"><i /><i /><i /><i /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  const label = `${time.days} days, ${time.hours} hours and ${time.minutes} minutes to go`
  return <section className="gd-section gd-countdown" aria-labelledby="gd-count">
    <div className="gd-wrap">
      <p className="gd-kicker" id="gd-count" data-reveal>Sunrises left until the story begins</p>
      <div className="gd-suns" data-reveal role="timer" aria-live="off" aria-label={label}>
        {cells.map(([value, unit], i) => <div className={'gd-sun is-' + i} key={unit}>
          <strong>{String(value).padStart(2, '0')}</strong><span>{unit}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Person({ label, person, index }: { label: string; person: InvitationPerson; index: number }) {
  return <article className={'gd-panel gd-person is-' + index} data-reveal>
    <p className="gd-label">{label}</p>
    {person.honorific && <p className="gd-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="gd-person-parents">
      <p className="gd-label is-soft">{person.parentLabel}</p>
      <p className="gd-parents">{person.parents}</p>
    </div>}
  </article>
}

function Boughs({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <ol className="gd-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="gd-day">
      <div className="gd-bough" data-reveal>
        <Creature figures={[{ figure: bough }]} viewBox="0 -16 600 96" className="gd-bough-art" slice />
        <p className="gd-day-tag">{days.size > 1 && <span>Day {d + 1}</span>}{dayLabel(dayEvents[0].startsAt, zone)}</p>
      </div>
      <ol className="gd-leaves">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const tone = n++ % 5
          return <li key={event.id} className={'gd-leaf is-t' + tone} data-reveal>
            <span className="gd-stalk" aria-hidden="true" />
            <div className="gd-leaf-skin">
              <div className="gd-leaf-body">
                <span className="gd-leaf-icon"><EventArt icon={iconFor(event, style)} /></span>
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="gd-leaf-sub">{style.subtitle}</p>}
                <p className="gd-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                {!sharedPlace && event.place && <p className="gd-leaf-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </div>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content, creatures }: { content: InvitationContent; creatures: boolean }) {
  return <>{content.families.map((family, i) => <section className="gd-section gd-families" key={i} aria-labelledby={'gd-family-' + i}>
    <div className="gd-wrap">
      {creatures && i === 0 && <Flanks left="fish" right="fish" />}
      <Head kicker="The flock that raised us" title={family.heading || 'Our Families'} id={'gd-family-' + i} />
      <div className="gd-grid">
        {family.cards.map((card, j) => <article className="gd-panel gd-family" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="gd-family-line" key={k}>
            {line.relation && <p className="gd-label is-soft">{line.relation}</p>}
            {lines(line.names).map(name => <p className="gd-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function GondDotwork({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'jungle')
  const creatures = options.creatures !== false
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const queued = useRef(false)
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
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  // The bird spreads its wings and flies off the top of the screen.
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 1150, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1200, music.start)
  }
  // The dotted outline fills with colour, band by band, then the names appear.
  const fill = () => {
    if (still) { finish(); return }
    go('filling')
    later(1900, () => {
      if (stageRef.current !== 'filling') return
      go('shown')
      if (queued.current) later(500, finish)
    })
    later(7000, () => { if (stageRef.current === 'shown') finish() })
  }
  const proceed = () => {
    if (stageRef.current === 'shown') finish()
    else if (stageRef.current === 'filling') queued.current = true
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
    hero: () => <section className="gd-section gd-hero" aria-label={coupleTitle}>
      <div className="gd-wrap">
        {greeting && <p className="gd-dear" data-reveal>Dear {greeting},</p>}
        <div className="gd-hero-art" data-reveal>
          <Creature viewBox="90 128 720 304" className="gd-scene" figures={[
            { figure: tree, transform: 'translate(299 88) scale(1.25)' },
            { figure: bird, transform: 'translate(109 222) scale(.6)' },
            { figure: bird, transform: 'translate(791 222) scale(-.6 .6)' },
          ]} />
        </div>
        <div className="gd-hero-card" data-reveal>
          {content.title && <p className="gd-hero-title">{content.title}</p>}
          <h1 className="gd-names">
            <span ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="gd-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="gd-date">{longDate(page.date)}</p>
        </div>
        <div className="gd-actions" data-reveal>
          {events.length > 0 && <button type="button" className="gd-button" onClick={calendar}>{Icon.calendar}Save the day</button>}
          {rsvp && <a className="gd-button is-quiet" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
        </div>
        <p className="gd-scroll" aria-hidden="true"><span />The story continues below</p>
      </div>
    </section>,
    blessing: () => hasBlessing && <section className="gd-section gd-blessing" aria-label="Blessings">
      <div className="gd-wrap">
        <div className="gd-panel gd-blessing-panel" data-reveal>
          {content.symbols.length > 0 && <div className="gd-symbols">
            {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
          </div>}
          {content.invocation && <p className="gd-invocation" lang="hi">{content.invocation}</p>}
          {content.shloka && <p className="gd-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
          {(content.invocation || content.shloka) && (content.deity || content.elders) && <span className="gd-head-dots" aria-hidden="true"><i /><i /><i /><i /><i /></span>}
          {content.deity && <div className="gd-blessed">
            {content.blessingIntro && <p className="gd-soft">{content.blessingIntro}</p>}
            <p className="gd-deity">{content.deity}</p>
          </div>}
          {content.elders && <div className="gd-blessed">
            {content.eldersIntro && <p className="gd-soft">{content.eldersIntro}</p>}
            <p className="gd-elders">{content.elders}</p>
            {content.eldersNote && <p className="gd-note">{content.eldersNote}</p>}
          </div>}
          {coverPhotoSrc(page.design) && <figure className="gd-photo">
            <img src={coverPhotoSrc(page.design)} alt={coupleTitle} />
          </figure>}
          {content.intro && <p className="gd-intro">{content.intro}</p>}
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="gd-section gd-couple" aria-labelledby="gd-couple">
      <div className="gd-wrap">
        {creatures && <Flanks left="deer" right="deer" />}
        <Head kicker="The two at the heart of this tale" title={shownPeople.map(([label]) => label).join(' & ')} id="gd-couple" />
        <div className={'gd-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person], i) => <Person key={label} label={label} person={person} index={i} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="gd-section gd-events" aria-labelledby="gd-events">
      <Sawtooth />
      <div className="gd-wrap is-wide">
        {creatures && <Flanks left="tree" right="tree" />}
        <Head kicker="Every leaf on this bough is a celebration" title="The Celebrations" id="gd-events" />
        {sharedPlace && <a className="gd-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        </a>}
        <Boughs events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="gd-section gd-rsvp" id="rsvp" aria-labelledby="gd-rsvp">
      <div className="gd-wrap">
        {creatures && <Flanks left="bird" right="bird" />}
        <Head kicker="The forest is waiting to hear from you" title="Will you join our story?" id="gd-rsvp" />
        {content.rsvpBy && <p className="gd-soft gd-center" data-reveal>Please reply by {longDate(content.rsvpBy)}</p>}
        <div className="gd-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} creatures={creatures} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="gd-section gd-venue" aria-labelledby="gd-venue">
      <div className="gd-wrap">
        {creatures && <Flanks left="deer" right="tree" />}
        <Head kicker="Where the story unfolds" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="gd-venue" />
        <div className="gd-panel gd-venue-panel" data-reveal>
          {places.map(place => <div className="gd-place" key={place.place}>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="gd-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="gd-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="gd-place is-attire">
            <p className="gd-label is-soft">What to wear</p>
            <p className="gd-address">{content.dressCode}</p>
          </div>}
          <div className="gd-actions">
            {events.length > 0 && <button type="button" className="gd-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="gd-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="gd-section gd-contacts-section" aria-labelledby="gd-contacts">
      <div className="gd-wrap">
        <Head kicker="Call across the clearing" title="Ask the Family" id="gd-contacts" />
        <ul className="gd-contacts">
          {content.contacts.map((contact, i) => <li className={'gd-panel gd-contact is-' + (i % 4)} key={contact.name + contact.phone} data-reveal>
            <div>
              <h3>{contact.name}</h3>
              {contact.role && <p className="gd-label is-soft">{contact.role}</p>}
            </div>
            <div className="gd-contact-actions">
              <a className="gd-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="gd-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="gd-section gd-closing" aria-label="Closing">
      <div className="gd-wrap">
        {content.closing && <p className="gd-closing-line" data-reveal>{content.closing}</p>}
        <div className="gd-fish-pair" data-reveal>
          <Creature viewBox="0 0 452 140" figures={[{ figure: fish }, { figure: fish, transform: 'translate(452 0) scale(-1 1)' }]} />
        </div>
        <p className="gd-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="gd-blessed" data-reveal>
          <p className="gd-elders">{sharedPlace}</p>
          {events[0].address && <p className="gd-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="gd-blessed" data-reveal>
          {content.regardsIntro && <p className="gd-soft">{content.regardsIntro}</p>}
          <p className="gd-hosts">{content.hosts}</p>
        </div>}
        <p className="gd-end" data-reveal>…and so the story begins</p>
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-gond-dotwork" data-palette={palette} data-stage={stage} data-ripple={options.ripple !== false ? 'on' : 'off'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={fill} onContinue={proceed} />}
    {preview && <p className="gd-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="gd-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <Sawtooth className="is-top" />
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}</Fragment>)}
      <Sawtooth className="is-bottom" />
    </Container>

    {music.available && open && <button type="button" className={'gd-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
