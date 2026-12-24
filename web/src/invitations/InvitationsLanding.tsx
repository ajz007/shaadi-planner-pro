import { guideSource, trackStorefrontEvent } from '../shopAnalytics'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { ReactNode } from 'react'
import { SiteNav } from '../SiteNav'
import { WeddingPrice, weddingPass, rupees, type WeddingQuote } from '../Shop'
import { optionsFor, templates } from '../invitation/model'
import type { InvitationContent, TemplateManifest } from '../invitation/model'
import type { PreviewDraft } from '../invitation/InvitationPreview'
import { PreviewFrame, type Device } from '../studio/PreviewFrame'
import { SampleVideo, sampleLength, type SampleKind } from '../studio/SampleVideo'
import { Swatch } from '../studio/fields'
import { moodLabels, palettesOf, thumbnailFor, timeLabels } from '../studio/designs'
import { readInvitationStart, saveInvitationStart } from '../invitationStart'
import { trackFunnel } from '../funnel'
import sample from '../invitation/sample-wedding.json'
import { Toran } from '../home/art'
import { Faq, useReveal, useWeddingFonts } from '../home/shared'
import '../public.css'
import '../home/home.css'
import '../studio/studio.css'
import './invitations.css'

type Names = { bride: string; groom: string; date: string }

const sampleDate = sample.page.date
const featured = templates.find(template => template.id === 'royal-scroll') ?? templates[0]
// The opening section's sample video: one strong design, the same for every
// visitor. The preview's Video view plays the design they choose.
const showcase = templates.find(template => template.id === 'marigold-mandap') ?? featured

const questions: [string, ReactNode][] = [
  ['Do guests need to install anything?', 'No. Guests open the invitation link on any phone. It works in WhatsApp’s own browser.'],
  ['Can I change it after sending?', 'Yes. Update timings, venues or the design and publish again; the same link shows the latest version. Make the videos again to match.'],
  ['Can the save-the-date look different from the invitation?', 'Yes. Choose any design for the save-the-date video, so guests don’t get the same film twice. The invitation video always matches the invitation link.'],
  ['Can I try before paying?', 'Yes. Choose a design and write your invitation without signing in. Sign in to save it, add more functions and watch preview videos. You pay only when you’re ready to send.'],
  ['Which payment methods work?', 'UPI, cards and net banking through Razorpay. It is a one-time payment, not a subscription.'],
]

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
  // The desktop preview takes the section's full width, so its text is readable.
  const [wide, setWide] = useState(false)
  const [offer, setOffer] = useState<WeddingQuote>()
  // The Invitation Pack's price, once it is on sale. Until then the page sells the Family Pass.
  const [pack, setPack] = useState<number>()
  const [packOff, setPackOff] = useState(false)
  // An invitation already started in the editor, on this phone or computer.
  const [started] = useState(() => { const start = readInvitationStart(); return start?.edits && start })
  const preview = useRef<HTMLDivElement>(null)
  const template = templates.find(item => item.id === design.id) ?? featured
  const usedMoods = useMemo(() => [...new Set(templates.flatMap(item => item.tags.mood))], [])
  const shown = templates.filter(item => !moods.length || moods.some(mood => item.tags.mood.includes(mood)))
  const draft = useMemo(() => previewFor(template, design.palette, names), [template, design.palette, names])
  const personal = Boolean(names.bride.trim() && names.groom.trim())

  useWeddingFonts()
  useReveal()
  useEffect(() => {
    document.title = 'Wedding invitations for WhatsApp | ShaadiPlannerPro'
    trackFunnel('landing_view')
    const controller = new AbortController()
    fetch('/api/excel/shop', { signal: controller.signal })
      .then(response => response.ok ? response.json() : undefined)
      .then(shop => {
        if (shop?.firstWeddingOffer) setOffer(shop.firstWeddingOffer)
        if (shop?.invitationPackOnSale && shop.invitationPackAmount > 0) setPack(shop.invitationPackAmount)
        else if (shop) setPackOff(true)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  function choose(item: TemplateManifest, palette = '') {
    setDesign({ id: item.id, palette })
    trackFunnel('design_preview')
    if (guideSource().first_guide) trackStorefrontEvent('blog_invitation_preview', {})
    preview.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function tryNames(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (personal) trackFunnel('try_names')
    preview.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function start(item = template, palette = design.palette) {
    // What they wrote in the editor earlier stays when they come back for another design.
    const earlier = readInvitationStart()
    const palettes = item.options.find(option => option.key === 'palette')
    saveInvitationStart({ bride: names.bride.trim() || earlier?.bride || '', groom: names.groom.trim() || earlier?.groom || '', date: names.date || earlier?.date || '',
      template: item.id, palette, design: item.name,
      ...(earlier?.edits ? { edits: { ...earlier.edits, options: { ...earlier.edits.options, ...(palettes ? { palette: palette || palettes.default } : {}) } } } : {}) })
    trackFunnel('start_click')
    // The editor needs no sign-in. Without the Invitation Pack there is no free draft to save it to, so setup comes first.
    window.location.assign(packOff ? '/#workspace/setup' : '/invitations/design')
  }

  const price = offer ? <WeddingPrice quote={offer} /> : <strong>{rupees(weddingPass.amount)}</strong>

  const sampleVideo = <figure className="inv-sample">
    <div className="studio-chips" role="group" aria-label="Video">
      {(['invite', 'save-the-date'] as const).map(kind => <button key={kind} type="button" aria-pressed={videoKind === kind}
        onClick={() => setVideoKind(kind)}>{kind === 'invite' ? 'Invite' : 'Save the date'} · {sampleLength[kind]}</button>)}
    </div>
    <div className="inv-phone">
      <SampleVideo key={template.id + videoKind} id={template.id} kind={videoKind}
        label={template.name + (videoKind === 'invite' ? ' invite video' : ' save-the-date video')} />
    </div>
    <figcaption>A sample {videoKind === 'invite' ? '30-second invite' : '15-second save-the-date'} in {template.name}.
      Yours is made from your own names, date and functions.</figcaption>
  </figure>

  return <main className="home inv">
    <div className="home-top"><SiteNav /></div>

    <header className="home-hero inv-hero">
      <Toran className="home-toran inv-toran" />
      <div className="home-hero-inner">
        <div className="home-hero-copy">
          <p className="home-hero-kicker"><span lang="hi">शुभ विवाह</span> · Wedding invitations for WhatsApp</p>
          <h1>Your wedding invitation, <em>ready to send tonight.</em></h1>
          <p className="home-hero-intro">Choose from {templates.length} Indian designs, add your names and functions, and send each family a link and a WhatsApp video they’ll want to forward.</p>
          <form className="inv-try" id="invitations-try" onSubmit={tryNames} aria-labelledby="invitations-try-title">
            <p className="inv-try-title" id="invitations-try-title">See it with your names</p>
            <div className="inv-try-fields">
              <label><span>Bride</span><input value={names.bride} maxLength={56} autoComplete="off" placeholder="Meera"
                onChange={event => setNames({ ...names, bride: event.target.value })} /></label>
              <label><span>Groom</span><input value={names.groom} maxLength={56} autoComplete="off" placeholder="Aarav"
                onChange={event => setNames({ ...names, groom: event.target.value })} /></label>
              <label><span>Wedding date</span><input type="date" value={names.date}
                onChange={event => setNames({ ...names, date: event.target.value })} /></label>
            </div>
            <div className="inv-try-actions">
              <button disabled={!personal}>Show my invitation</button>
              <a href="#invitations-designs">Browse designs</a>
            </div>
            {started && <p className="inv-resume"><a href="/invitations/design">Continue {started.bride && started.groom ? 'the invitation for ' + started.bride + ' & ' + started.groom : 'your invitation'}</a></p>}
            <p className="inv-try-note">{pack ? <>Design free · pay {rupees(pack)} once when you send it · </> : null}No sign-in needed to try.</p>
          </form>
        </div>
        <figure className="inv-hero-video">
          <div className="inv-phone">
            <SampleVideo id={showcase.id} kind="invite" label={showcase.name + ' invite video'} />
          </div>
          <figcaption>A 30-second invite video in {showcase.name}</figcaption>
        </figure>
      </div>
    </header>

    <ol className="home-promises inv-steps" aria-label="How it works">
      <li><strong>Pick a design</strong> royal, regional, minimal or playful</li>
      <li><strong>Add your details</strong> functions, venues with maps, blessings</li>
      <li><strong>Send it on WhatsApp</strong> {pack ? 'one link for everyone' : 'a private link for every household'}, plus two videos</li>
    </ol>

    <section className={'inv-preview' + (wide ? ' is-wide' : '')} id="invitations-preview" ref={preview} aria-labelledby="invitations-preview-title">
      <div className="inv-preview-copy">
        <p className="home-eyebrow">{personal ? 'Your invitation' : 'Sample invitation'}</p>
        <h2 id="invitations-preview-title">{template.name}</h2>
        <p>{template.description}</p>
        {palettesOf(template).length > 1 && <div className="studio-dialog-palettes" role="group" aria-label="Palette">
          {palettesOf(template).map(choice => <button key={choice.value} type="button"
            aria-pressed={(design.palette || optionsFor(template).palette) === choice.value}
            onClick={() => setDesign({ ...design, palette: choice.value })}>
            {choice.swatch && <Swatch colours={choice.swatch} />}{choice.label}</button>)}
        </div>}
        <p className="inv-hint">{personal ? 'Tap the invitation to open it, or choose Video to watch this design’s WhatsApp video.'
          : 'Tap the invitation to open it. Add your names above to see them in this design.'}</p>
        <button type="button" className="inv-start" onClick={() => start()}>Make my invitation with {template.name}</button>
        <p className="inv-price">{pack ? <>Design free · <strong>{rupees(pack)}</strong> once to publish and send your videos</>
          : <>Included in the Family Pass · {price} for one wedding</>}</p>
      </div>
      <PreviewFrame draft={draft} label={template.name + ' preview'} video={sampleVideo} onDevice={(device: Device) => setWide(device === 'desktop')} />
    </section>

    <section className="inv-designs" id="invitations-designs" aria-labelledby="invitations-designs-title">
      <div className="home-section-head">
        <p className="home-eyebrow">From Bengal to Kerala</p>
        <h2 id="invitations-designs-title">Choose a design</h2>
      </div>
      <div className="studio-chips inv-moods" role="group" aria-label="Mood">
        {usedMoods.map(mood => <button key={mood} type="button" aria-pressed={moods.includes(mood)}
          onClick={() => setMoods(current => current.includes(mood) ? current.filter(item => item !== mood) : [...current, mood])}>
          {moodLabels[mood] ?? mood}</button>)}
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

    <section className="inv-included home-reveal" aria-labelledby="invitations-included-title">
      <div className="home-section-head">
        <p className="home-eyebrow">One payment · no subscription</p>
        <h2 id="invitations-included-title">What you get</h2>
      </div>
      <ul>
        <li><strong>An invitation that opens like a card.</strong> Each design has its own opening, then your blessings, the couple, a countdown, every function with times and maps, family blessings and dress code.</li>
        <li><strong>Two WhatsApp videos.</strong> A 15-second save-the-date, in this design or another, and a 30-second invite, upright for phones, with a closing card in English, Hindi, Tamil or Telugu.</li>
        {pack ? <li><strong>One link for everyone.</strong> Share it in family groups. It opens on any phone with a WhatsApp preview card, and guests reply to your contacts on WhatsApp.</li>
          : <li><strong>A private link for every household.</strong> Each family sees the functions they’re invited to and replies on the same page, so you know who is coming to what.</li>}
        <li><strong>Update it when plans change.</strong> Edit timings, venues, blessings or the design. Guests see the new version when you publish it.</li>
      </ul>
      <div className="inv-cta">
        {pack ? <p>Design free with your own names. When it’s ready, the Invitation Pack is <strong>{rupees(pack)}</strong> once to publish it and send
          its videos without the preview mark. Need household RSVPs and your family’s wedding plan too? The Family Pass has everything: {price}.</p>
          : <p>Invitations, videos, RSVPs and your family’s wedding plan come together in the Family Pass: {price} for one wedding.</p>}
        <div className="inv-cta-actions">
          <button type="button" className="home-button" onClick={() => start()}>{pack ? 'Start designing free' : 'Make my invitation'}</button>
          <a className="home-ghost" href="/shop/wedding-pass">See everything in the Family Pass</a>
        </div>
      </div>
    </section>

    <Faq items={questions} />
    <div className="inv-end" />
  </main>
}
