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
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { ArtDefs, Band, Flower, Parrot, Perch, Seed, Sprig, Tree } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Gloock&family=Vollkorn:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Vollkorn+SC:wght@600&family=Sahitya:wght@400;700&display=swap'
const lockClass = 't-kalamkari-tree-locked'

type Stage = 'closed' | 'growing' | 'grown' | 'leaving' | 'done'

function Fit({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useFitText(ref, text)
  return <span ref={ref} className={className}>{text}</span>
}

function Names({ names, className }: { names: [string, string]; className: string }) {
  return <span className={className}>
    <Fit text={names[0]} />
    {names[1] && <><em>&amp;</em><Fit text={names[1]} /></>}
  </span>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const couple = names.filter(Boolean).join(' and ')
  return <div className="kt-opening" data-stage={stage} onClick={onContinue}>
    <Band className="is-top" /><Band className="is-bottom" />
    <div className="kt-op-inner">
      {greeting && <p className="kt-op-dear">Dear {greeting},</p>}
      {title && <p className="kt-op-title">{title}</p>}
      <div className="kt-op-stage">
        <Tree className="kt-op-tree" />
        <button type="button" className="kt-op-seed" data-open
          onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
          aria-label={'Plant the seed and open the wedding invitation of ' + couple}>
          <span className="kt-op-ring" aria-hidden="true" /><Seed />
        </button>
      </div>
      <p className="kt-op-names"><Names names={names} className="kt-op-name-row" /></p>
      <p className="kt-op-date">{date}</p>
    </div>
    <p className="kt-op-hint" aria-live="polite">
      {stage === 'grown' ? 'Tap anywhere to step under the tree' : stage === 'closed' ? (hint || 'Touch the seed to grow your invitation') : 'Growing…'}
    </p>
  </div>
}

function Head({ kicker, title, id, flip }: { kicker?: string; title: string; id: string; flip?: boolean }) {
  return <header className="kt-head" data-reveal>
    {kicker && <p className="kt-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Sprig flip={flip} />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="kt-section kt-countdown" aria-labelledby="kt-count">
    <div className="kt-wrap">
      <p className="kt-kicker" id="kt-count" data-reveal>Seasons left before the blossom</p>
      <div className="kt-blocks" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label]) => <div className="kt-block" key={label}>
          <strong>{String(value).padStart(2, '0')}</strong><span>{label}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Person({ label, person, index }: { label: string; person: InvitationPerson; index: number }) {
  return <article className={'kt-panel kt-person is-' + index} data-reveal>
    <svg className="kt-person-bird" viewBox="-16 0 74 56" aria-hidden="true" focusable="false"><Parrot /></svg>
    <p className="kt-label">{label}</p>
    {person.honorific && <p className="kt-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="kt-person-parents">
      <p className="kt-label is-soft">{person.parentLabel}</p>
      <p className="kt-parents">{person.parents}</p>
    </div>}
  </article>
}

// The functions hang as leaves from one printed trunk, day by day, from the
// crown down to the hillock.
function Boughs({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <div className="kt-boughs">
    <svg className="kt-crown" viewBox="150 70 100 70" aria-hidden="true" focusable="false"><Flower x={200} y={104} r={30} /></svg>
    <span className="kt-stem" aria-hidden="true"><svg width="100%" height="100%" focusable="false"><rect width="100%" height="100%" fill="url(#kt-bark)" /></svg></span>
    <ol className="kt-days">
      {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="kt-day">
        <p className="kt-day-tag" data-reveal>
          <svg className="kt-day-bird" viewBox="-16 0 74 56" aria-hidden="true" focusable="false"><Parrot /></svg>
          <span>{days.size > 1 && <b>Day {d + 1}</b>}{dayLabel(dayEvents[0].startsAt, zone)}</span>
        </p>
        <ol className="kt-leaves">
          {dayEvents.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            const k = n++
            return <li key={event.id} className="kt-leaf" data-side={k % 2 ? 'r' : 'l'} data-reveal>
              <span className="kt-stalk" aria-hidden="true" />
              <div className="kt-leaf-card">
                <span className="kt-leaf-icon"><EventArt icon={iconFor(event, style)} /></span>
                <div className="kt-leaf-text">
                  <h3>{event.name}</h3>
                  {style?.subtitle && <p className="kt-leaf-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                  <p className="kt-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                  {!sharedPlace && event.place && <p className="kt-leaf-place">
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
    <svg className="kt-hill" viewBox="80 430 240 72" aria-hidden="true" focusable="false">
      <path className="kt-mound" d="M96 500C114 452 156 436 200 436C244 436 286 452 304 500Z" />
      <path className="kt-line is-heavy" d="M96 500C114 452 156 436 200 436C244 436 286 452 304 500M80 499H320" />
    </svg>
  </div>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="kt-section kt-families" key={i} aria-labelledby={'kt-family-' + i}>
    <div className="kt-wrap">
      <Head kicker="The roots that hold us" title={family.heading || 'Our families'} id={'kt-family-' + i} flip={i % 2 === 0} />
      <div className="kt-grid">
        {family.cards.map((card, j) => <article className="kt-panel kt-family" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="kt-family-line" key={k}>
            {line.relation && <p className="kt-label is-soft">{line.relation}</p>}
            {lines(line.names).map(name => <p className="kt-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function KalamkariTree({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'indigo-rust')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)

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
  const eager = useRef(false)
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 900, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 950, music.start)
  }
  // The trunk rises, branches and flowers follow, then the birds settle. A tap
  // while the tree is still growing waits for the last bird.
  const plant = () => {
    if (still) { finish(); return }
    go('growing')
    later(2700, () => {
      if (stageRef.current !== 'growing') return
      go('grown')
      if (eager.current) later(500, finish)
    })
    later(7700, () => { if (stageRef.current === 'grown') finish() })
  }
  const proceed = () => {
    if (stageRef.current === 'grown') finish()
    else if (stageRef.current === 'growing') eager.current = true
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
  const flip = (key: SectionKey) => order.indexOf(key) % 2 === 1

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="kt-section kt-blessing" aria-label="Blessings">
      <div className="kt-wrap">
        {content.symbols.length > 0 && <div className="kt-symbols" data-reveal>
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="kt-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="kt-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="kt-blessed" data-reveal>
          {content.blessingIntro && <p className="kt-soft">{content.blessingIntro}</p>}
          <p className="kt-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="kt-blessed" data-reveal>
          {content.eldersIntro && <p className="kt-soft">{content.eldersIntro}</p>}
          <p className="kt-elders">{content.elders}</p>
          {content.eldersNote && <p className="kt-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="kt-photo" data-reveal>
          <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        </figure>}
        {content.intro && <p className="kt-intro" data-reveal>{content.intro}</p>}
      </div>
    </section>,
    hero: () => <section className="kt-section kt-hero" aria-label={coupleTitle}>
      <div className="kt-hero-art" data-reveal><Tree className="is-grown" /></div>
      <div className="kt-hero-words">
        {content.title && <p className="kt-hero-title" data-reveal>{content.title}</p>}
        <h1 className="kt-names" data-reveal>
          <span className="kt-name-line"><Fit text={names[0]} /></span>
          {names[1] && <><span className="kt-amp">&amp;</span><span className="kt-name-line"><Fit text={names[1]} /></span></>}
        </h1>
        <p className="kt-date" data-reveal>{longDate(page.date)}</p>
        <div className="kt-actions" data-reveal>
          {events.length > 0 && <button type="button" className="kt-button" onClick={calendar}>{Icon.calendar}Save the date</button>}
          {rsvp && <a className="kt-button is-quiet" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
        </div>
        <p className="kt-scroll" aria-hidden="true"><span />Wander down</p>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="kt-section kt-couple" aria-labelledby="kt-couple">
      <div className="kt-wrap">
        <Head kicker="Grown from good roots" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="kt-couple" flip={flip('couple')} />
        <div className="kt-pair">
          {shownPeople.map(([label, person], i) => <Person key={label} label={label} person={person} index={i} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="kt-section kt-functions" aria-labelledby="kt-events">
      <div className="kt-wrap is-wide">
        <Head kicker="A leaf for every ritual" title="The Wedding Tree" id="kt-events" flip={flip('events')} />
        {sharedPlace && <a className="kt-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every function at <strong>{sharedPlace}</strong></span>
        </a>}
        <Boughs events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="kt-section kt-rsvp" id="rsvp" aria-labelledby="kt-rsvp">
      <div className="kt-wrap">
        <Head kicker="A place on the branch for you" title="Will you sit with us under the tree?" id="kt-rsvp" flip={flip('rsvp')} />
        {content.rsvpBy && <p className="kt-soft kt-center" data-reveal>Kindly tell us by {longDate(content.rsvpBy)}</p>}
        <div className="kt-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="kt-section kt-venue" aria-labelledby="kt-venue">
      <div className="kt-wrap">
        <Head kicker="Where we gather in the shade" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="kt-venue" flip={flip('venue')} />
        <div className="kt-panel kt-place-card" data-reveal>
          {places.map(place => <div className="kt-place" key={place.place}>
            <span className="kt-place-pin">{Icon.pin}</span>
            <div>
              {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
              {place.address && <p className="kt-address">{place.address}</p>}
              {!sharedPlace && mapLink(place) && <a className="kt-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
            </div>
          </div>)}
          {content.dressCode && <div className="kt-place is-attire">
            <span className="kt-place-pin">{Icon.sparkle}</span>
            <div><p className="kt-label is-soft">What to wear</p><p className="kt-address">{content.dressCode}</p></div>
          </div>}
          <div className="kt-actions">
            {events.length > 0 && <button type="button" className="kt-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="kt-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="kt-section kt-contacts" aria-labelledby="kt-contacts">
      <div className="kt-wrap">
        <Head kicker="Send word by any bird" title="Ring us, write to us" id="kt-contacts" flip={flip('contacts')} />
        <ul className="kt-contact-list">
          {content.contacts.map(contact => <li className="kt-panel kt-contact" key={contact.name + contact.phone} data-reveal>
            <span className="kt-initial" aria-hidden="true">{contact.name.trim().charAt(0)}</span>
            <div className="kt-contact-who">
              <h3>{contact.name}</h3>
              {contact.role && <p className="kt-label is-soft">{contact.role}</p>}
            </div>
            <div className="kt-contact-actions">
              <a className="kt-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="kt-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="kt-section kt-closing" aria-label="Closing">
      <div className="kt-wrap">
        <Perch className="kt-closing-art" />
        {content.closing && <p className="kt-closing-line" data-reveal>{content.closing}</p>}
        <p className="kt-closing-names" data-reveal><Names names={names} className="kt-closing-row" /></p>
        {sharedPlace && <div className="kt-blessed" data-reveal>
          <p className="kt-elders">{sharedPlace}</p>
          {events[0].address && <p className="kt-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="kt-blessed" data-reveal>
          {content.regardsIntro && <p className="kt-soft">{content.regardsIntro}</p>}
          <p className="kt-hosts">{content.hosts}</p>
        </div>}
      </div>
    </section>,
  }

  const Container = embedded ? 'div' : 'main'
  return <div className="t-kalamkari-tree" data-palette={palette} data-stage={stage} data-birds={options.birds === false ? 'off' : 'on'}>
    <ArtDefs />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={plant} onContinue={proceed} />}
    {preview && <p className="kt-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="kt-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <svg className="kt-field" aria-hidden="true" focusable="false"><rect width="100%" height="100%" fill="url(#kt-field)" /></svg>
      <Band className="kt-side is-l" /><Band className="kt-side is-r" />
      <Band className="kt-edge is-top" />
      {greeting && <p className="kt-greeting">Dear {greeting},</p>}
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      <Band className="kt-edge is-bottom" />
    </Container>

    {music.available && open && <button type="button" className={'kt-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}

