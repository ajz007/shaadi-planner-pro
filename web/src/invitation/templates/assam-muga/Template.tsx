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
import { Band, Digits, FoldedGamosa, TeaHills, TeaSprig, Weave, Xorai, XoraiFoot } from './art'
import type { Motif } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Vidaloka&family=Work+Sans:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-assam-muga-locked'

type Stage = 'closed' | 'unfurl' | 'shown' | 'leaving' | 'done'

// Motif rows for the gamosa ends and the bands between sections.
const endBand: [Motif, boolean?][] = [['bird'], ['diamond'], ['flower'], ['diamond'], ['bird', true]]
const wideBand: [Motif, boolean?][] = [['tea'], ['bird'], ['diamond'], ['flower'], ['diamond'], ['bird', true], ['tea']]
const guardians: [Motif, boolean?][] = [['rhino'], ['flower'], ['xorai'], ['flower'], ['rhino', true]]
const eventMotifs: Motif[] = ['bird', 'flower', 'deer', 'tea', 'rhino', 'xorai', 'diamond']

// A soft band of light that glides across the silk as the guest scrolls.
function useSheen(layer: RefObject<HTMLDivElement | null>, active: boolean) {
  useEffect(() => {
    const element = layer.current
    if (!element || !active || reducedMotion()) return
    let frame = 0
    const draw = () => {
      frame = 0
      const y = window.scrollY
      element.style.transform = `translate3d(${(Math.sin(y / 520) * 32).toFixed(2)}vw, 0, 0) rotate(-18deg)`
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw) }
    draw()
    window.addEventListener('scroll', schedule, { passive: true })
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule) }
  }, [layer, active])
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
  const live = stage !== 'closed'
  return <div className="am-opening" data-stage={stage} onClick={() => stage === 'shown' && onContinue()}>
    <div className="am-silk" aria-hidden="true"><span className="am-op-glow" /></div>
    <TeaSprig className="am-op-sprig is-l" /><TeaSprig className="am-op-sprig is-r" />

    <div className="am-op-welcome">
      {greeting && <p className="am-op-dear">Dear {greeting},</p>}
      <p className="am-op-line">A welcome has been woven for you</p>
    </div>

    <button type="button" className="am-op-gift" data-open
      onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
      aria-label={'Unfold the gamosa and open the wedding invitation of ' + couple}>
      <span className="am-op-halo" aria-hidden="true" />
      <FoldedGamosa className="am-op-folded" />
      <Xorai className="am-op-tray" />
    </button>

    <div className="am-op-cloth" aria-hidden={!live}>
      <div className="am-op-clip">
        <div className="am-op-weave">
          <Band motifs={wideBand} className="am-op-band" live={live} reveal={false} />
          <div className="am-op-words">
            {greeting && <p className="am-op-to">For {greeting}</p>}
            {title && <p className="am-op-title">{title}</p>}
            <p className="am-op-names" aria-label={couple}>
              <span ref={first}>{names[0]}</span>
              {names[1] && <><em aria-hidden="true">&amp;</em><span ref={second}>{names[1]}</span></>}
            </p>
            <p className="am-op-date">{date}</p>
          </div>
          <Band motifs={wideBand} className="am-op-band is-low" live={live} reveal={false} />
        </div>
      </div>
      <span className="am-op-roll" aria-hidden="true" />
    </div>

    <div className="am-op-tonal" aria-hidden="true">
      <Weave motif="rhino" /><Weave motif="flower" /><Weave motif="xorai" /><Weave motif="flower" /><Weave motif="rhino" flip />
    </div>
    <p className="am-op-hint" aria-live="polite">
      {stage === 'shown' ? 'Tap anywhere to come inside'
        : stage === 'closed' ? (hint || 'Tap the gamosa to unfold your welcome') : ' '}
    </p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="am-head" data-reveal>
    {kicker && <p className="am-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Weave motif="diamond" className="am-head-knot" />
  </header>
}

// A section offered like a gift: an ivory pat-silk cloth resting on a brass tray.
function Offering({ className, children, foot = true }: { className?: string; children: ReactNode; foot?: boolean }) {
  return <div className={'am-offering ' + (className ?? '')} data-reveal>
    <div className="am-cloth">{children}</div>
    {foot && <><span className="am-dish" aria-hidden="true" /><XoraiFoot /></>}
  </div>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  const label = `${time.days} days, ${time.hours} hours and ${time.minutes} minutes to go`
  return <section className="am-section am-countdown" aria-labelledby="am-count">
    <div className="am-wrap">
      <p className="am-kicker" id="am-count" data-reveal>Still on the loom</p>
      <div className="am-tiles" data-reveal role="timer" aria-live="off" aria-label={label}>
        {cells.map(([value, unit]) => <div className="am-tile" key={unit}>
          <span className="am-tile-cloth">{time.days > 99 && unit === 'Days' ? <strong>{value}</strong> : <Digits value={value} />}</span>
          <span className="am-tile-label">{unit}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <Offering className="am-person">
    <Weave motif={label === 'The Bride' ? 'flower' : 'bird'} className="am-person-motif" />
    <p className="am-label">{label}</p>
    {person.honorific && <p className="am-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="am-person-parents">
      <p className="am-label">{person.parentLabel}</p>
      <p className="am-parents">{person.parents}</p>
    </div>}
  </Offering>
}

function Functions({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <ol className="am-days">
    {[...days.values()].map((dayEvents, d) => <li key={dayEvents[0].id} className="am-day">
      <p className="am-day-tab" data-reveal>
        {days.size > 1 && <span className="am-day-n">Day {d + 1}</span>}
        <span>{dayLabel(dayEvents[0].startsAt, zone)}</span>
      </p>
      <ol className="am-functions">
        {dayEvents.map(event => {
          const style = content.events[event.id]
          const link = mapLink(event)
          const motif = eventMotifs[n++ % eventMotifs.length]
          return <li key={event.id} className="am-function" data-reveal>
            <div className="am-function-end" aria-hidden="true">
              <span className="am-stripes" />
              <div className="am-function-motifs">
                <Weave motif="diamond" /><Weave motif={motif} /><Weave motif="diamond" />
              </div>
              <span className="am-stripes is-low" />
            </div>
            <div className="am-function-body">
              <span className="am-function-icon"><EventArt icon={iconFor(event, style)} /></span>
              <div className="am-function-text">
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="am-function-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                <p className="am-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                {!sharedPlace && event.place && <p className="am-function-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </div>
            <span className="am-fringe" aria-hidden="true" />
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

function Families({ content }: { content: InvitationContent }) {
  return <>{content.families.map((family, i) => <section className="am-section am-families" key={i} aria-labelledby={'am-family-' + i}>
    <div className="am-wrap">
      <Head kicker="Warp and weft of our home" title={family.heading || 'With Love, the Families'} id={'am-family-' + i} />
      <div className="am-grid">
        {family.cards.map((card, j) => <article className="am-family" key={j} data-reveal>
          <span className="am-family-edge" aria-hidden="true" />
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="am-family-line" key={k}>
            {line.relation && <p className="am-label">{line.relation}</p>}
            {lines(line.names).map(name => <p className="am-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function AssamMuga({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'muga-gold')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const root = useRef<HTMLDivElement>(null)
  const sheen = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const closingNames = useRef<HTMLParagraphElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  useSheen(sheen, open && options.sheen !== false)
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
  // The folded gamosa lifts off the tray and unrolls across the silk; the
  // names are woven in row by row. A tap while it is still moving waits.
  const unfurl = () => {
    if (still) { finish(); return }
    go('unfurl')
    later(2300, () => { if (stageRef.current === 'unfurl') go('shown') })
    later(6200, () => { if (stageRef.current === 'shown') finish() })
  }
  const proceed = () => { if (stageRef.current === 'shown') finish() }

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
    hero: () => <section className="am-section am-hero" aria-label={coupleTitle}>
      <TeaSprig className="am-hero-sprig is-l" /><TeaSprig className="am-hero-sprig is-r" />
      <div className="am-wrap">
        {greeting && <p className="am-dear" data-reveal>Dear {greeting},</p>}
        <div className="am-gamosa" data-reveal>
          <Band motifs={endBand} className="am-gamosa-end" reveal={false} live={open} />
          <div className="am-gamosa-body">
            {content.title && <p className="am-hero-title">{content.title}</p>}
            <h1 className="am-names">
              <span ref={firstName}>{names[0]}</span>
              {names[1] && <><span className="am-amp">&amp;</span><span ref={secondName}>{names[1]}</span></>}
            </h1>
            <p className="am-date">{longDate(page.date)}</p>
          </div>
          <Band motifs={endBand} className="am-gamosa-end is-low" reveal={false} live={open} />
          <span className="am-fringe is-long" aria-hidden="true" />
        </div>
        <div className="am-actions" data-reveal>
          {events.length > 0 && <button type="button" className="am-button" onClick={calendar}>{Icon.calendar}Mark the date</button>}
          {rsvp && <a className="am-button is-quiet" href="#rsvp" onClick={toRsvp}>Reply to us</a>}
        </div>
      </div>
    </section>,
    blessing: () => hasBlessing && <section className="am-section am-blessing">
      <div className="am-wrap">
        <Offering className="am-blessing-gift">
          {content.symbols.length > 0 && <div className="am-symbols">
            {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
          </div>}
          {content.invocation && <p className="am-invocation" lang="hi">{content.invocation}</p>}
          {content.shloka && <p className="am-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
          {(content.invocation || content.shloka) && (content.deity || content.elders) && <Weave motif="flower" className="am-knot" />}
          {content.deity && <div className="am-blessed">
            {content.blessingIntro && <p className="am-soft">{content.blessingIntro}</p>}
            <p className="am-deity">{content.deity}</p>
          </div>}
          {content.elders && <div className="am-blessed">
            {content.eldersIntro && <p className="am-soft">{content.eldersIntro}</p>}
            <p className="am-elders">{content.elders}</p>
            {content.eldersNote && <p className="am-note">{content.eldersNote}</p>}
          </div>}
          {coverPhotoSrc(page.design) && <figure className="am-photo">
            <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
          </figure>}
          {content.intro && <p className="am-intro">{content.intro}</p>}
        </Offering>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="am-section am-couple" aria-labelledby="am-couple">
      <div className="am-wrap">
        <Head kicker="Two threads, one cloth" title={shownPeople.map(([label]) => label).join(' & ')} id="am-couple" />
        <div className={'am-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person]) => <Person key={label} label={label} person={person} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="am-section am-events" aria-labelledby="am-events">
      <Band motifs={wideBand} className="am-divider" />
      <div className="am-wrap">
        <Head kicker="A woven motif for every celebration" title="Our Celebrations" id="am-events" />
        {sharedPlace && <a className="am-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>All under one roof at <strong>{sharedPlace}</strong></span>
        </a>}
        <Functions events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="am-section am-rsvp" id="rsvp" aria-labelledby="am-rsvp">
      <div className="am-wrap">
        <Head kicker="Your answer, please" title="Will you be our guest?" id="am-rsvp" />
        {content.rsvpBy && <p className="am-soft am-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="am-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="am-section am-venue" aria-labelledby="am-venue">
      <div className="am-wrap">
        <Head kicker="Where the welcome waits" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="am-venue" />
        <Offering className="am-venue-gift">
          <TeaHills className="am-venue-art" />
          {places.map(place => <div className="am-place" key={place.place}>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="am-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="am-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="am-place is-attire">
            <p className="am-label">What to wear</p>
            <p className="am-address">{content.dressCode}</p>
          </div>}
          <div className="am-actions">
            {events.length > 0 && <button type="button" className="am-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="am-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </Offering>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="am-section am-contacts-section" aria-labelledby="am-contacts">
      <div className="am-wrap">
        <Head kicker="For anything at all" title="Reach the Family" id="am-contacts" />
        <ul className="am-contacts">
          {content.contacts.map(contact => <li className="am-contact" key={contact.name + contact.phone} data-reveal>
            <div className="am-contact-who">
              <h3>{contact.name}</h3>
              {contact.role && <p className="am-label">{contact.role}</p>}
            </div>
            <div className="am-contact-actions">
              <a className="am-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="am-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="am-section am-closing" aria-label="Closing">
      <Band motifs={guardians} className="am-guardians" />
      <div className="am-wrap">
        {content.closing && <p className="am-closing-line" data-reveal>{content.closing}</p>}
        <p className="am-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em>&amp;</em>{names[1]}</>}</p>
        {sharedPlace && <div className="am-blessed" data-reveal>
          <p className="am-elders">{sharedPlace}</p>
          {events[0].address && <p className="am-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="am-blessed" data-reveal>
          {content.regardsIntro && <p className="am-soft">{content.regardsIntro}</p>}
          <p className="am-hosts">{content.hosts}</p>
        </div>}
        <Xorai className="am-closing-xorai" lid />
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-assam-muga" data-palette={palette} data-stage={stage}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={unfurl} onContinue={proceed} />}
    <div className="am-ground" aria-hidden="true">
      <div className="am-sheen" ref={sheen} style={options.sheen === false ? { display: 'none' } as CSSProperties : undefined} />
    </div>
    {preview && <p className="am-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="am-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'am-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
