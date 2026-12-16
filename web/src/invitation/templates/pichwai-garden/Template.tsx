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
import { Cow, CowFrieze, Fringe, Kadamba, Lotus, LotusCrown, Patterns, Pavilion, Pond, Rosette, Valance } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Eczar:wght@500;600;700&family=Rasa:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-pichwai-garden-locked'

type Stage = 'closed' | 'rising' | 'garden' | 'leaving' | 'done'

// Gold dust over the garden: left %, top %, size px, delay s.
const dust: [number, number, number, number][] = [
  [8, 62, 4, 0], [17, 30, 3, -3.1], [26, 74, 5, -1.4], [34, 18, 3, -5.2], [43, 56, 4, -2.3], [52, 82, 3, -4.4],
  [61, 26, 5, -0.8], [69, 66, 3, -3.7], [77, 40, 4, -1.9], [86, 78, 3, -5.8], [93, 22, 4, -2.8], [12, 44, 3, -4.9],
]

function Dust() {
  return <div className="pg-dust" aria-hidden="true">
    {dust.map(([left, top, size, delay], i) => <i key={i} style={{ left: left + '%', top: top + '%', '--s': size + 'px', '--dl': delay + 's' } as CSSProperties} />)}
  </div>
}

// The painted garden: two kadamba trees, cows resting beneath them, and the
// lotus pond in front. Shown behind the curtain and again as the hero.
function Garden({ children, dustOn, className }: { children: ReactNode; dustOn: boolean; className?: string }) {
  return <div className={'pg-garden ' + (className ?? '')}>
    {dustOn && <Dust />}
    <div className="pg-garden-words">{children}</div>
    <div className="pg-grove" aria-hidden="true">
      <span className="pg-orb" />
      <Kadamba className="is-l2" /><Kadamba className="is-r2" />
      <Kadamba className="is-l" /><Kadamba className="is-r" />
      <Cow className="pg-grove-cow is-l" /><Cow className="pg-grove-cow is-r" />
    </div>
    <div className="pg-garden-pond pg-bloom" data-reveal><Pond className="is-back" tiles={8} /><Pond className="is-front" /></div>
  </div>
}

function Opening({ names, title, date, greeting, hint, stage, dustOn, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; dustOn: boolean
  onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  const cloth = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0])
  useFitText(second, names[1])
  useFitText(cloth, names.filter(Boolean).join(' & '))
  const couple = names.filter(Boolean).join(' and ')
  return <div className="pg-opening" data-stage={stage} onClick={() => stage === 'garden' && onContinue()}>
    <Garden dustOn={dustOn} className={stage === 'closed' ? '' : 'is-open'}>
      {greeting && <p className="pg-dear">Dear {greeting},</p>}
      {title && <p className="pg-garden-title">{title}</p>}
      <p className="pg-garden-names" aria-label={couple}>
        <span ref={first}>{names[0]}</span>
        {names[1] && <><em aria-hidden="true">&amp;</em><span ref={second}>{names[1]}</span></>}
      </p>
      <p className="pg-garden-date">{date}</p>
    </Garden>

    <Valance className="pg-garden-valance" />
    <div className="pg-curtain">
      <svg className="pg-curtain-buti" aria-hidden="true" focusable="false"><rect width="100%" height="100%" fill="url(#pg-buti)" /></svg>
      <span className="pg-curtain-folds" aria-hidden="true" />
      {(['l', 'r', 'b'] as const).map(side => <svg key={side} className={'pg-curtain-vine is-' + side} aria-hidden="true" focusable="false">
        <rect width="100%" height="100%" fill={`url(#pg-vine-${side})`} />
      </svg>)}
      <span className="pg-zari is-l" aria-hidden="true" /><span className="pg-zari is-r" aria-hidden="true" />
      <Valance className="pg-curtain-valance" />
      <span className="pg-rod" aria-hidden="true" />
      <div className="pg-curtain-centre">
        <p className="pg-cloth-label">
          {greeting && <span className="pg-cloth-dear">Dear {greeting},</span>}
          {title && <span className="pg-cloth-title">{title}</span>}
          <span className="pg-cloth-names" ref={cloth}>{names[0]}{names[1] && <> &amp; {names[1]}</>}</span>
          <span className="pg-cloth-date">{date}</span>
        </p>
        <button type="button" className="pg-medallion" data-open
          onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
          aria-label={'Raise the curtain and open the wedding invitation of ' + couple}>
          <span className="pg-medallion-ring" aria-hidden="true" />
          <Rosette className="pg-medallion-art" />
        </button>
      </div>
      <Fringe className="pg-curtain-fringe" />
    </div>

    <p className="pg-opening-hint" aria-live="polite">
      {stage === 'garden' ? 'Tap anywhere to enter the garden'
        : stage === 'closed' ? (hint || 'Tap the lotus to raise the curtain') : ' '}
    </p>
  </div>
}

// A painted panel: ivory field inside a lotus-and-leaf border. The border's
// lotuses open when the panel scrolls into view.
function Frame({ children, className, crown = true }: { children: ReactNode; className?: string; crown?: boolean }) {
  return <div className={'pg-frame ' + (className ?? '')}>
    {(['t', 'b', 'l', 'r'] as const).map(side => <svg key={side} className={'pg-band is-' + side} aria-hidden="true" focusable="false">
      <rect width="100%" height="100%" fill={`url(#pg-vine-${side})`} />
    </svg>)}
    {(['tl', 'tr', 'bl', 'br'] as const).map(corner => <span key={corner} className={'pg-corner pg-bloom is-' + corner} data-reveal><Rosette /></span>)}
    {crown && <span className="pg-crown pg-bloom" data-reveal><LotusCrown /></span>}
    <div className="pg-frame-in">{children}</div>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="pg-head" data-reveal>
    {kicker && <p className="pg-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <span className="pg-rule" aria-hidden="true"><i /><b /><i /></span>
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="pg-section pg-countdown" aria-labelledby="pg-count">
    <p className="pg-kicker" id="pg-count" data-reveal>Until the lotuses open for us</p>
    <div className="pg-count" role="timer" aria-live="off">
      {cells.map(([value, label]) => <div className="pg-count-cell pg-bloom" data-reveal key={label}>
        <Rosette />
        <strong>{String(value).padStart(2, '0')}</strong>
        <span>{label}</span>
      </div>)}
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="pg-person" data-reveal>
    <span className="pg-person-lotus pg-bloom" data-reveal><Lotus /></span>
    <p className="pg-person-label">{label}</p>
    {person.honorific && <p className="pg-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <>
      <span className="pg-dots" aria-hidden="true" />
      <p className="pg-label">{person.parentLabel}</p>
      <p className="pg-parents">{person.parents}</p>
    </>}
  </article>
}

function Gatherings({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  return <ol className="pg-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="pg-day">
      <p className="pg-ribbon" data-reveal>
        {days.size > 1 && <span className="pg-ribbon-n">Day {d + 1}</span>}
        <span>{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className="pg-tiles">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          return <li key={event.id} className="pg-tile" data-reveal>
            <div className="pg-tile-arch">
              <Pond className="pg-tile-pond" tiles={2} />
              <span className="pg-tile-roundel"><EventArt icon={iconFor(event, style)} /></span>
            </div>
            <div className="pg-tile-text">
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="pg-tile-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="pg-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="pg-tile-place">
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

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="pg-section" key={i} aria-labelledby={'pg-family-' + i}>
    <Frame>
      <Head kicker="Those who tend this garden" title={family.heading || 'Our Families'} id={'pg-family-' + i} />
      <div className="pg-family-grid">
        {family.cards.map((card, j) => <article className="pg-family" key={j} data-reveal>
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="pg-family-line" key={k}>
            {line.relation && <p className="pg-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="pg-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </Frame>
  </section>)}</>
}

export default function PichwaiGarden({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'deep-green')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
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
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 850, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 950, music.start)
  }
  // The curtain rises, the pond's lotuses open behind it, and the garden waits
  // for a tap (or moves on by itself after a few seconds).
  const raise = () => {
    if (still) { finish(); return }
    go('rising')
    later(2200, () => { if (stageRef.current === 'rising') go('garden') })
    later(7400, () => { if (stageRef.current === 'garden') finish() })
  }
  const proceed = () => { if (stageRef.current === 'garden') finish() }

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
  const frieze = options.cowFrieze !== false
  const dustOn = options.goldDust !== false

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="pg-section pg-blessing">
      <Frame>
        {content.symbols.length > 0 && <div className="pg-symbols" data-reveal>
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="pg-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="pg-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="pg-blessed" data-reveal>
          {content.blessingIntro && <p className="pg-soft">{content.blessingIntro}</p>}
          <p className="pg-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="pg-blessed" data-reveal>
          {content.eldersIntro && <p className="pg-soft">{content.eldersIntro}</p>}
          <p className="pg-elders">{content.elders}</p>
          {content.eldersNote && <p className="pg-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="pg-photo" data-reveal>
          <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
        </figure>}
        {content.intro && <p className="pg-intro" data-reveal>{content.intro}</p>}
      </Frame>
    </section>,
    hero: () => <section className="pg-section pg-hero" aria-label={coupleTitle}>
      <Garden dustOn={dustOn}>
        {content.title && <p className="pg-garden-title" data-reveal>{content.title}</p>}
        <h1 className="pg-names" data-reveal>
          <span ref={firstName}>{names[0]}</span>
          {names[1] && <><span className="pg-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
        </h1>
        <p className="pg-garden-date" data-reveal>{longDate(page.date)}</p>
      </Garden>
      <div className="pg-actions" data-reveal>
        {events.length > 0 && <button type="button" className="pg-button is-gold" onClick={calendar}>{Icon.calendar}Keep the date</button>}
        {rsvp && <a className="pg-button is-line" href="#rsvp" onClick={toRsvp}>Send your reply</a>}
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="pg-section pg-couple" aria-labelledby="pg-couple">
      <Head kicker="Two blossoms of one garden" title={shownPeople.length > 1 ? 'The Couple' : shownPeople[0][0]} id="pg-couple" />
      <div className="pg-pair">
        {shownPeople.map(([label, person]) => <Person key={label} label={label} person={person} />)}
      </div>
    </section>,
    events: () => events.length > 0 && <>
      {frieze && <CowFrieze />}
      <section className="pg-section pg-gatherings" aria-labelledby="pg-events">
        <Head kicker="Painted day by day" title="Gatherings in the Garden" id="pg-events" />
        {sharedPlace && <a className="pg-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every gathering is at <strong>{sharedPlace}</strong></span>
        </a>}
        <Gatherings events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </section>
    </>,
    rsvp: () => rsvp && <section className="pg-section pg-rsvp" id="rsvp" aria-labelledby="pg-rsvp">
      <Frame>
        <Head kicker="A word in return" title="Will you be with us?" id="pg-rsvp" />
        {content.rsvpBy && <p className="pg-soft pg-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="pg-rsvp-body" data-reveal>{rsvp}</div>
      </Frame>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="pg-section pg-venue" aria-labelledby="pg-venue">
      <Frame>
        <Pavilion className="pg-venue-art" />
        <Head kicker="Where the garden waits" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="pg-venue" />
        {places.map(place => <div className="pg-place" key={place.place} data-reveal>
          {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
          {place.address && <p className="pg-address">{place.address}</p>}
          {!sharedPlace && mapLink(place) && <a className="pg-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
        </div>)}
        {content.dressCode && <div className="pg-place is-attire" data-reveal>
          <p className="pg-label">What to wear</p>
          <p className="pg-address">{content.dressCode}</p>
        </div>}
        <div className="pg-actions" data-reveal>
          {events.length > 0 && <button type="button" className="pg-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
          {sharedPlace && mapLink(events[0]) && <a className="pg-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
        </div>
      </Frame>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="pg-section pg-contacts-section" aria-labelledby="pg-contacts">
      <Head kicker="For anything at all" title="Reach the Family" id="pg-contacts" />
      <ul className="pg-contacts">
        {content.contacts.map(contact => <li className="pg-contact" key={contact.name + contact.phone} data-reveal>
          <Rosette className="pg-contact-art" />
          <div className="pg-contact-who">
            <h3>{contact.name}</h3>
            {contact.role && <p className="pg-label">{contact.role}</p>}
          </div>
          <div className="pg-contact-actions">
            <a className="pg-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
            <a className="pg-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
              aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
          </div>
        </li>)}
      </ul>
    </section>,
    closing: () => <section className="pg-section pg-closing" aria-label="Closing">
      {frieze && <CowFrieze className="is-closing" />}
      <div className="pg-closing-words">
        {content.closing && <p className="pg-closing-line" data-reveal>{content.closing}</p>}
        <p className="pg-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="pg-blessed" data-reveal>
          <p className="pg-closing-place">{sharedPlace}</p>
          {events[0].address && <p className="pg-closing-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="pg-blessed" data-reveal>
          {content.regardsIntro && <p className="pg-closing-soft">{content.regardsIntro}</p>}
          <p className="pg-hosts">{content.hosts}</p>
        </div>}
      </div>
      <div className="pg-bloom" data-reveal><Pond className="pg-closing-pond" /></div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-pichwai-garden" data-palette={palette} data-stage={stage}>
    <Patterns />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} dustOn={dustOn} onOpen={raise} onContinue={proceed} />}
    {preview && <p className="pg-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="pg-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      <Valance />
      {greeting && <p className="pg-greeting">Dear {greeting},</p>}
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'pg-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
