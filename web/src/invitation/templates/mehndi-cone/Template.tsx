import { Fragment, useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode, RefObject } from 'react'
import { EventArt, Icon, Medallion } from '../../art'
import { downloadCalendar, mapLink, reducedMotion, useCountdown, useFitText, useFonts, useReveal, whatsappNumber } from '../../effects'
import { coupleNames, iconFor } from '../../model'
import { dayKey, dayLabel, lines, longDate, timeLabel } from '../../format'
import { useMusic } from '../../music'
import type { InvitationContent, InvitationEvent, InvitationPerson, SectionKey } from '../../model'
import type { TemplateProps } from '../../types'
import { SectionAnchor } from '../../SectionAnchor'
import { coverPhotoSrc } from '../../photos'
import { Cone, Corner, Feather, HennaMandala, Initials, Lace, Paisley, Pavilion, PIPED, Rosette, Rule, Vine, initialSlots, strokes } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Lustria&family=Sacramento&family=Karla:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-mehndi-cone-locked'

type Stage = 'closed' | 'piping' | 'piped' | 'leaving' | 'done'
type Pipe = 'idle' | 'run' | 'full'

// Pipes the mandala onto a canvas stroke by stroke, the way a cone lays down
// paste: a dark line with a soft raised shine. The cone's tip follows the
// line being drawn. Only the canvas and the cone's transform change.
function usePiping(canvas: RefObject<HTMLCanvasElement | null>, cone: RefObject<HTMLDivElement | null>, mode: Pipe) {
  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context || mode === 'idle') return
    const style = getComputedStyle(element)
    const ink = style.getPropertyValue('--mc-henna').trim() || '#5a2410'
    const shine = style.getPropertyValue('--mc-henna-shine').trim() || '#b06a3a'
    let size = 0, frame = 0, start = 0, tipX = 120, tipY = 150
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      size = element.clientWidth
      element.width = element.height = Math.round(size * ratio)
      const scale = (size * ratio) / 400
      context.setTransform(scale, 0, 0, scale, (size * ratio) / 2, (size * ratio) / 2)
    }
    const paint = (time: number) => {
      context.clearRect(-200, -200, 400, 400)
      context.lineCap = 'round'
      context.lineJoin = 'round'
      let lead: [number, number] | null = null, leadStart = -1
      for (const pass of [0, 1]) {
        context.strokeStyle = context.fillStyle = pass ? shine : ink
        context.globalAlpha = pass ? 0.38 : 1
        for (const stroke of strokes) {
          const done = Math.min(1, (time - stroke.s) / stroke.d)
          if (done <= 0) continue
          if (stroke.dot) {
            const [x, y] = stroke.p[0], grow = 0.6 + 0.4 * done
            context.beginPath()
            if (pass) context.arc(x - stroke.w * 0.13, y - stroke.w * 0.13, stroke.w * 0.15, 0, Math.PI * 2)
            else context.arc(x, y, (stroke.w / 2) * grow, 0, Math.PI * 2)
            context.fill()
            if (!pass && stroke.lead && stroke.s >= leadStart) { lead = [x, y]; leadStart = stroke.s }
            continue
          }
          const reach = done * (stroke.p.length - 1), whole = Math.floor(reach), part = reach - whole
          context.lineWidth = pass ? stroke.w * 0.34 : stroke.w
          context.beginPath()
          context.moveTo(stroke.p[0][0], stroke.p[0][1])
          for (let i = 1; i <= whole; i++) context.lineTo(stroke.p[i][0], stroke.p[i][1])
          let end = stroke.p[whole]
          if (part > 0 && whole + 1 < stroke.p.length) {
            const next = stroke.p[whole + 1]
            end = [end[0] + (next[0] - end[0]) * part, end[1] + (next[1] - end[1]) * part]
            context.lineTo(end[0], end[1])
          }
          if (pass) context.translate(-stroke.w * 0.12, -stroke.w * 0.12)
          context.stroke()
          if (pass) context.translate(stroke.w * 0.12, stroke.w * 0.12)
          if (!pass && stroke.lead && stroke.s >= leadStart) { lead = end; leadStart = stroke.s }
        }
      }
      context.globalAlpha = 1
      // After the lace, the cone visits each hidden initial in turn.
      if (time > PIPED - 0.1) lead = initialSlots[time > PIPED + 0.16 ? 1 : 0]
      if (lead) {
        const ease = time > PIPED - 0.1 ? 0.18 : 0.42
        tipX += (lead[0] - tipX) * ease
        tipY += (lead[1] - tipY) * ease
      }
      const node = cone.current
      if (node) node.style.transform = `translate(${((tipX + 200) / 400) * size}px, ${((tipY + 200) / 400) * size}px)`
    }
    resize()
    if (mode === 'full') {
      paint(99)
      const onResize = () => { resize(); paint(99) }
      window.addEventListener('resize', onResize)
      return () => window.removeEventListener('resize', onResize)
    }
    const tick = (now: number) => {
      if (!start) start = now
      const time = (now - start) / 1000
      paint(time)
      if (time < PIPED + 0.6) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize) }
  }, [canvas, cone, mode])
}

function Opening({ names, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; date: string; greeting?: string; hint: string; stage: Stage; onOpen: () => void; onContinue: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cone = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  usePiping(canvas, cone, stage === 'closed' ? 'idle' : stage === 'piping' ? 'run' : 'full')
  const couple = names.filter(Boolean).join(' and ')
  const initials: [string, string] = [names[0].charAt(0).toUpperCase(), names[1].charAt(0).toUpperCase()]
  return <div className="mc-opening" data-stage={stage} onClick={() => stage !== 'closed' && onContinue()}>
    <Corner className="mc-op-corner is-tl" /><Corner className="mc-op-corner is-tr" />
    <Corner className="mc-op-corner is-bl" /><Corner className="mc-op-corner is-br" />
    <Vine className="mc-op-vine is-top" /><Vine className="mc-op-vine is-bottom" />
    <Feather className="mc-op-feather is-l" /><Feather className="mc-op-feather is-r" />

    <div className="mc-op-top">
      {greeting && <p className="mc-op-dear">Dear {greeting},</p>}
      <p className="mc-op-kicker">An invitation, drawn by hand</p>
    </div>

    <button type="button" className="mc-op-stage" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
      aria-label={'Pick up the henna cone and open the wedding invitation of ' + couple}>
      <span className="mc-op-guide" aria-hidden="true" />
      <span className="mc-op-guide is-inner" aria-hidden="true" />
      <HennaMandala initials={['', '']} className="mc-op-ghost" />
      <canvas ref={canvas} className="mc-op-canvas" aria-hidden="true" />
      <svg className="mc-op-initials" viewBox="-200 -200 400 400" aria-hidden="true" focusable="false"><Initials initials={initials} /></svg>
      <span className="mc-op-cone" ref={cone} aria-hidden="true"><span className="mc-op-cone-in"><Cone /></span></span>
    </button>

    <div className="mc-op-names" aria-hidden={stage === 'closed'}>
      <p className="mc-op-pair">
        <span ref={first}>{names[0]}</span>
        {names[1] && <><em>&amp;</em><span ref={second}>{names[1]}</span></>}
      </p>
      <p className="mc-op-date">{date}</p>
    </div>

    <p className="mc-op-hint" aria-live="polite">
      {stage === 'closed' ? (hint || 'Tap the cone and watch the henna appear') : stage === 'piping' ? ' ' : 'Tap anywhere to continue'}
    </p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="mc-head" data-reveal>
    {kicker && <p className="mc-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Rule />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="mc-section mc-countdown" aria-labelledby="mc-count">
    <div className="mc-wrap">
      <p className="mc-kicker" id="mc-count" data-reveal>Counting the days till the colour deepens</p>
      <div className="mc-dots" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label]) => <div className="mc-dot" key={label}>
          <span className="mc-dot-face"><Rosette /><strong>{String(value).padStart(2, '0')}</strong></span>
          <span className="mc-dot-label">{label}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Person({ label, person, side }: { label: string; person: InvitationPerson; side: 'l' | 'r' }) {
  return <article className={'mc-person is-' + side} data-reveal>
    <Feather className="mc-person-feather" />
    <div className="mc-person-in">
      <p className="mc-label">{label}</p>
      {person.honorific && <p className="mc-honorific">{person.honorific}</p>}
      <h3>{person.name}</h3>
      {person.parents && <>
        <Vine className="mc-person-vine" />
        <p className="mc-label">{person.parentLabel}</p>
        <p className="mc-parents">{person.parents}</p>
      </>}
    </div>
  </article>
}

function Arches({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="mc-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="mc-day">
      <p className="mc-day-label" data-reveal>
        <Paisley className="is-l" />
        <span>{days.size > 1 && <small>Day {d + 1}</small>}{dayLabel(dayEvents[0].startsAt, zone)}</span>
        <Paisley className="is-r" />
      </p>
      <ol className={'mc-arches' + (dayEvents.length === 1 ? ' is-single' : '')}>
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="mc-arch" data-reveal>
            <span className="mc-arch-crown" aria-hidden="true"><Rosette petals={12} /><EventArt icon={iconFor(event, style)} /></span>
            <div className="mc-arch-in">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="mc-arch-sub">{style.subtitle}</p>}
              <p className="mc-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="mc-arch-place">
                {Icon.pin}<span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
              </p>}
            </div>
            <Lace className="mc-arch-cuff" id={'mc-cuff-' + event.id} />
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="mc-section mc-families" key={i} aria-labelledby={'mc-family-' + i}>
    <div className="mc-wrap">
      <Head kicker="The hands that hold us" title={family.heading || 'Our Families'} id={'mc-family-' + i} />
      <div className="mc-grid">
        {family.cards.map((card, j) => <article className="mc-card mc-family" key={j} data-reveal>
          <Corner className="mc-card-corner is-tl" /><Corner className="mc-card-corner is-br" />
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="mc-family-line" key={k}>
            {line.relation && <p className="mc-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="mc-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function MehndiCone({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'henna-haldi')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [found, setFound] = useState(false)
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const game = options.findInitials !== false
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
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 800, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 900, music.start)
  }
  // The cone pipes the mandala, then writes the initials into two petals and
  // the names appear. A tap at any point after that carries on to the page.
  const pipe = () => {
    if (still) { finish(); return }
    go('piping')
    later(PIPED * 1000 + 350, () => { if (stageRef.current === 'piping') go('piped') })
    later(PIPED * 1000 + 5400, () => { if (stageRef.current === 'piped') finish() })
  }

  const sharedPlace = events.length > 0 && events.every(event => event.place && event.place === events[0].place) ? events[0].place : ''
  const places = [...new Map(events.filter(event => event.place).map(event => [event.place, event])).values()]
  const target = events.length ? Date.parse(events[0].startsAt) : Date.parse(page.date + 'T00:00:00Z')
  const calendar = () => downloadCalendar(names.filter(Boolean).join('-') + '-wedding.ics', coupleTitle + ' Wedding', events,
    content.dressCode ? 'Dress code: ' + content.dressCode : '')
  const people: [string, InvitationPerson][] = content.brideFirst
    ? [['The Bride', content.bride], ['The Groom', content.groom]] : [['The Groom', content.groom], ['The Bride', content.bride]]
  const shownPeople = people.filter(([, person]) => person.name)
  const initials: [string, string] = [names[0].charAt(0).toUpperCase(), names[1].charAt(0).toUpperCase()]
  const hasBlessing = !!(content.symbols.length || content.invocation || content.shloka || content.deity || content.elders || content.intro || coverPhotoSrc(page.design))
  const toRsvp = (event: MouseEvent) => { event.preventDefault(); document.getElementById('rsvp')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }) }
  const foundLine = names.filter(Boolean).map((name, i) => initials[i] + ' for ' + name).join(' and ')

  const render: Record<SectionKey, () => ReactNode> = {
    hero: () => <section className="mc-section mc-hero" aria-label={coupleTitle}>
      <div className="mc-wrap mc-hero-grid">
        <div className="mc-hero-words">
          {greeting && <p className="mc-dear" data-reveal>Dear {greeting},</p>}
          {content.title && <p className="mc-kicker" data-reveal>{content.title}</p>}
          <h1 className="mc-names" data-reveal>
            <span ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="mc-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="mc-date" data-reveal>{longDate(page.date)}</p>
          <div className="mc-actions" data-reveal>
            {events.length > 0 && <button type="button" className="mc-button" onClick={calendar}>{Icon.calendar}Save the date</button>}
            {rsvp && <a className="mc-button is-quiet" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
          </div>
        </div>
        <div className="mc-hero-art" data-reveal data-found={found || undefined}>
          {game
            ? <button type="button" className="mc-hero-mandala" aria-pressed={found} onClick={() => setFound(value => !value)}
              aria-label={found ? 'Hide the initials again' : 'Show the initials hidden in the henna'}>
              <HennaMandala initials={initials} />
            </button>
            : <div className="mc-hero-mandala"><HennaMandala initials={initials} /></div>}
          {game && <p className="mc-find" aria-live="polite">
            {found ? <><strong>Found them!</strong> {foundLine}</> : <><Cone className="is-mini" />Our initials hide in this henna. <strong>Tap to find them.</strong></>}
          </p>}
        </div>
      </div>
      <p className="mc-onward" aria-hidden="true"><span>Scroll on</span><i /></p>
    </section>,
    blessing: () => hasBlessing && <section className="mc-section mc-blessing">
      <div className="mc-wrap">
        <div className="mc-card mc-blessing-card" data-reveal>
          <Corner className="mc-card-corner is-tl" /><Corner className="mc-card-corner is-tr" />
          <Corner className="mc-card-corner is-bl" /><Corner className="mc-card-corner is-br" />
          {content.symbols.length > 0 && <div className="mc-symbols">
            {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
          </div>}
          {content.invocation && <p className="mc-invocation" lang="hi">{content.invocation}</p>}
          {content.shloka && <p className="mc-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
          {(content.invocation || content.shloka) && (content.deity || content.elders) && <Rule />}
          {content.deity && <div className="mc-blessed">
            {content.blessingIntro && <p className="mc-soft">{content.blessingIntro}</p>}
            <p className="mc-deity">{content.deity}</p>
          </div>}
          {content.elders && <div className="mc-blessed">
            {content.eldersIntro && <p className="mc-soft">{content.eldersIntro}</p>}
            <p className="mc-elders">{content.elders}</p>
            {content.eldersNote && <p className="mc-note">{content.eldersNote}</p>}
          </div>}
          {coverPhotoSrc(page.design) && <figure className="mc-photo">
            <img src={coverPhotoSrc(page.design)} alt={coupleTitle} />
          </figure>}
          {content.intro && <p className="mc-intro">{content.intro}</p>}
        </div>
      </div>
    </section>,
    couple: () => shownPeople.length > 0 && <section className="mc-section mc-couple" aria-labelledby="mc-couple">
      <div className="mc-wrap">
        <Head kicker="Two hands, one design" title={shownPeople.map(([label]) => label).join(' & ')} id="mc-couple" />
        <div className={'mc-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person], i) => <Person key={label} label={label} person={person} side={i ? 'r' : 'l'} />)}
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    events: () => events.length > 0 && <section className="mc-section mc-functions" aria-labelledby="mc-events">
      <div className="mc-wrap">
        <Head kicker="Every celebration, drawn by hand" title="The Celebrations" id="mc-events" />
        {sharedPlace && <a className="mc-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        </a>}
        <Arches events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="mc-section mc-rsvp" id="rsvp" aria-labelledby="mc-rsvp">
      <div className="mc-wrap">
        <Head kicker="Write back to us" title="Will you be there?" id="mc-rsvp" />
        {content.rsvpBy && <p className="mc-soft mc-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="mc-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="mc-section mc-venue" aria-labelledby="mc-venue">
      <div className="mc-wrap">
        <Head kicker="Where we gather" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="mc-venue" />
        <div className="mc-card mc-venue-card" data-reveal>
          <Pavilion className="mc-venue-art" />
          {places.map(place => <div className="mc-place" key={place.place}>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="mc-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="mc-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="mc-place is-attire">
            <p className="mc-label">What to wear</p>
            <p className="mc-address">{content.dressCode}</p>
          </div>}
          <div className="mc-actions">
            {events.length > 0 && <button type="button" className="mc-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="mc-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="mc-section mc-contacts-section" aria-labelledby="mc-contacts">
      <div className="mc-wrap">
        <Head kicker="Questions? Give us a ring" title="Family to Call" id="mc-contacts" />
        <ul className="mc-contacts">
          {content.contacts.map(contact => <li className="mc-contact" key={contact.name + contact.phone} data-reveal>
            <span className="mc-contact-badge" aria-hidden="true"><Rosette petals={8} /><b>{contact.name.charAt(0).toUpperCase()}</b></span>
            <div className="mc-contact-who">
              <h3>{contact.name}</h3>
              {contact.role && <p className="mc-label">{contact.role}</p>}
            </div>
            <div className="mc-contact-actions">
              <a className="mc-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="mc-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="mc-section mc-closing" aria-label="Closing">
      <div className="mc-wrap">
        <div className="mc-closing-feathers" aria-hidden="true" data-reveal><Feather className="is-l" /><Rosette petals={12} bloom /><Feather className="is-r" /></div>
        {content.closing && <p className="mc-closing-line" data-reveal>{content.closing}</p>}
        <p className="mc-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="mc-blessed" data-reveal>
          <p className="mc-elders">{sharedPlace}</p>
          {events[0].address && <p className="mc-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="mc-blessed" data-reveal>
          {content.regardsIntro && <p className="mc-soft">{content.regardsIntro}</p>}
          <p className="mc-hosts">{content.hosts}</p>
        </div>}
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-mehndi-cone" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={pipe} onContinue={finish} />}
    <div className="mc-edges" aria-hidden="true"><Lace className="is-l" id="mc-edge-l" /><Lace className="is-r" id="mc-edge-r" /></div>
    {preview && <p className="mc-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="mc-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <Lace className="mc-band is-top" id="mc-band-top" />
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}</Fragment>)}
      <Lace className="mc-band is-bottom" id="mc-band-bottom" />
    </Container>

    {music.available && open && <button type="button" className={'mc-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
