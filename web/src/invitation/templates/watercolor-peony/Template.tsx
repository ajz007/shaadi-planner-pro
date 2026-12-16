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
import { ArtDefs, Bouquet, Drop, Stroke, Wash } from './art'
import './style.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Mrs+Saint+Delafield&family=Bellefair&family=Manrope:wght@400;500;600;700&family=Noto+Serif+Devanagari:wght@500;600&display=swap'
const lockClass = 't-watercolor-peony-locked'

type Stage = 'closed' | 'bleeding' | 'bloomed' | 'leaving' | 'done'

function Fit({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useFitText(ref, text)
  return <span ref={ref}>{text}</span>
}

function Opening({ names, title, date, greeting, hint, stage, onOpen, onContinue }: {
  names: [string, string]; title: string; date: string; greeting?: string; hint: string; stage: Stage
  onOpen: () => void; onContinue: () => void
}) {
  const couple = names.filter(Boolean).join(' and ')
  const lettering = (layer: string) => <div className={'wp-op-names ' + layer} aria-hidden="true">
    <Fit text={names[0]} />
    {names[1] && <><em>&amp;</em><Fit text={names[1]} /></>}
  </div>
  return <div className="wp-opening" data-stage={stage} onClick={onContinue}>
    <div className="wp-op-washes" aria-hidden="true">
      <Wash preset={0} className="is-tl" /><Wash preset={1} soft className="is-tr" />
      <Wash preset={2} soft className="is-bl" /><Wash preset={3} className="is-br" />
      <Wash preset={0} soft className="is-mid" />
    </div>
    <div className="wp-op-corner is-tl" aria-hidden="true">
      <Bouquet kind="corner" sketch className="wp-op-sketch" /><Bouquet kind="corner" slow className="wp-op-paint" />
    </div>
    <div className="wp-op-corner is-br" aria-hidden="true">
      <Bouquet kind="corner" sketch className="wp-op-sketch" /><Bouquet kind="corner" slow className="wp-op-paint" />
    </div>

    <div className="wp-op-card">
      {greeting && <p className="wp-op-dear">Dear {greeting},</p>}
      {title && <p className="wp-op-title">{title}</p>}
      <div className="wp-op-lettering" aria-label={couple} role="img">
        {lettering('is-pencil')}{lettering('is-ink')}
      </div>
      <p className="wp-op-date">{date}</p>
      <button type="button" className="wp-op-drop" data-open
        onClick={event => { event.stopPropagation(); if (stage === 'closed') onOpen(); else onContinue() }}
        aria-label={'Paint in the colour and open the wedding invitation of ' + couple}>
        <span className="wp-op-ripple" aria-hidden="true" /><Drop />
      </button>
    </div>

    <p className="wp-op-hint" aria-live="polite">
      {stage === 'bloomed' ? 'Tap anywhere to step inside' : stage === 'closed' ? (hint || 'Touch the drop to paint your invitation') : ' '}
    </p>
  </div>
}

function Head({ kicker, title, id }: { kicker?: string; title: string; id: string }) {
  return <header className="wp-head" data-reveal>
    {kicker && <p className="wp-kicker">{kicker}</p>}
    <h2 id={id}>{title}</h2>
    <Stroke />
  </header>
}

function Countdown({ target }: { target: number }) {
  const time = useCountdown(target)
  if (time.done) return null
  const cells: [number, string][] = [[time.days, 'Days'], [time.hours, 'Hours'], [time.minutes, 'Minutes'], [time.seconds, 'Seconds']]
  return <section className="wp-section wp-countdown" aria-labelledby="wp-count">
    <div className="wp-wrap">
      <p className="wp-kicker" id="wp-count" data-reveal>Until the colours meet</p>
      <div className="wp-tin" data-reveal role="timer" aria-live="off">
        {cells.map(([value, label], i) => <div className="wp-pan" key={label}>
          <span className="wp-pan-well"><Wash preset={i} className="wp-pan-paint" /><strong>{String(value).padStart(2, '0')}</strong></span>
          <span className="wp-pan-label">{label}</span>
        </div>)}
      </div>
    </div>
  </section>
}

function Portrait({ label, person, index }: { label: string; person: InvitationPerson; index: number }) {
  return <article className={'wp-card wp-person is-' + index} data-reveal>
    <Wash preset={index ? 1 : 0} className="wp-person-wash" />
    <Bouquet kind="spray" className="wp-person-art" />
    <p className="wp-label">{label}</p>
    {person.honorific && <p className="wp-honorific">{person.honorific}</p>}
    <h3>{person.name}</h3>
    {person.parents && <div className="wp-person-parents">
      <p className="wp-label is-soft">{person.parentLabel}</p>
      <p className="wp-parents">{person.parents}</p>
    </div>}
  </article>
}

function Swatches({ events, content, zone, sharedPlace }: { events: InvitationEvent[]; content: InvitationContent; zone: string; sharedPlace: string }) {
  const days = new Map<string, InvitationEvent[]>()
  for (const event of events) {
    const key = dayKey(event.startsAt, zone)
    days.set(key, [...(days.get(key) ?? []), event])
  }
  let n = 0
  return <ol className="wp-days">
    {[...days.values()].map((dayEvents, d) => {
      const [weekday, ...rest] = dayLabel(dayEvents[0].startsAt, zone).split(', ')
      return <li key={dayEvents[0].id} className="wp-day">
        <p className="wp-day-label" data-reveal>
          <span className="wp-day-name">{weekday}</span>
          <span className="wp-day-date">{days.size > 1 && <b>Day {d + 1} · </b>}{rest.join(', ') || weekday}</span>
        </p>
        <ol className="wp-swatches">
          {dayEvents.map(event => {
            const style = content.events[event.id]
            const link = mapLink(event)
            const k = n++
            return <li key={event.id} className="wp-card wp-swatch" style={{ '--i': k % 4 } as CSSProperties} data-reveal>
              <span className="wp-swatch-chip"><Wash preset={k} className="wp-swatch-paint" /><EventArt icon={iconFor(event, style)} /></span>
              <div className="wp-swatch-text">
                <p className="wp-swatch-no">No. {String(k + 1).padStart(2, '0')}</p>
                <h3>{event.name}</h3>
                {style?.subtitle && <p className="wp-swatch-sub">{style.subtitle}</p>}<FunctionDetails style={style} />
                <p className="wp-time">{style?.timeLabel || timeLabel(event.startsAt, zone)}</p>
                {!sharedPlace && event.place && <p className="wp-swatch-place">
                  {Icon.pin}<span>{event.place}</span>
                  {link && <a href={link} target="_blank" rel="noreferrer">Directions</a>}
                </p>}
              </div>
            </li>
          })}
        </ol>
      </li>
    })}
  </ol>
}

function Families({ content, first }: { content: InvitationContent; first: number }) {
  return <>{content.families.map((family, i) => <section className="wp-section wp-families" data-side={(first + i) % 2 ? 'r' : 'l'} key={i} aria-labelledby={'wp-family-' + i}>
    <Wash preset={i + 2} className="wp-section-wash" />
    <Bouquet kind="spray" className="wp-side-art" />
    <div className="wp-wrap">
      <Head kicker="The people who coloured our world" title={family.heading || 'With love, our families'} id={'wp-family-' + i} />
      <div className="wp-grid">
        {family.cards.map((card, j) => <article className="wp-card wp-family" key={j} data-reveal>
          <Bouquet kind="sprig" className="wp-family-art" />
          {card.title && <h3>{card.title}</h3>}
          {card.lines.map((line, k) => <div className="wp-family-line" key={k}>
            {line.relation && <p className="wp-label is-soft">{line.relation}</p>}
            {lines(line.names).map(name => <p className="wp-name" key={name}>{name}</p>)}
          </div>)}
        </article>)}
      </div>
    </div>
  </section>)}</>
}

export default function WatercolorPeony({ page, invitation, manifest: design, options, greeting, rsvp, loadMusic, preview, embedded }: TemplateProps) {
  useFonts(fonts)
  const { content, events } = invitation
  const palette = String(options.palette ?? 'peony-blush')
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
  const eager = useRef(false)
  const go = (next: Stage) => { stageRef.current = next; setStage(next) }
  const later = (ms: number, work: () => void) => { timers.current.push(window.setTimeout(work, ms)) }
  const finish = () => {
    if (stageRef.current === 'leaving' || stageRef.current === 'done') return
    go('leaving')
    later(still ? 0 : 950, () => { go('done'); window.scrollTo(0, 0) })
    later(still ? 50 : 1000, music.start)
  }
  // Colour bleeds in from the corners and the peonies bloom over their pencil
  // sketches. A tap while the paint is still wet waits for the bloom.
  const paint = () => {
    if (still) { finish(); return }
    go('bleeding')
    later(2200, () => {
      if (stageRef.current !== 'bleeding') return
      go('bloomed')
      if (eager.current) later(500, finish)
    })
    later(7200, () => { if (stageRef.current === 'bloomed') finish() })
  }
  const proceed = () => {
    if (stageRef.current === 'bloomed') finish()
    else if (stageRef.current === 'bleeding') eager.current = true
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
  const side = (key: SectionKey) => order.indexOf(key) % 2 ? 'r' : 'l'

  const render: Record<SectionKey, () => ReactNode> = {
    blessing: () => hasBlessing && <section className="wp-section wp-blessing" aria-label="Blessings">
      <Wash preset={2} soft className="wp-section-wash is-halo" />
      <div className="wp-wrap">
        {content.symbols.length > 0 && <div className="wp-symbols" data-reveal>
          {content.symbols.map((symbol, i) => <Medallion key={symbol} symbol={symbol} large={content.symbols.length === 3 ? i === 1 : i === 0} />)}
        </div>}
        {content.invocation && <p className="wp-invocation" data-reveal lang="hi">{content.invocation}</p>}
        {content.shloka && <p className="wp-shloka" data-reveal lang="sa">{lines(content.shloka).map(line => <span key={line}>{line}</span>)}</p>}
        {content.deity && <div className="wp-blessed" data-reveal>
          {content.blessingIntro && <p className="wp-soft">{content.blessingIntro}</p>}
          <p className="wp-deity">{content.deity}</p>
        </div>}
        {content.elders && <div className="wp-blessed" data-reveal>
          {content.eldersIntro && <p className="wp-soft">{content.eldersIntro}</p>}
          <p className="wp-elders">{content.elders}</p>
          {content.eldersNote && <p className="wp-note">{content.eldersNote}</p>}
        </div>}
        {coverPhotoSrc(page.design) && <figure className="wp-photo" data-reveal>
          <Wash preset={1} className="wp-photo-wash" />
          <img src={coverPhotoSrc(page.design)} alt={coupleTitle} style={coverPhotoStyle(page.design)} />
          <Bouquet kind="sprig" className="wp-photo-art" />
        </figure>}
        {content.intro && <p className="wp-intro" data-reveal>{content.intro}</p>}
      </div>
    </section>,
    hero: () => <section className="wp-section wp-hero" aria-label={coupleTitle}>
      <div className={'wp-hero-washes' + (options.colourShift === false ? '' : ' is-shifting')} aria-hidden="true">
        <div className="wp-shift is-a"><Wash preset={0} className="is-1" /><Wash preset={1} soft className="is-2" /></div>
        <div className="wp-shift is-b"><Wash preset={3} className="is-1" /><Wash preset={2} soft className="is-2" /></div>
      </div>
      <Bouquet kind="corner" className="wp-hero-art is-top" />
      <Bouquet kind="corner" className="wp-hero-art is-low" />
      <div className="wp-wrap wp-hero-words">
        {content.title && <p className="wp-hero-title" data-reveal>{content.title}</p>}
        <h1 className="wp-names" data-reveal>
          <span className="wp-name-line is-first"><span ref={firstName}>{names[0]}</span></span>
          {names[1] && <><span className="wp-amp">&amp;</span><span className="wp-name-line is-second"><span ref={secondName}>{names[1]}</span></span></>}
        </h1>
        <p className="wp-date" data-reveal>{longDate(page.date)}</p>
        <div className="wp-actions" data-reveal>
          {events.length > 0 && <button type="button" className="wp-button" onClick={calendar}>{Icon.calendar}Save the date</button>}
          {rsvp && <a className="wp-button is-quiet" href="#rsvp" onClick={toRsvp}>Reply now</a>}
        </div>
        <p className="wp-scroll" aria-hidden="true"><span />Scroll gently</p>
      </div>
    </section>,
    countdown: () => <Countdown target={target} />,
    couple: () => shownPeople.length > 0 && <section className="wp-section wp-couple" data-side={side('couple')} aria-labelledby="wp-couple">
      <div className="wp-wrap">
        <Head kicker="Two colours, one canvas" title={shownPeople.map(([label]) => label.replace('The ', '')).join(' & ')} id="wp-couple" />
        <div className="wp-pair">
          {shownPeople.map(([label, person], i) => <Portrait key={label} label={label} person={person} index={i} />)}
        </div>
      </div>
    </section>,
    events: () => events.length > 0 && <section className="wp-section wp-functions" data-side={side('events')} aria-labelledby="wp-events">
      <Wash preset={3} className="wp-section-wash" />
      <Bouquet kind="spray" className="wp-side-art" />
      <div className="wp-wrap">
        <Head kicker="Our palette of days" title="The Celebrations" id="wp-events" />
        {sharedPlace && <a className="wp-chip" data-reveal href={mapLink(events[0]) || undefined} target="_blank" rel="noreferrer">
          {Icon.pin}<span>Every celebration at <strong>{sharedPlace}</strong></span>
        </a>}
        <Swatches events={events} content={content} zone={page.timeZone} sharedPlace={sharedPlace} />
      </div>
    </section>,
    rsvp: () => rsvp && <section className="wp-section wp-rsvp" data-side={side('rsvp')} id="rsvp" aria-labelledby="wp-rsvp">
      <div className="wp-wrap">
        <Head kicker="Add your colour" title="Be there with us" id="wp-rsvp" />
        {content.rsvpBy && <p className="wp-soft wp-center" data-reveal>Kindly reply by {longDate(content.rsvpBy)}</p>}
        <div className="wp-rsvp-body" data-reveal>{rsvp}</div>
      </div>
    </section>,
    family: () => <Families content={content} first={order.indexOf('family')} />,
    venue: () => (places.length > 0 || content.dressCode) && <section className="wp-section wp-venue" data-side={side('venue')} aria-labelledby="wp-venue">
      <Wash preset={2} className="wp-section-wash" />
      <div className="wp-wrap">
        <Head kicker="Where it all comes together" title={sharedPlace || (places.length === 1 ? places[0].place : 'The Venues')} id="wp-venue" />
        <div className="wp-card wp-place-card" data-reveal>
          <Wash preset={1} className="wp-place-wash" />
          <span className="wp-place-pin">{Icon.pin}</span>
          {places.map(place => <div className="wp-place" key={place.place}>
            {(!sharedPlace || places.length > 1) && <h3>{place.place}</h3>}
            {place.address && <p className="wp-address">{place.address}</p>}
            {!sharedPlace && mapLink(place) && <a className="wp-link" href={mapLink(place)} target="_blank" rel="noreferrer">{Icon.nav}Get directions</a>}
          </div>)}
          {content.dressCode && <div className="wp-place is-attire">
            <p className="wp-label is-soft">What to wear</p>
            <p className="wp-address">{content.dressCode}</p>
          </div>}
          <div className="wp-actions">
            {events.length > 0 && <button type="button" className="wp-button is-quiet" onClick={calendar}>{Icon.calendar}Add to Calendar</button>}
            {sharedPlace && mapLink(events[0]) && <a className="wp-button" href={mapLink(events[0])} target="_blank" rel="noreferrer">{Icon.nav}Get Directions</a>}
          </div>
        </div>
      </div>
    </section>,
    contacts: () => content.contacts.length > 0 && <section className="wp-section wp-contacts" data-side={side('contacts')} aria-labelledby="wp-contacts">
      <div className="wp-wrap">
        <Head kicker="A quick word" title="Reach the family" id="wp-contacts" />
        <ul className="wp-contact-list">
          {content.contacts.map((contact, i) => <li className="wp-card wp-contact" key={contact.name + contact.phone} data-reveal>
            <span className="wp-initial" aria-hidden="true"><Wash preset={i + 1} className="wp-initial-paint" /><b>{contact.name.trim().charAt(0)}</b></span>
            <div className="wp-contact-who">
              <h3>{contact.name}</h3>
              {contact.role && <p className="wp-label is-soft">{contact.role}</p>}
            </div>
            <div className="wp-contact-actions">
              <a className="wp-button is-small" href={'tel:' + contact.phone.replace(/[\s-]/g, '')} aria-label={'Call ' + contact.name}>{Icon.phone}Call</a>
              <a className="wp-button is-small is-quiet" href={'https://wa.me/' + whatsappNumber(contact.phone)} target="_blank" rel="noreferrer"
                aria-label={'WhatsApp ' + contact.name}>{Icon.chat}WhatsApp</a>
            </div>
          </li>)}
        </ul>
      </div>
    </section>,
    closing: () => <section className="wp-section wp-closing" aria-label="Closing">
      <Wash preset={0} soft className="wp-section-wash is-halo" />
      <div className="wp-wrap">
        <Bouquet kind="crescent" className="wp-closing-art" />
        {content.closing && <p className="wp-closing-line" data-reveal>{content.closing}</p>}
        <p className="wp-closing-names" data-reveal ref={closingNames}>{names[0]}{names[1] && <><em> &amp; </em>{names[1]}</>}</p>
        {sharedPlace && <div className="wp-blessed" data-reveal>
          <p className="wp-elders">{sharedPlace}</p>
          {events[0].address && <p className="wp-note">{events[0].address}</p>}
        </div>}
        {content.hosts && <div className="wp-blessed" data-reveal>
          {content.regardsIntro && <p className="wp-soft">{content.regardsIntro}</p>}
          <p className="wp-hosts">{content.hosts}</p>
        </div>}
      </div>
    </section>,
  }

  const Container = embedded ? 'div' : 'main'
  return <div className="t-watercolor-peony" data-palette={palette} data-stage={stage}>
    <ArtDefs />
    {stage !== 'done' && <Opening names={names} title={content.title} date={longDate(page.date)} greeting={greeting} hint={String(options.openingLine ?? '')}
      stage={stage} onOpen={paint} onContinue={proceed} />}
    {preview && <p className="wp-preview">Preview · This is how your guests will see the invitation</p>}
    <Container className="wp-main" ref={root} aria-hidden={!open && stage !== 'leaving'}>
      {greeting && <p className="wp-greeting">Dear {greeting},</p>}
      {order.map(key => <Fragment key={key}><SectionAnchor section={key} />{render[key]()}<ExtraSections after={key} order={order} content={invitation.content} /></Fragment>)}
    </Container>

    {music.available && open && <button type="button" className={'wp-music' + (music.blocked ? ' is-pulse' : '')}
      aria-pressed={music.playing} onClick={music.toggle}>
      {music.playing ? Icon.soundOn : Icon.soundOff}<span>{music.playing ? 'Music On' : 'Music Off'}</span>
    </button>}
  </div>
}
