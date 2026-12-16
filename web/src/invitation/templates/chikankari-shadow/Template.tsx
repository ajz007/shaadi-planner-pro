import { Fragment, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'
import { EventArt, Icon, Medallion } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc, coverPhotoStyle } from '../../photos'
import { ExtraSections, FunctionDetails } from '../../extras'
import { Bel, Buti, Hoop, Needle, Paisley, Rosette, Spray, Stitched } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Gloock&family=Cormorant+Infant:ital,wght@0,500;0,600;1,500&family=Great+Vibes&family=Figtree:wght@400;500;600;700&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-chikankari-shadow-locked'

type Stage = 'closed' | 'stitching' | 'stitched' | 'lifting' | 'done'

// Like the shared useReveal, but it also picks up anything a draft update adds
// later, so new motifs in the studio preview still stitch themselves in.
function useStitchReveal(root: RefObject<HTMLElement | null>, active: boolean, still: boolean, version: unknown) {
  useEffect(() => {
    const element = root.current
    if (!element || !active) return
    const targets = [...element.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)')]
    if (still || typeof IntersectionObserver === 'undefined') { targets.forEach(target => target.classList.add('is-in')); return }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target) }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 })
    targets.forEach(target => observer.observe(target))
    return () => observer.disconnect()
  }, [root, active, still, version])
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const couple = names.filter(Boolean).join(' and ')
  const line = (text: string, k: number) => <span className={'cs-op-line is-' + k}>
    <span className="cs-op-wipe"><span className="cs-op-wipe-in"><Stitched text={text} className="cs-op-name" /></span></span>
    <span className="cs-op-track" aria-hidden="true"><Needle className="cs-op-needle" /></span>
  </span>
  return <div className="cs-opening" data-stage={stage} onClick={onContinue}>
    <div className="cs-veil is-back" aria-hidden="true" />
    <div className="cs-veil is-front">
      <span className="cs-veil-jaali" aria-hidden="true" />
      <span className="cs-veil-frame" aria-hidden="true" />
      <Paisley className="cs-veil-keri is-l" /><Paisley className="cs-veil-keri is-r" />
      <Spray className="cs-veil-spray is-tl" /><Spray className="cs-veil-spray is-br" />
      <span className="cs-veil-hem" aria-hidden="true" />
      <div className="cs-op-body">
        {greeting && <p className="cs-op-dear">Dear {greeting},</p>}
        <p className="cs-op-title">{title || 'Shubh Vivah'}</p>
        <div className="cs-op-stage">
          <button type="button" className="cs-op-hoop" data-open
            onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
            aria-label={'Embroider and open the wedding invitation of ' + couple}>
            <Hoop />
          </button>
          <div className="cs-op-names" role="img" aria-label={couple}>
            {line(names[0], 1)}
            {names[1] && <><span className="cs-op-amp" aria-hidden="true">&amp;</span>{line(names[1], 2)}</>}
          </div>
        </div>
        <p className="cs-op-date">{date}</p>
        <Bel className="cs-op-bel" />
      </div>
    </div>
    <p className="cs-op-hint" aria-live="polite">
      {stage === 'stitched' ? 'Tap anywhere to lift the muslin' : stage === 'closed' ? (hint || 'Tap the hoop to embroider your invitation') : ' '}
    </p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="cs-head" data-reveal>
    {kicker && <p className="cs-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Bel className="cs-bel" reveal />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="cs-section cs-countdown" aria-labelledby="cs-count">
    <p className="cs-kicker" id="cs-count" data-reveal>Every stitch brings the day closer</p>
    <div className="cs-hoops" data-reveal role="timer" aria-live="off">
      {cells.map(([value, label]) => <div className="cs-tick" key={label}>
        <span className="cs-tick-hoop"><strong>{String(value).padStart(2, '0')}</strong></span>
        <span className="cs-tick-label">{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person, side }: { label: string; person: InvitationPerson; side: number }) {
  const name = useRef<HTMLSpanElement>(null)
  useFitText(name, person.name)
  return <article className={'cs-panel cs-person is-' + side} data-reveal>
    <Paisley className="cs-person-motif" reveal />
    <p className="cs-kicker">{label}</p>
    {person.honorific && <p className="cs-honorific">{person.honorific}</p>}
    <h3 className="cs-person-name"><span ref={name}>{person.name}</span></h3>
    {person.parents && <>
      <Buti className="cs-person-buti" />
      <p className="cs-label">{person.parentLabel}</p>
      <p className="cs-parents">{person.parents}</p>
    </>}
  </article>
}

function Vine({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <ol className="cs-vine">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="cs-vine-day">
      <p className="cs-day" data-reveal>
        {days.size > 1 && <span className="cs-day-no">Day {d + 1}</span>}
        <span className="cs-day-date">{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const k = n++
          return <li key={event.id} className={'cs-bloom ' + (k % 2 ? 'is-r' : 'is-l')} data-reveal style={{ '--k': k } as CSSProperties}>
            <span className="cs-bloom-flower"><Rosette className="cs-bloom-rosette" /><EventArt icon={iconFor(event, style)} /></span>
            <div className="cs-panel cs-bloom-card">
              <Buti className="cs-bloom-buti" />
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="cs-bloom-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="cs-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="cs-bloom-place">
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

export default function ChikankariShadow({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'powder')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const stitchIn = options.stitchIn !== false && !still
  useStitchReveal(root, open || stage === 'lifting', !stitchIn, invitation)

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
    if (stageRef.current === 'lifting' || stageRef.current === 'done') return
    go('lifting')
    later(still ? 0 : 1250, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 600, music.start)
  }
  // The needle embroiders the names, then the muslin waits to be lifted. A
  // tap while the needle is still working lifts it as soon as it finishes.
  const embroider = () => {
    if (still) { finish(); return }
    go('stitching')
    later(2300, () => {
      if (stageRef.current !== 'stitching') return
      go('stitched')
      if (eager.current) later(350, finish)
    })
    later(7300, () => { if (stageRef.current === 'stitched') finish() })
  }
  const proceed = () => {
    if (stageRef.current === 'stitched') finish()
    else if (stageRef.current === 'stitching') eager.current = true
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || coverPhotoSrc(page.design) || greeting)
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="cs-section cs-blessing" aria-label="Blessings">
      <div className="cs-panel is-wide">
        <Spray className="cs-corner is-tl" reveal /><Spray className="cs-corner is-br" reveal />
        {greeting && <p className="cs-greeting" data-reveal>Dear {greeting},</p>}
        {content.symbols.length > 0 && <div className="cs-symbols" data-reveal>
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="cs-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="cs-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="cs-blessed" data-reveal>
          {content.blessingIntro && <p className="cs-soft">{content.blessingIntro}</p>}
          <p className="cs-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="cs-blessed" data-reveal>
          {content.eldersIntro && <p className="cs-soft">{content.eldersIntro}</p>}
          <p className="cs-elders">{content.elders}</p>
          {content.eldersNote && <p className="cs-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="cs-photo" data-reveal>
          <span className="cs-photo-hoop"><img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} /></span>
        </figure>}
        {content.intro && <p className="cs-intro" data-reveal>{content.intro}</p>}
      </div>
    </section>,
    hero: () => <section className="cs-section cs-hero" aria-label={coupleTitle}>
      <Paisley className="cs-hero-keri is-l" /><Paisley className="cs-hero-keri is-r" />
      <Spray className="cs-hero-spray is-tr" /><Spray className="cs-hero-spray is-bl" />
      <div className="cs-hero-words">
        {content.title && <p className="cs-hero-title" data-reveal>{content.title}</p>}
        <h1 className="cs-names" data-reveal>
          <span className="cs-sr">{coupleTitle}</span>
          <Stitched text={names[0]} className="cs-name" />
          {names[1] && <><span className="cs-amp" aria-hidden="true">&amp;</span><Stitched text={names[1]} className="cs-name" /></>}
        </h1>
        <Bel className="cs-bel is-hero" reveal />
        <p className="cs-date" data-reveal>{longDate(page.date)}</p>
        <div className="cs-actions" data-reveal>
          {events.length > 0 && <button type="button" className="cs-button" onClick={calendar}>{Icon.calendar}Save the date</button>}
          {rsvp && <a className="cs-button is-quiet" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
        </div>
        <p className="cs-scroll" aria-hidden="true"><span />Scroll softly</p>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="cs-section cs-couple" aria-labelledby="cs-couple">
      <Head kicker="Two threads, one pattern" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="cs-couple" />
      <div className="cs-pair">
        {shownPeople.map(([label, person], i) => <Person key={label} label={label} person={person} side={i} />)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="cs-section cs-functions" aria-labelledby="cs-events">
      <Head kicker="One vine, many blossoms" title="The Celebrations" id="cs-events" />
      {sharedPlace && <a className="cs-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
        {Icon.pin}<span>All celebrations at <strong>{sharedPlace}</strong></span>
      </a>}
      <Vine events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="cs-section cs-rsvp" id="rsvp" aria-labelledby="cs-rsvp">
      <Head kicker="A word from you" title="Say you’ll be there" id="cs-rsvp" />
      {content.rsvpBy && <p className="cs-soft cs-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="cs-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => <>{content.families.map((family, i) => <section className="cs-section cs-families" key={i} aria-labelledby={'cs-family-' + i}>
      <Head kicker="Embroidered with love by" title={family.heading || 'Our Families'} id={'cs-family-' + i} />
      <div className="cs-grid">
        {family.cards.map((card, j) => <article className="cs-panel cs-family" key={j} data-reveal>
          <Buti className="cs-family-buti" reveal />
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="cs-family-line" key={k}>
            {line.relation && <p className="cs-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="cs-name-line" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </section>)}</>,
    venue: () => (places.length > 0 || content.dressCode) && <section className="cs-section cs-venue" aria-labelledby="cs-venue">
      <Head kicker="Where we gather" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="cs-venue" />
      <div className="cs-panel is-wide cs-place-card" data-reveal>
        <Paisley className="cs-place-motif" reveal />
        {places.map(place => <div className="cs-place" key={place.place}>
          {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
          {place.address && <p className="cs-address">{place.address}</p>}
          {!sharedPlace && mapLink(place) && <a className="cs-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </div>)}
        {content.dressCode && <div className="cs-place is-attire">
          <p className="cs-label">What to wear</p>
          <p className="cs-address">{content.dressCode}</p>
        </div>}
        <div className="cs-actions">
          {events.length > 0 && <button type="button" className="cs-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {sharedPlace && mapLink(events[0]) && <a className="cs-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="cs-section cs-contacts" aria-labelledby="cs-contacts">
      <Head kicker="For anything at all" title="Speak to the Family" id="cs-contacts" />
      <ul className="cs-contact-list">
        {content.contacts.map(contact => <li className="cs-panel cs-contact" key={contact.name + contact.phone} data-reveal>
          <span className="cs-initial" aria-hidden="true">{contact.name.trim().charAt(0)}</span>
          <div className="cs-contact-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="cs-label">{contact.role}</p>}
          </div>
          <div className="cs-contact-actions">
            <a className="cs-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="cs-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </section>,
    closing: () => <section className="cs-section cs-closing" aria-label="Closing">
      <Spray className="cs-closing-spray is-l" reveal /><Spray className="cs-closing-spray is-r" reveal />
      <Buti className="cs-closing-buti" reveal />
      {content.closing && <p className="cs-closing-line" data-reveal>{content.closing}</p>}
      <div className="cs-closing-names" data-reveal>
        <Stitched text={names[0]} className="cs-name is-small" />
        {names[1] && <><span className="cs-amp is-small" aria-hidden="true">&amp;</span><Stitched text={names[1]} className="cs-name is-small" /></>}
        <span className="cs-sr">{coupleTitle}</span>
      </div>
      {sharedPlace && <div className="cs-blessed" data-reveal>
        <p className="cs-elders">{sharedPlace}</p>
        {events[0].address && <p className="cs-note">{events[0].address}</p>}
      </div>}
      {content.hosts && <div className="cs-blessed" data-reveal>
        {content.regardsIntro && <p className="cs-soft">{content.regardsIntro}</p>}
        <p className="cs-hosts">{content.hosts}</p>
      </div>}
      <span className="cs-hem is-end" aria-hidden="true" />
    </section>,
  }

  const Container = embedded ? 'div' : 'main'
  return <div className={'t-chikankari-shadow' + (stitchIn ? ' is-stitching' : '')} data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={embroider} onContinue={proceed} />}
    <div className="cs-ground" aria-hidden="true"><span className="cs-ground-jaali" /></div>
    {preview && <p className="cs-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="cs-main" ref={root} aria-hidden={!open && stage !== 'lifting'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'cs-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
