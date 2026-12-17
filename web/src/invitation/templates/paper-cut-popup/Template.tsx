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
import { Bird, Cloud, FarHills, FrontHills, Kite, Palace, Sun, TabArrow, TreeHills, VenueMap, Vignette } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Young+Serif&family=Caveat:wght@500;600&family=Nunito:wght@400;600;700;800&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-paper-cut-popup-locked'

type Stage = 'closed' | 'rising' | 'popped' | 'leaving' | 'done'

const chapters = ['Chapter one', 'Chapter two', 'Chapter three', 'Chapter four', 'Chapter five', 'Chapter six', 'Chapter seven']
// Paper pieces drifting behind the page: kind, left %, top %, depth (scroll speed), size.
const drifters: [0 | 1 | 2, number, number, number, number][] = [
  [0, -6, 8, .18, 150], [0, 84, 22, .32, 120], [1, 90, 52, .5, 54], [0, -8, 46, .42, 110], [2, 3, 30, .26, 30],
  [0, 82, 74, .22, 150], [2, 90, 90, .38, 26], [1, 2, 80, .56, 46], [0, 88, 96, .3, 90],
]

// The pop-up scene: five sheets of paper, back to front. In the opening they
// rise from flat one after another; on the page they separate as you scroll.
function Scene({ className, depth }: { className: string; depth?: boolean }) {
  return <div className={'pp-scene ' + className} data-depth={depth ? '' : undefined} aria-hidden="true">
    <div className="pp-layer is-sky" style={{ '--i': 0 } as CSSProperties}>
      <Sun className="pp-sun" />
      <Cloud className="pp-cloud is-a" /><Cloud className="pp-cloud is-b" />
      <Bird className="pp-bird is-a" /><Bird className="pp-bird is-b" />
    </div>
    <div className="pp-layer is-far" style={{ '--i': 1 } as CSSProperties}><FarHills /></div>
    <div className="pp-layer is-palace" style={{ '--i': 2 } as CSSProperties}><Palace className="pp-palace" /></div>
    <div className="pp-layer is-trees" style={{ '--i': 3 } as CSSProperties}><TreeHills /></div>
    <div className="pp-layer is-front" style={{ '--i': 4 } as CSSProperties}><FrontHills /></div>
  </div>
}

function Opening({ names, title, date, greeting, line, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; line: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  const couple = names.filter(Boolean).join(' and ')
  const up = stage !== 'closed'
  return <div className="pp-opening" data-stage={stage} onClick={() => stage === 'popped' && onContinue()}>
    <div className="pp-opening-words">
      {greeting && <p className="pp-opening-dear">Dear {greeting},</p>}
      <div className="pp-banner" aria-hidden={!up}>
        {title && <p className="pp-banner-title">{title}</p>}
        <p className="pp-banner-names">
          <span ref={first}>{names[0]}</span>
          {names[1] && <><em>&amp;</em><span ref={second}>{names[1]}</span></>}
        </p>
        <p className="pp-banner-date">{date}</p>
      </div>
    </div>
    <Scene className="is-opening" />
    <div className="pp-cover-wrap">
      <div className="pp-cover" aria-hidden={up}>
        <Vignette kind={3} />
        <p className="pp-cover-line">{line || 'A little paper world, folded flat just for you'}</p>
        <p className="pp-cover-names">{names[0]}{names[1] && <> &amp; {names[1]}</>}</p>
        <button type="button" className="pp-tab" data-open
          onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
          aria-label={'Pull the tab to pop up the wedding invitation of ' + couple}>
          <span className="pp-tab-paper"><TabArrow /><span>Pull to pop up</span></span>
        </button>
      </div>
    </div>
    <p className="pp-opening-hint" aria-live="polite">{stage === 'popped' ? 'Tap anywhere to turn the page' : 'Every fold opens into a celebration'}</p>
  </div>
}

function Head({ kicker, title, id, kind }: { kicker?: string; title: string; id: string; kind: number }) {
  return <header className="pp-head" data-reveal>
    <Vignette kind={kind} />
    {kicker && <p className="pp-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="pp-section pp-countdown" aria-labelledby="pp-count">
    <p className="pp-kicker" id="pp-count" data-reveal>Until the story begins</p>
    <div className="pp-tents" role="timer" aria-live="off">
      {cells.map(([value, label]) => <div className="pp-tent" key={label} data-reveal>
        <strong>{String(value).padStart(2, '0')}</strong>
        <span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  const name = useRef<HTMLHeadingElement>(null)
  useFitText(name, person.name)
  return <article className="pp-card pp-person" data-reveal>
    <span className="pp-initial" aria-hidden="true">{person.name.trim().charAt(0).toUpperCase()}</span>
    <p className="pp-role">{label}</p>
    {person.honorific && <p className="pp-honorific">{person.honorific}</p>}
    <div className="pp-fit"><h3 ref={name}>{person.name}</h3></div>
    {person.parents && <>
      <p className="pp-label">{person.parentLabel}</p>
      <p className="pp-parents">{person.parents}</p>
    </>}
  </article>
}

function Chapters({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="pp-chapters">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="pp-chapter">
      <p className="pp-bookmark" data-reveal>
        {days.size > 1 && <span className="pp-bookmark-n">{chapters[d] ?? 'Chapter ' + (d + 1)}</span>}
        <span>{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className="pp-scenes">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="pp-card pp-event" data-reveal>
            <span className="pp-stand"><EventArt icon={iconFor(event, style)} /></span>
            <h3>{event.name}</h3>
            {style?.subtitle && <p className="pp-event-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
            <p className="pp-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
            {!sharedPlace && event.place && <p className="pp-event-place">
              {Icon.pin}<span>{event.place}</span>
              {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
            </p>}
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="pp-section" key={i} aria-labelledby={'pp-family-' + i}>
    <Head kicker="The whole cast" title={family.heading || 'Our Families'} id={'pp-family-' + i} kind={1} />
    <div className="pp-grid">
      {family.cards.map((card, j) => <article className="pp-card pp-family" key={j} data-reveal>
        {card.title && <h3>{card.title}</h3>}
        {card.lines.map((line, k) => <div className="pp-family-line" key={k}>
          {line.relation && <p className="pp-label">{line.relation}</p>}
          {lines(line.names).map(name => <p className="pp-name" key={name}>{name}</p>)}
        </div>)}
      </article>)}
    </div>
  </section>)}</>
}

// The signature touch: the scene layers, section vignettes and the paper sky
// behind the page all move at different speeds as the guest scrolls.
function useDepth(root: RefObject<HTMLElement | null>, sky: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const page = root.current, back = sky.current
    if (!page || !back || !active || reducedMotion()) return
    const scenes = [...page.querySelectorAll<HTMLElement>('[data-depth]')]
    const pieces = [...back.children] as HTMLElement[]
    let frame = 0
    const draw = () => {
      frame = 0
      const height = window.innerHeight, y = window.scrollY, loop = height + 320
      for (const scene of scenes) {
        const box = scene.getBoundingClientRect()
        if (box.bottom < -200 || box.top > height + 200) continue
        const p = Math.max(-1.2, Math.min(1.2, (box.top + box.height / 2 - height / 2) / height))
        scene.style.setProperty('--p', p.toFixed(3))
      }
      pieces.forEach((piece, i) => {
        const [, , top, speed] = drifters[i]
        const at = ((top / 100 * loop - y * speed) % loop + loop) % loop - 160
        piece.style.transform = `translate3d(0, ${(at - top / 100 * height).toFixed(1)}px, 0)`
      })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw) }
    draw()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      scenes.forEach(scene => scene.style.removeProperty('--p'))
    }
  }, [root, sky, active])
}

export default function PaperPopup({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'pastel')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const sky = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  const depth = options.parallax !== false
  useReveal(root, open)
  useDepth(root, sky, open && depth)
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
    later(still ? 0 : 950, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1000, music.start)
  }
  const pull = () => {
    if (still) { finish(); return }
    go('rising')
    later(2200, () => { if (stageRef.current === 'rising') go('popped') })
    later(7400, () => { if (stageRef.current === 'popped') finish() })
  }
  // While the sheets are still rising a tap lets them finish; once the scene
  // stands (or on the studio's second click) the page continues.
  const proceed = () => { if (stageRef.current === 'popped') finish() }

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
    blessing: () => hasBlessing && <section className="pp-section pp-blessing">
      <div className="pp-card pp-blessing-card" data-reveal>
        {content.symbols.length > 0 && <div className="pp-symbols">
          {content.symbols.map((symbol, i) => <span className={'pp-disc' + ((content.symbols.length === 3 ? i === 1 : i === 0) ? ' is-large' : '')} key={symbol}>
            <Medallion symbol={symbol} />
          </span>)}
        </div>}
        {content.invocation && <p className="pp-invocation" lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="pp-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="pp-blessed">
          {content.blessingIntro && <p className="pp-hand">{content.blessingIntro}</p>}
          <p className="pp-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="pp-blessed">
          {content.eldersIntro && <p className="pp-hand">{content.eldersIntro}</p>}
          <p className="pp-elders">{content.elders}</p>
          {content.eldersNote && <p className="pp-note">{content.eldersNote}</p>}
        </div>}
      </div>
      {coverPhotoSrc(page.design) && <figure className="pp-photo" data-reveal>
        <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        <i className="pp-corner is-tl" /><i className="pp-corner is-tr" /><i className="pp-corner is-bl" /><i className="pp-corner is-br" />
      </figure>}
      {content.intro && <p className="pp-intro" data-reveal>{content.intro}</p>}
    </section>,
    hero: () => <section className="pp-section pp-hero" aria-label={coupleTitle}>
      {content.title && <p className="pp-hero-title" data-reveal>{content.title}</p>}
      <Scene className="is-hero" depth={depth && !still} />
      <div className="pp-ribbon" data-reveal>
        <h1 className="pp-names">
          <span className="pp-fit"><span ref={firstName}>{names[0]}</span></span>
          {names[1] && <><span className="pp-amp">&amp;</span><span className="pp-fit"><span ref={secondName}>{names[1]}</span></span></>}
        </h1>
      </div>
      <p className="pp-date" data-reveal>{longDate(page.date)}</p>
      <div className="pp-actions" data-reveal>
        {events.length > 0 && <button type="button" className="pp-btn" onClick={calendar}>{Icon.calendar}Pencil in the date</button>}
        {rsvp && <a className="pp-btn is-soft" href="#rsvp" onClick={toRsvp}>Write your reply</a>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="pp-section pp-couple" aria-labelledby="pp-couple">
      <Head kicker="Our two main characters" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="pp-couple" kind={0} />
      <div className="pp-pair">
        {shownPeople.map(([label, person], i) => <Fragment key={label}>
          {i > 0 && <span className="pp-pair-amp" aria-hidden="true">&amp;</span>}
          <Person label={label} person={person} />
        </Fragment>)}
      </div>
    </section>,
    events: () => events.length > 0 && <section className="pp-section pp-functions" aria-labelledby="pp-events">
      <Head kicker="Page by page, day by day" title="How the Story Unfolds" id="pp-events" kind={2} />
      {sharedPlace && <a className="pp-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
        {Icon.pin}<span>Every page is set at <strong>{sharedPlace}</strong></span>
      </a>}
      <Chapters events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
    </section>,
    rsvp: () => rsvp && <section className="pp-section pp-rsvp" id="rsvp" aria-labelledby="pp-rsvp">
      <Head kicker="A page kept for you" title="Will you be in the story?" id="pp-rsvp" kind={0} />
      {content.rsvpBy && <p className="pp-hand pp-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
      <div className="pp-rsvp-body" data-reveal>{rsvp}</div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="pp-section pp-venue" aria-labelledby="pp-venue">
      <Head kicker="The setting" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="pp-venue" kind={2} />
      <div className="pp-card pp-place-card" data-reveal>
        <VenueMap />
        {places.map(place => <div className="pp-place" key={place.place}>
          {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
          {place.address && <p className="pp-address">{place.address}</p>}
          {!sharedPlace && mapLink(place) && <a className="pp-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </div>)}
        {content.dressCode && <div className="pp-place is-attire">
          <p className="pp-label">What to wear</p>
          <p className="pp-address">{content.dressCode}</p>
        </div>}
        <div className="pp-actions">
          {events.length > 0 && <button type="button" className="pp-btn is-soft" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {sharedPlace && mapLink(events[0]) && <a className="pp-btn" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="pp-section" aria-labelledby="pp-contacts">
      <Head kicker="Lost a page? Ring us" title="Who to Call" id="pp-contacts" kind={1} />
      <ul className="pp-tags">
        {content.contacts.map(contact => <li className="pp-card pp-tag" key={contact.name + contact.phone} data-reveal>
          <span className="pp-tag-hole" aria-hidden="true" />
          <div className="pp-tag-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="pp-label">{contact.role}</p>}
          </div>
          <div className="pp-tag-actions">
            <a className="pp-btn is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="pp-btn is-small is-soft" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </section>,
    closing: () => <section className="pp-section pp-closing" aria-label="Closing">
      {content.closing && <p className="pp-closing-line" data-reveal>{content.closing}</p>}
      <div className="pp-fit" data-reveal><p className="pp-closing-names" ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p></div>
      {sharedPlace && <div className="pp-blessed" data-reveal>
        <p className="pp-elders">{sharedPlace}</p>
        {events[0].address && <p className="pp-note">{events[0].address}</p>}
      </div>}
      {content.hosts && <div className="pp-blessed" data-reveal>
        {content.regardsIntro && <p className="pp-hand">{content.regardsIntro}</p>}
        <p className="pp-hosts">{content.hosts}</p>
      </div>}
      <Scene className="is-closing" depth={depth && !still} />
      <p className="pp-fin" data-reveal>and so the story begins</p>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-paper-cut-popup" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} line={String(options.openingLine ?? '')}
      stage={stage} onOpen={pull} onContinue={proceed} />}
    <div className="pp-sky" ref={sky} aria-hidden="true">
      {drifters.map(([kind, left, top, , size], i) => {
        const style = { left: left + '%', top: top + '%', width: size + 'px' } as CSSProperties
        return kind === 0 ? <Cloud key={i} className="pp-drift" style={style} />
          : kind === 1 ? <Kite key={i} className="pp-drift" style={style} /> : <Bird key={i} className="pp-drift" style={style} />
      })}
    </div>
    {preview && <p className="pp-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="pp-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {greeting && <p className="pp-greeting">Dear {greeting},</p>}
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'pp-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
