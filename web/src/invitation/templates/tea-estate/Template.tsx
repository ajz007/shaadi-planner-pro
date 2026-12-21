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
import { Cup, Estate, Kettle, Leaf, Sprig, Steam, TeaService, TerraceBand, Terraces } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Petit+Formal+Script&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Zilla+Slab:wght@500;600;700&family=Tiro+Devanagari+Hindi&display=swap'
const lockClass = 't-tea-estate-locked'

type Stage = 'closed' | 'brewing' | 'ready' | 'leaving' | 'done'
const two = (n: number) => String(n).padStart(2, '0')

// Bumps once the web fonts finish loading, so names are fitted again in the
// script face rather than the narrower fallback.
function useFontsLoaded() {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const fonts = document.fonts
    if (!fonts) return
    let live = true
    const bump = () => { if (live) setTick(n => n + 1) }
    fonts.addEventListener('loadingdone', bump)
    fonts.ready.then(bump).catch(() => undefined)
    return () => { live = false; fonts.removeEventListener('loadingdone', bump) }
  }, [])
  return ':' + tick
}

function Opening({ names, title, date, greeting, hint, stage, fit, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage; fit: string; onOpen: () => void; onContinue: () => void
}) {
  const first = useRef<HTMLSpanElement>(null)
  const second = useRef<HTMLSpanElement>(null)
  useFitText(first, names[0] + fit)
  useFitText(second, names[1] + fit)
  const label = names.filter(Boolean).join(' and ')
  const card = (ghost: boolean) => <span className={'te-o-card' + (ghost ? ' is-ghost' : '')} aria-hidden={ghost || undefined}>
    {!ghost && <span className="te-o-frame" aria-hidden="true"><Sprig className="te-o-sprig is-l" /><Sprig className="te-o-sprig is-r" /></span>}
    {greeting && <span className="te-o-dear">Dear {greeting},</span>}
    <span className="te-o-title">{title || 'Wedding Invitation'}</span>
    <span className="te-o-names">
      <span className="te-o-name" ref={ghost ? undefined : first}>{names[0]}</span>
      {names[1] && <><span className="te-o-amp">&amp;</span><span className="te-o-name" ref={ghost ? undefined : second}>{names[1]}</span></>}
    </span>
    <span className="te-o-date">{date}</span>
  </span>
  return <div className="te-opening" data-stage={stage} onClick={() => stage === 'ready' && onContinue()}>
    <span className="te-o-sky" aria-hidden="true"><span className="te-o-sun" /></span>
    <p className="te-o-intro" aria-hidden="true"><span>Morning on the estate</span><b>An invitation is brewing</b></p>
    <span className="te-o-pano" aria-hidden="true"><Terraces className="te-o-hills" /></span>
    {card(true)}
    {card(false)}
    <div className="te-o-table">
      <span className="te-o-wood" aria-hidden="true" />
      <Kettle className="te-o-kettle" />
      <button type="button" className="te-o-cup" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else if (stage === 'ready') onContinue() }}
        aria-label={'Brew a cup of tea to open the wedding invitation of ' + label}>
        <Steam className="te-o-steam" />
        <Cup className="te-o-cupart" />
        <span className="te-o-tag" aria-hidden="true"><i className="te-o-string" /><span className="te-o-tagcard">
          <Leaf className="te-o-tagleaf" /><span>{greeting ? 'For ' + greeting : 'Freshly brewed for you'}</span>
        </span></span>
      </button>
    </div>
    <p className="te-o-hint" aria-live="polite">{stage === 'ready' || stage === 'leaving' ? 'Tap anywhere to stroll into the estate'
      : stage === 'brewing' ? 'Steeping…' : hint || 'Tap the cup to brew your invitation'}</p>
  </div>
}

function Label({ band, title, id, children, className }: { band?: string; title?: string; id?: string; children: ReactNode; className?: string }) {
  return <div className={'te-label' + (className ? ' ' + className : '')} data-reveal>
    {band && <p className="te-band"><Leaf className="te-band-leaf" /><span>{band}</span><Leaf className="te-band-leaf is-r" /></p>}
    {title && <h2 className="te-title" id={id}>{title}</h2>}
    {title && <span className="te-rule" aria-hidden="true"><i /><Leaf className="te-rule-leaf" /><i /></span>}
    {children}
  </div>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [string, string][] = [[two(time.days), 'Days'], [two(time.hours), 'Hours'], [two(time.minutes), 'Minutes'], [two(time.seconds), 'Seconds']]
  return <section className="te-section te-countdown" aria-labelledby="te-count">
    <div className="te-wrap">
      <div className="te-label te-count" data-reveal>
        <p className="te-band" id="te-count"><Leaf className="te-band-leaf" /><span>The kettle is warming</span><Leaf className="te-band-leaf is-r" /></p>
        <span className="te-count-cup" aria-hidden="true"><Steam className="te-count-steam" /><Cup className="te-count-cupart" /></span>
        <div className="te-count-body">
          <div className="te-caddies" role="timer" aria-live="off">
            {cells.map(([value, label]) => <div className="te-caddy" key={label}><strong>{value}</strong><span>{label}</span></div>)}
          </div>
        </div>
      </div>
    </div>
  </section>
}

function Person({ label, person }: { label: string; person: InvitationPerson }) {
  return <article className="te-label te-person" data-reveal>
    <p className="te-band"><Leaf className="te-band-leaf" /><span>{label}</span><Leaf className="te-band-leaf is-r" /></p>
    {person.honorific && <p className="te-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <>
      <span className="te-rule is-small" aria-hidden="true"><i /><Leaf className="te-rule-leaf" /><i /></span>
      <p className="te-small-caps">{person.parentLabel}</p>
      <p className="te-parents">{person.parents}</p>
    </>}
  </article>
}

function Tags({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let number = 0
  return <ol className="te-days">
    {[...days.values()].map(dayEvents => <li key={dayEvents[0].id} className="te-day">
      <div className="te-rail" data-reveal><span className="te-rail-pole" aria-hidden="true" /><p className="te-day-label">{dayLabel(dayEvents[0].startsAt, zone)}</p></div>
      <ol className="te-tags">
        {dayEvents.map((event, i) => {
          const style = content.events[event.id]
          const link = mapLink(event)
          number++
          return <li key={event.id} className={'te-tag-hang' + (i % 2 ? ' is-long' : '')} data-reveal>
            <article className="te-tag">
              <span className="te-tag-eye" aria-hidden="true" />
              <p className="te-tag-no">No. {two(number)}</p>
              <span className="te-tag-icon"><EventArt icon={iconFor(event, style)} /></span>
              <h3>{event.name}</h3>
              {style?.subtitle && <p className="te-tag-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
              <p className="te-tag-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
              {!sharedPlace && event.place && <p className="te-tag-place">
                {Icon.pin}<span>{event.place}</span>
                {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
              </p>}
            </article>
          </li>
        })}
      </ol>
    </li>)}
  </ol>
}

export default function TeaEstate({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'estate')
  const names = coupleNames(content, page.design.heading || page.name)
  const [stage, setStage] = useState<Stage>('closed')
  const [still] = useState(reducedMotion)
  const [pours, setPours] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const firstName = useRef<HTMLSpanElement>(null)
  const secondName = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const music = useMusic(loadMusic, invitation.hasMusic)
  const open = stage === 'done'
  useReveal(root, open)
  const fit = useFontsLoaded()
  useFitText(firstName, names[0] + fit + stage)
  useFitText(secondName, names[1] + fit + stage)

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
    later(still ? 0 : 800, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 850, music.start)
  }
  const brew = () => {
    if (still) { finish(); return }
    go('brewing')
    later(2300, () => { if (stageRef.current === 'brewing') go('ready') })
    later(7300, () => { if (stageRef.current === 'ready') finish() })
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
  let bands = 0
  const band = () => <TerraceBand className="te-terrace" flip={bands++ % 2 === 1} />

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="te-section te-blessing" aria-label="Blessings">
      <div className="te-wrap">
        <Label className="te-blessing-label">
          {content.symbols.length > 0 && <div className="te-symbols">
            {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
          </div>}
          {content.invocation && <p className="te-invocation" lang="hi">{content.invocation}</p>}
          {content.shloka && <p className="te-shloka" lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
          {content.deity && <div className="te-grace">
            {content.blessingIntro && <p className="te-soft">{content.blessingIntro}</p>}
            <p className="te-caps">{content.deity}</p>
          </div>}
          {content.elders && <div className="te-grace">
            {content.eldersIntro && <p className="te-soft">{content.eldersIntro}</p>}
            <p className="te-elders">{content.elders}</p>
            {content.eldersNote && <p className="te-note">{content.eldersNote}</p>}
          </div>}
          {(greeting || content.intro) && <span className="te-rule" aria-hidden="true"><i /><Leaf className="te-rule-leaf" /><i /></span>}
          {greeting && <p className="te-dear">Dear {greeting},</p>}
          {content.intro && <p className="te-intro">{content.intro}</p>}
        </Label>
        {photo && <figure className="te-photo" data-reveal>
          <img src={photo} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
          <Sprig className="te-photo-sprig" />
        </figure>}
      </div>
    </section>,
    hero: () => <section className="te-hero" aria-label={coupleTitle}>
      <span className="te-hero-hills" aria-hidden="true"><Terraces className="te-hero-pano" align="xMidYMax" /></span>
      <div className="te-wrap">
        <div className="te-label te-hero-label" data-reveal>
          <p className="te-band"><Leaf className="te-band-leaf" /><span>Two leaves &amp; a bud</span><Leaf className="te-band-leaf is-r" /></p>
          {content.title && <p className="te-hero-title">{content.title}</p>}
          <h1 className="te-names">
            <span className="te-name" ref={firstName}>{names[0]}</span>
            {names[1] && <><span className="te-amp" aria-hidden="true">&amp;</span><span className="te-sr"> and </span>
              <span className="te-name" ref={secondName}>{names[1]}</span></>}
          </h1>
          <p className="te-hero-blend">A fine blend of two families</p>
          <p className="te-date"><span>Gathering on</span>{longDate(page.date)}</p>
          <div className="te-actions">
            {events.length > 0 && <button type="button" className="te-button" onClick={calendar}>{Icon.calendar}Save the Date</button>}
            {rsvp && <a className="te-button is-line" href="#rsvp" onClick={toRsvp}>Send Your Reply</a>}
          </div>
        </div>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="te-section" aria-labelledby="te-couple">
      {band()}
      <div className="te-wrap is-pair">
        <header className="te-head" data-reveal>
          <p className="te-kicker">Picked by hand, blended with love</p>
          <h2 className="te-title" id="te-couple">{shownPeople.length > 1 ? 'The Perfect Blend' : shownPeople[0][0]}</h2>
        </header>
        <div className={'te-pair' + (shownPeople.length === 1 ? ' is-single' : '')}>
          {shownPeople.map(([label, person], i) => <Fragment key={label}>
            {i > 0 && <Sprig className="te-pair-sprig" />}
            <Person label={label} person={person} />
          </Fragment>)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="te-section te-events" aria-labelledby="te-events">
      {band()}
      <div className="te-wrap is-wide">
        <header className="te-head" data-reveal>
          <p className="te-kicker">Out on the estate</p>
          <h2 className="te-title" id="te-events">The Celebrations</h2>
        </header>
        {sharedPlace && <p className="te-where" data-reveal>
          {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
          {mapLink(events[0]) && <a href={mapLink(events[0])} target="_blank" rel="noreferrer">Directions</a>}
        </p>}
        <Tags events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="te-section te-rsvp" id="rsvp" aria-labelledby="te-rsvp">
      {band()}
      <div className="te-wrap">
        <Label band="Kindly reply" title="Will You Join Us for Chai?" id="te-rsvp">
          {content.rsvpBy && <p className="te-lede">We would love to know by {longDate(content.rsvpBy)}</p>}
          <div className="te-rsvp-body">{rsvp}</div>
        </Label>
      </div>
    </section>,
    family: () => content.families.map((family, i) => <section className="te-section" key={i} aria-labelledby={'te-family-' + i}>
      {band()}
      <div className="te-wrap is-family">
        <header className="te-head" data-reveal>
          <p className="te-kicker">Warm wishes, freshly poured</p>
          <h2 className="te-title" id={'te-family-' + i}>{family.heading || 'With Love from the Family'}</h2>
        </header>
        <div className="te-family">
          {family.cards.map((card, j) => <article className="te-label te-family-card" key={j} data-reveal>
            {card.title && <p className="te-band"><Leaf className="te-band-leaf" /><span>{card.title}</span><Leaf className="te-band-leaf is-r" /></p>}
            {card.lines.map((line, k) => <div className="te-family-line" key={k}>
              {line.relation && <p className="te-small-caps">{line.relation}</p>}
              {lines(line.names).map(name => <p className="te-family-name" key={name}>{name}</p>)}
            </div>)}
          </article>)}
        </div>
      </div>
    </section>),
    venue: () => (places.length > 0 || content.dressCode) && <section className="te-section" aria-labelledby="te-venue">
      {band()}
      <div className="te-wrap">
        <Label band="Finding the estate" title={sharedPlace || (places.length === 1 ? places[0].place : places.length ? 'Where We Gather' : 'What to Wear')} id="te-venue" className="te-venue">
          {places.length > 0 && <Estate className="te-venue-art" />}
          <div className="te-venue-list">
            {places.map(place => <div className="te-venue-item" key={place.place}>
              {!(sharedPlace || places.length === 1) && <h3>{place.place}</h3>}
              {place.address && <p>{place.address}</p>}
              {!sharedPlace && places.length > 1 && mapLink(place) && <a className="te-link" href={mapLink(place)} target="_blank" rel="noreferrer">Get directions</a>}
            </div>)}
            {content.dressCode && <div className="te-venue-item is-dress">
              <p className="te-small-caps">What to wear</p>
              <p>{content.dressCode}</p>
            </div>}
          </div>
          <div className="te-actions">
            {events.length > 0 && <button type="button" className="te-button is-line" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {(sharedPlace || places.length === 1) && mapLink(places[0]) && <a className="te-button" href={mapLink(places[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </Label>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="te-section" aria-labelledby="te-contacts">
      {band()}
      <div className="te-wrap">
        <header className="te-head" data-reveal>
          <p className="te-kicker">Put the kettle on and ring us</p>
          <h2 className="te-title" id="te-contacts">Questions? Call Us</h2>
        </header>
        <div className="te-contacts">
          {content.contacts.map(contact => <article className="te-label te-contact" key={contact.name + contact.phone} data-reveal>
            <h3>{contact.name}</h3>
            {contact.role && <p className="te-small-caps">{contact.role}</p>}
            <div className="te-contact-actions">
              <a className="te-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="te-button is-small is-line" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </article>)}
        </div>
      </div>
    </section>,
    closing: () => <section className="te-section te-closing" aria-label="Closing">
      {band()}
      <div className="te-wrap">
        <Label className="te-closing-label">
          <span className="te-service" data-pour={pours % 2 ? 'a' : pours ? 'b' : undefined} key={pours} aria-hidden="true">
            <TeaService className="te-service-art" /><Steam className="te-service-steam" />
          </span>
          {content.closing && <p className="te-closing-line">{content.closing}</p>}
          <p className="te-closing-names">{names[0]}{names[1] && <><b>&amp;</b>{names[1]}</>}</p>
          <p className="te-soft">The kettle is on, and there is a cup waiting for you.</p>
          {content.hosts && <div className="te-hosts">
            {content.regardsIntro && <p className="te-soft">{content.regardsIntro}</p>}
            <p className="te-elders">{content.hosts}</p>
          </div>}
          {options.pourButton !== false && <button type="button" className="te-button is-line te-pour-button" onClick={() => setPours(n => n + 1)}>
            <Leaf className="te-button-leaf" />Pour a Cup
          </button>}
        </Label>
      </div>
    </section>,
  }
  const order: SectionKey[] = design.sections.includes('rsvp') ? design.sections : [...design.sections, 'rsvp']

  const Container = embedded ? 'div' : 'main'
  return <div className="t-tea-estate" data-palette={palette} data-stage={stage} data-mist={options.mist === false ? 'off' : 'on'}>
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting}
      hint={String(options.openingLine ?? '')} stage={stage} fit={fit} onOpen={brew} onContinue={finish} />}
    <div className="te-backdrop" aria-hidden="true">
      <span className="te-mist is-1" /><span className="te-mist is-2" /><span className="te-mist is-3" />
    </div>
    {preview && <p className="te-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="te-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
      <TerraceBand className="te-terrace is-foot" flip />
    </Container>

    {music.available && open && <button type="button" className={'te-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}

