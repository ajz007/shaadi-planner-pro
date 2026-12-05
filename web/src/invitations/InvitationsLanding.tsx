import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { SiteNav } from '../SiteNav'
import { WeddingPrice, weddingPass, rupees, type WeddingQuote } from '../Shop'
import { optionsFor, templates } from '../invitation/model'
import type { InvitationContent, TemplateManifest } from '../invitation/model'
import type { PreviewDraft } from '../invitation/InvitationPreview'
import { PreviewFrame } from '../studio/PreviewFrame'
import { SampleVideo, sampleLength, type SampleKind } from '../studio/SampleVideo'
import { Swatch } from '../studio/fields'
import { moodLabels, palettesOf, thumbnailFor, timeLabels } from '../studio/designs'
import { invitationStartKey, type InvitationStart } from '../WeddingInvitationPreview'
import { trackFunnel } from '../funnel'
import sample from '../invitation/sample-wedding.json'
import '../studio/studio.css'
import './invitations.css'

type Names = { bride: string; groom: string; date: string }

const sampleDate = sample.page.date
const featured = templates.find(template => template.id === 'royal-scroll') ?? templates[0]

// The fictional sample wedding, retold with the visitor's own names and date.
// Family names, contacts and hosts belong to the sample couple, so they are
// left out once the names are the visitor's.
function previewFor(template: TemplateManifest, palette: string, names: Names): PreviewDraft {
  const content = structuredClone(sample.invitation.content) as unknown as InvitationContent
  let events = sample.invitation.events
  let page = sample.page
  const bride = names.bride.trim(), groom = names.groom.trim()
  if (bride && groom) {
    for (const [person, name] of [[content.bride, bride], [content.groom, groom]] as const) {
      person.name = name
      person.shortName = name.split(/\s+/)[0]
      person.parents = ''
    }
    Object.assign(content, { elders: '', eldersNote: '', families: [], contacts: [], hosts: '' })
    page = { ...page, name: content.groom.shortName + ' & ' + content.bride.shortName }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(names.date)) {
    const shift = Date.parse(names.date + 'T00:00:00Z') - Date.parse(sampleDate + 'T00:00:00Z')
    events = events.map(event => ({ ...event, startsAt: new Date(Date.parse(event.startsAt) + shift).toISOString() }))
    page = { ...page, date: names.date }
    if (content.rsvpBy) content.rsvpBy = new Date(Date.parse(content.rsvpBy + 'T00:00:00Z') + shift).toISOString().slice(0, 10)
  }
  return {
    page, musicPath: '', greeting: 'Sharma family',
    invitation: {
      template: { id: template.id, version: template.version, options: optionsFor(template, palette ? { palette } : {}) },
      content, events, hasMusic: false,
    },
  } as PreviewDraft
}

export function InvitationsLanding() {
  // Names typed on the home page arrive as ?bride=&groom=.
  const [names, setNames] = useState<Names>(() => {
    const query = new URLSearchParams(window.location.search)
    const name = (key: string) => (query.get(key) ?? '').trim().slice(0, 56)
    return { bride: name('bride'), groom: name('groom'), date: '' }
  })
  const [design, setDesign] = useState({ id: featured.id, palette: '' })
  const [moods, setMoods] = useState<string[]>([])
  const [videoKind, setVideoKind] = useState<SampleKind>('invite')
  const [offer, setOffer] = useState<WeddingQuote>()
  // The Invitation Pack's price, once it is on sale. Until then the page sells the Family Pass.
  const [pack, setPack] = useState<number>()
  const preview = useRef<HTMLDivElement>(null)
  const template = templates.find(item => item.id === design.id) ?? featured
  const usedMoods = useMemo(() => [...new Set(templates.flatMap(item => item.tags.mood))], [])
  const shown = templates.filter(item => !moods.length || moods.some(mood => item.tags.mood.includes(mood)))
  const draft = useMemo(() => previewFor(template, design.palette, names), [template, design.palette, names])
  const personal = Boolean(names.bride.trim() && names.groom.trim())

  useEffect(() => {
    document.title = 'Wedding invitations for WhatsApp | ShaadiPlannerPro'
    trackFunnel('landing_view')
    const controller = new AbortController()
    fetch('/api/excel/shop', { signal: controller.signal })
      .then(response => response.ok ? response.json() : undefined)
      .then(shop => {
        if (shop?.firstWeddingOffer) setOffer(shop.firstWeddingOffer)
        if (shop?.invitationPackOnSale && shop.invitationPackAmount > 0) setPack(shop.invitationPackAmount)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  function choose(item: TemplateManifest, palette = '') {
    setDesign({ id: item.id, palette })
    trackFunnel('design_preview')
    preview.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function tryNames(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (personal) trackFunnel('try_names')
    preview.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function start(item = template, palette = design.palette) {
    const choice: InvitationStart = { bride: names.bride.trim(), groom: names.groom.trim(), date: names.date, template: item.id, palette }
    try { localStorage.setItem(invitationStartKey, JSON.stringify(choice)) } catch { /* Setup asks for the details again. */ }
    trackFunnel('start_click')
    window.location.assign('/#workspace/setup')
  }

  const price = offer ? <WeddingPrice quote={offer} /> : <strong>{rupees(weddingPass.amount)}</strong>

  return <main className="public-shell invitations-page">
    <SiteNav />
    <header className="public-hero invitations-hero">
      <div className="public-hero-copy">
        <p className="public-kicker">WEDDING INVITATIONS FOR WHATSAPP</p>
        <h1>Your wedding invitation, ready to send tonight.</h1>
        <p className="public-intro">Choose from {templates.length} Indian designs, add your names and functions, and send each family a link and a WhatsApp video they’ll want to forward.</p>
        <form className="invitations-try" id="invitations-try" onSubmit={tryNames} aria-labelledby="invitations-try-title">
          <h2 id="invitations-try-title">See it with your names</h2>
          <div className="invitations-try-fields">
            <label>Bride<input value={names.bride} maxLength={56} autoComplete="off" placeholder="Meera"
              onChange={event => setNames({ ...names, bride: event.target.value })} /></label>
            <label>Groom<input value={names.groom} maxLength={56} autoComplete="off" placeholder="Aarav"
              onChange={event => setNames({ ...names, groom: event.target.value })} /></label>
            <label>Wedding date<input type="date" value={names.date}
              onChange={event => setNames({ ...names, date: event.target.value })} /></label>
          </div>
          <div className="public-actions">
            <button className="public-primary" disabled={!personal}>Show my invitation</button>
            <a className="public-sample-link" href="#invitations-designs">Browse designs</a>
          </div>
          <p className="public-sample-note">No sign-in needed to try. Your names stay in this browser until you start.</p>
        </form>
      </div>
      <div className="invitations-hero-side">
      <figure className="invitations-video" aria-labelledby="invitations-video-title">
        <div className="invitations-video-screen">
          <SampleVideo key={template.id + videoKind} id={template.id} kind={videoKind}
            label={template.name + (videoKind === 'invite' ? ' invite video' : ' save-the-date video')} />
        </div>
        <figcaption>
          <strong id="invitations-video-title">The video you send on WhatsApp</strong>
          <span>{template.name}, as a {videoKind === 'invite' ? '30-second invite' : '15-second save-the-date'}. Yours is made from your own names, date and functions.</span>
        </figcaption>
        <div className="studio-chips" role="group" aria-label="Video">
          {(['invite', 'save-the-date'] as const).map(kind => <button key={kind} type="button" aria-pressed={videoKind === kind}
            onClick={() => setVideoKind(kind)}>{kind === 'invite' ? 'Invite' : 'Save the date'} · {sampleLength[kind]}</button>)}
        </div>
      </figure>
      <ol className="invitations-steps" aria-label="How it works">
        <li><strong>Pick a design</strong><span>Royal, regional, minimal or playful, each with its own opening.</span></li>
        <li><strong>Add your details</strong><span>Functions, venues with maps, family blessings, dress code and music.</span></li>
        <li><strong>Send it on WhatsApp</strong><span>{pack ? 'One link for everyone' : 'A private link for every household'}, plus a 15-second save-the-date and a 30-second invite video.</span></li>
      </ol>
      </div>
    </header>

    <section className="invitations-preview" ref={preview} aria-labelledby="invitations-preview-title">
      <div className="invitations-preview-copy">
        <p className="shop-format">{personal ? 'YOUR INVITATION' : 'SAMPLE INVITATION'}</p>
        <h2 id="invitations-preview-title">{template.name}</h2>
        <p>{template.description}</p>
        {palettesOf(template).length > 1 && <div className="studio-dialog-palettes" role="group" aria-label="Palette">
          {palettesOf(template).map(choice => <button key={choice.value} type="button"
            aria-pressed={(design.palette || optionsFor(template).palette) === choice.value}
            onClick={() => setDesign({ ...design, palette: choice.value })}>
            {choice.swatch && <Swatch colours={choice.swatch} />}{choice.label}</button>)}
        </div>}
        <p className="invitations-hint">{personal ? 'Tap the invitation to open it. Your own functions, venues and family details go in once you start.'
          : 'Tap the invitation to open it. Add your names above to see them in this design.'}</p>
        <button type="button" className="public-primary invitations-start" onClick={() => start()}>Make my invitation with {template.name}</button>
        <p className="invitations-price">{pack ? <>Design free · <strong>{rupees(pack)}</strong> once to publish and send your videos</>
          : <>Included in the Family Pass · {price} for one wedding</>}</p>
      </div>
      <PreviewFrame draft={draft} label={template.name + ' preview'} />
    </section>

    <section className="invitations-designs" id="invitations-designs" aria-labelledby="invitations-designs-title">
      <div className="invitations-designs-head">
        <h2 id="invitations-designs-title">Choose a design</h2>
        <div className="studio-chips" role="group" aria-label="Mood">
          {usedMoods.map(mood => <button key={mood} type="button" aria-pressed={moods.includes(mood)}
            onClick={() => setMoods(current => current.includes(mood) ? current.filter(item => item !== mood) : [...current, mood])}>
            {moodLabels[mood] ?? mood}</button>)}
        </div>
      </div>
      <ul className="studio-cards">
        {shown.map(item => {
          const thumbnail = thumbnailFor(item.id)
          return <li key={item.id} className={'studio-card' + (item.id === template.id ? ' is-current' : '')}>
            <button type="button" className="studio-card-image" onClick={() => choose(item)} aria-label={'Preview ' + item.name}>
              {thumbnail ? <img src={thumbnail} alt="" loading="lazy" /> : <span className="studio-card-placeholder" />}
            </button>
            <div className="studio-card-body">
              <h3>{item.name}</h3>
              <p>{item.description}</p>
              <div className="studio-card-palettes" aria-label="Palettes">
                {palettesOf(item).map(choice => choice.swatch && <button type="button" key={choice.value} title={choice.label}
                  aria-label={'Preview ' + item.name + ' in ' + choice.label} onClick={() => choose(item, choice.value)}><Swatch colours={choice.swatch} /></button>)}
              </div>
              <p className="studio-tags">{[...item.tags.mood.map(mood => moodLabels[mood] ?? mood), timeLabels[item.tags.time]].join(' · ')}</p>
              <div className="focus-actions">
                <button type="button" onClick={() => choose(item)}>Preview</button>
                <button type="button" className="focus-secondary" onClick={() => start(item, '')}>Use this design</button>
              </div>
            </div>
          </li>
        })}
      </ul>
    </section>

    <section className="invitations-included" aria-labelledby="invitations-included-title">
      <h2 id="invitations-included-title">What you get</h2>
      <ul>
        <li><strong>An invitation that opens like a card.</strong> Each design has its own opening, then your blessings, the couple, a countdown, every function with times and maps, family blessings and dress code.</li>
        <li><strong>WhatsApp videos made from your design.</strong> A 15-second save-the-date and a 30-second invite, upright for phones, with a closing card in English, Hindi, Tamil or Telugu.</li>
        {pack ? <li><strong>One link for everyone.</strong> Share it in family groups. It opens on any phone with a WhatsApp preview card, and guests reply to your contacts on WhatsApp.</li>
          : <li><strong>A private link for every household.</strong> Each family sees the functions they’re invited to and replies on the same page, so you know who is coming to what.</li>}
        <li><strong>Change anything, any time.</strong> Edit names, timings or the whole design. Guests see the new version when you publish it.</li>
      </ul>
      <div className="invitations-cta">
        {pack ? <p>Design free with your own names. When it’s ready, the Invitation Pack is <strong>{rupees(pack)}</strong> once to publish it and send
          its videos without the preview mark. Need household RSVPs and your family’s wedding plan too? The Family Pass has everything: {price}.</p>
          : <p>Invitations, videos, RSVPs and your family’s wedding plan come together in the Family Pass: {price} for one wedding.</p>}
        <div className="public-actions">
          <button type="button" className="public-primary" onClick={() => start()}>{pack ? 'Start designing free' : 'Make my invitation'}</button>
          <a className="public-sample-link" href="/shop/wedding-pass">See everything in the Family Pass</a>
        </div>
      </div>
    </section>
  </main>
}
