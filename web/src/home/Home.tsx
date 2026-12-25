import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useInstall } from '../InstallApp'
import { SiteNav, useAccountLink } from '../SiteNav'
import { rupees } from '../Shop'
import { templates } from '../invitation/model'
import { regionLabels, thumbnailFor } from '../studio/designs'
import { SampleVideo, type SampleKind } from '../studio/SampleVideo'
import { sampleOverview } from '../WorkspaceDemo'
import { Diya, Kalash, Rangoli, Toran } from './art'
import { Faq, Pricing, questions, usePrices, useReveal, useWeddingFonts } from './shared'
import '../public.css'
import './home.css'

// The opening card retells itself with the visitor's names, then carries them
// to /invitations, where every design shows them.
function HeroCard() {
  const [bride, setBride] = useState('')
  const [groom, setGroom] = useState('')
  const first = (name: string, fallback: string) => name.trim().split(/\s+/)[0] || fallback
  const params = new URLSearchParams()
  if (bride.trim()) params.set('bride', bride.trim())
  if (groom.trim()) params.set('groom', groom.trim())
  const href = '/invitations' + (params.size ? '?' + params : '') + '#invitations-try'
  return <div className="home-hero-stage">
    <div className="home-card" aria-label="Sample invitation">
      <div className="home-card-arch">
        <Kalash className="home-card-kalash" />
        <p className="home-card-invocation" lang="hi">शुभ विवाह</p>
        <p className="home-card-request">Together with their families</p>
        <p className="home-card-names">
          <span>{first(groom, 'Aarav')}</span>
          <em>&amp;</em>
          <span>{first(bride, 'Meera')}</span>
        </p>
        <p className="home-card-date">request the pleasure of your company</p>
        <div className="home-card-rule" aria-hidden="true"><span /><i /><span /></div>
        <p className="home-card-events">Haldi · Mehendi · Sangeet · Pheras</p>
      </div>
      <div className="home-card-diyas" aria-hidden="true"><Diya /><Diya delay /><Diya /></div>
    </div>
    <form className="home-try" onSubmit={event => { event.preventDefault(); window.location.assign(href) }}>
      <p>Try it with your names</p>
      <div>
        <label><span>Bride</span><input value={bride} onChange={event => setBride(event.target.value)} maxLength={40} placeholder="Meera" autoComplete="off" /></label>
        <label><span>Groom</span><input value={groom} onChange={event => setGroom(event.target.value)} maxLength={40} placeholder="Aarav" autoComplete="off" /></label>
      </div>
      <button>See it in {templates.length} designs <span aria-hidden="true">→</span></button>
    </form>
  </div>
}

function Chapter({ number, title, kicker, children, art, link }: {
  number: string; title: string; kicker: string; children: ReactNode; art: ReactNode; link: { href: string; label: string }
}) {
  return <article className="home-chapter home-reveal">
    <div className="home-chapter-copy">
      <p className="home-chapter-number" aria-hidden="true">{number}</p>
      <p className="home-eyebrow">{kicker}</p>
      <h3>{title}</h3>
      {children}
      <a className="home-link" href={link.href}>{link.label} <span aria-hidden="true">→</span></a>
    </div>
    <div className="home-chapter-art" aria-hidden="true" inert>{art}</div>
  </article>
}

function Phone({ id, label, video }: { id: string; label: string; video?: SampleKind }) {
  const thumbnail = thumbnailFor(id)
  return <figure className="home-phone">
    <div className={'home-phone-screen' + (video ? ' is-video' : '')}>
      {video ? <SampleVideo key={id + video} id={id} kind={video} label={label + ' sample video'} />
        : thumbnail && <img src={thumbnail} alt="" loading="lazy" decoding="async" width={390} height={844} />}
    </div>
    <figcaption>{label}</figcaption>
  </figure>
}

// A link here would need a hash, and a hash on this page opens the planner.
function AppLink() {
  const { inApp, done, install } = useInstall()
  if (inApp || done) return null
  return <p className="home-hero-account">On the go? <button type="button" className="home-text-button" onClick={install ?? (() => {
    const title = document.getElementById('home-app-title')
    title?.scrollIntoView({ block: 'center' })
    title?.focus({ preventScroll: true })
  })}>Get the app <span aria-hidden="true">→</span></button></p>
}

function GetTheApp() {
  const { inApp, done, install, device } = useInstall()
  if (inApp) return null
  return <section className="home-app home-reveal" aria-labelledby="home-app-title">
    <img src="/icon-192.png" alt="" width="72" height="72" loading="lazy" />
    <div>
      <h2 id="home-app-title" tabIndex={-1}>Keep your wedding on your home screen</h2>
      {done ? <p role="status">Installed. Open Shaadi Planner from your home screen or apps.</p>
        : install ? <p>Install Shaadi Planner as an app. It’s free to install, opens straight to your weddings and always stays up to date.</p>
        : device === 'apple' ? <p>Shaadi Planner also works as an app, free to install. In your browser’s Share menu, choose <strong>Add to Home Screen</strong>. The first time you open it from there, you’ll sign in again.</p>
        : device === 'android' ? <p>Shaadi Planner also works as an app, free to install. Open this page in Chrome, then choose <strong>Add to Home screen</strong> or <strong>Install app</strong> in the browser’s menu.</p>
        : <p>Shaadi Planner also works as an app, free to install. On your phone, open this site and choose <strong>Add to Home Screen</strong> in the browser’s menu. On a computer, use Chrome or Edge and choose <strong>Install</strong> in the address bar or menu.</p>}
    </div>
    {install && !done && <button type="button" className="home-button" onClick={install}>Install the app</button>}
  </section>
}

const regions = ['all', 'north', 'south', 'east', 'west'] as const

function Showcase() {
  const [region, setRegion] = useState<(typeof regions)[number]>('all')
  const shown = templates.filter(template => region === 'all' || template.tags.region.includes(region))
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => { rail.current?.scrollTo({ left: 0 }) }, [region])
  return <section className="home-showcase home-reveal" aria-labelledby="home-showcase-title">
    <div className="home-section-head">
      <p className="home-eyebrow">From Bengal to Kerala</p>
      <h2 id="home-showcase-title">{templates.length} invitations, each with a story to open</h2>
      <p>Doors that swing open, a scroll that unrolls, a kolam that draws itself. Every design is made for a phone and opens in seconds.</p>
    </div>
    <div className="home-chips" role="group" aria-label="Show designs from">
      {regions.map(item => <button key={item} type="button" aria-pressed={region === item} onClick={() => setRegion(item)}>
        {item === 'all' ? 'All designs' : regionLabels[item]}
      </button>)}
    </div>
    <div className="home-rail" ref={rail}>
      {shown.map(template => <a key={template.id} href="/invitations#invitations-designs" className="home-rail-item">
        <Phone id={template.id} label={template.name} />
      </a>)}
    </div>
  </section>
}

// The guides are plain pages built from web/blog, so these are ordinary links.
const guides = [
  { href: '/blog/wedding-budget/#calculator', kicker: 'Budget calculator', title: 'What can we spend per plate?', text: 'Enter your budget, rooms and other costs. See what is left for food, per plate.', action: 'Open the calculator' },
  { href: '/blog/whatsapp-wedding-messages/', kicker: 'Ready to copy', title: '35 WhatsApp wedding messages', text: 'Invitations, RSVP reminders and travel updates in English, Hindi and Hinglish.', action: 'Pick a message' },
  { href: '/blog/indian-wedding-checklist/', kicker: 'Checklist', title: 'From first booking to final payment', text: 'Tick off each task as you go. Your progress is saved on this browser.', action: 'Start the checklist' },
]

function Guides() {
  return <section className="home-guides home-reveal" aria-labelledby="home-guides-title">
    <div className="home-section-head">
      <p className="home-eyebrow">Free · no sign-in</p>
      <h2 id="home-guides-title">Start planning tonight</h2>
      <p>Practical guides and tools for the questions every family asks first.</p>
    </div>
    <ul>
      {guides.map(guide => <li key={guide.href}><a href={guide.href}>
        <span className="home-eyebrow">{guide.kicker}</span>
        <h3>{guide.title}</h3>
        <p>{guide.text}</p>
        <strong>{guide.action} <span aria-hidden="true">→</span></strong>
      </a></li>)}
    </ul>
    <p className="home-guides-all"><a className="home-link" href="/blog/">See all wedding guides <span aria-hidden="true">→</span></a></p>
  </section>
}

export function PublicHome() {
  const account = useAccountLink()
  const prices = usePrices()
  useWeddingFonts()
  useReveal()
  // The demo and planner, opened from here by hash, don't set their own titles.
  useEffect(() => {
    const before = document.title
    document.title = 'Shaadi Planner Pro · Wedding invitations and planning for Indian weddings'
    return () => { document.title = before }
  }, [])

  return <main className="home">
    <div className="home-top"><SiteNav /></div>

    <header className="home-hero">
      <Toran className="home-toran" />
      <Rangoli className="home-hero-rangoli" />
      <div className="home-hero-inner">
        <div className="home-hero-copy">
          <p className="home-hero-kicker"><span lang="hi">शुभ विवाह</span> · Shubh Vivah</p>
          <h1>The invitation your family forwards. <em>The plan your family shares.</em></h1>
          <p className="home-hero-intro">Design a WhatsApp invitation that opens like a celebration, send it with a save-the-date video, then plan every function, guest and pickup together.</p>
          <div className="home-hero-actions">
            <a className="home-button" href="/invitations">Design your invitation free</a>
            <a className="home-ghost" href="/#demo">Explore the wedding demo</a>
          </div>
          <p className="home-hero-note">{prices.pack ? <>Pay {rupees(prices.pack)} only when you send it · </> : null}No app for guests · UPI accepted</p>
          <p className="home-hero-account">{account.signedIn
            ? <>Welcome back. <a href={account.href}>Open my weddings <span aria-hidden="true">→</span></a></>
            : <>Already planning with us? <a href={account.href}>Sign in</a></>}</p>
          <AppLink />
        </div>
        <HeroCard />
      </div>
    </header>

    <ul className="home-promises" aria-label="Why families choose us">
      <li><strong>{templates.length} designs</strong> from every corner of India</li>
      <li><strong>WhatsApp-ready</strong> link and videos</li>
      <li><strong>One payment</strong>, no subscription</li>
      <li><strong>Private</strong> guest lists, shared only with family</li>
    </ul>

    <section className="home-chapters" aria-labelledby="home-chapters-title">
      <div className="home-section-head home-reveal">
        <p className="home-eyebrow">Everything we do, in the order you’ll need it</p>
        <h2 id="home-chapters-title">Your wedding, in chapters</h2>
      </div>

      <Chapter number="01" kicker="Roka & save the date" title="Tell everyone first, in fifteen seconds"
        link={{ href: '/invitations', label: 'Make a save-the-date' }}
        art={<div className="home-art-pair"><Phone id="celestial-night" label="Save the date · 0:15" video="save-the-date" /><Phone id="marigold-mandap" label="Invite video · 0:30" video="invite" /></div>}>
        <p>Your invitation becomes a short video for WhatsApp and Status: the opening, your names and functions, and a closing card with a QR code to the invitation.</p>
      </Chapter>

      <Chapter number="02" kicker="Invitations" title="An invitation that opens like a celebration"
        link={{ href: '/invitations', label: 'See the designs' }}
        art={<div className="home-chat">
          <p className="home-chat-day">Today</p>
          <div className="home-bubble">
            {thumbnailFor('royal-scroll') && <img src={thumbnailFor('royal-scroll')} alt="" loading="lazy" decoding="async" />}
            <strong>Aarav &amp; Meera · Wedding invitation</strong>
            <small>Sunday, 14 February 2027 · You’re invited. Tap to open.</small>
            <span>shaadiplannerpro.com/i/aarav-meera</span>
          </div>
          <p className="home-bubble-reply">Beautiful! We’ll be there 🙏</p>
        </div>}>
        <p>Guests tap once and step inside: doors swing open, a scroll unrolls, a lamp lights. One link works for everyone and shows a proper preview card in WhatsApp.</p>
      </Chapter>

      <Chapter number="03" kicker="Guests & RSVPs" title="Know who is coming to what"
        link={{ href: '/#demo/guest-list?rsvp=awaiting', label: 'See the guest list demo' }}
        art={<div className="home-panel">
          <p className="home-panel-title">{sampleOverview.name} <span>Demo</span></p>
          <a href="/#demo/guest-list?rsvp=awaiting"><strong>{sampleOverview.awaitingReplies}</strong> {sampleOverview.awaitingReplies === 1 ? 'guest' : 'guests'} awaiting a reply</a>
          <a href="/#demo/transportation"><strong>{sampleOverview.pickupsToConfirm}</strong> {sampleOverview.pickupsToConfirm === 1 ? 'driver' : 'drivers'} to confirm</a>
          <a href="/#demo/functions-events"><strong>{sampleOverview.sangeet.name}</strong> at {sampleOverview.sangeet.venue}</a>
        </div>}>
        <p>Every household gets its own link showing only the functions they’re invited to. Replies land in your guest list, so you know exactly who still needs a call.</p>
      </Chapter>

      <Chapter number="04" kicker="Haldi · Mehendi · Sangeet" title="Every function, on one timeline"
        link={{ href: '/#demo/functions-events', label: 'See the functions demo' }}
        art={<ol className="home-timeline">
          <li style={{ ['--tone' as string]: '#f2b705' }}><time>Fri 10:00</time><span>Haldi</span><small>Courtyard</small></li>
          <li style={{ ['--tone' as string]: '#2f8f4e' }}><time>Fri 16:00</time><span>Mehendi</span><small>Garden lawn</small></li>
          <li style={{ ['--tone' as string]: '#b8326b' }}><time>Fri 19:30</time><span>Sangeet</span><small>Banquet hall</small></li>
          <li style={{ ['--tone' as string]: '#c2410c' }}><time>Sat 20:15</time><span>Pheras</span><small>Mandap</small></li>
        </ol>}>
        <p>Times, venues and maps for each function in one place, shared with the people running them, so the whole family works from the same schedule.</p>
      </Chapter>

      <Chapter number="05" kicker="Travel & rooms" title="Get every family there, and to bed"
        link={{ href: '/#demo/transportation', label: 'See the pickup plan' }}
        art={<div className="home-panel home-travel">
          <p className="home-panel-title">Arrivals · 13 Feb</p>
          <p><span>09:40 · Udaipur airport</span><strong>Sharma family · 4</strong><small>Pickup: Raju, car 2 · Room 204</small></p>
          <p><span>12:15 · City station</span><strong>Iyer family · 3</strong><small>Pickup: Vikram, car 1 · Room 118</small></p>
          <p><span>18:05 · Udaipur airport</span><strong>Kapoor family · 2</strong><small>Driver to confirm</small></p>
        </div>}>
        <p>See who arrives when, who needs a pickup and which room each family has, so no one waits at the airport and no one is left without a room.</p>
      </Chapter>

      <Chapter number="06" kicker="The wedding day" title="Everyone knows their part"
        link={{ href: '/#demo/family-responsibilities', label: 'See family tasks' }}
        art={<ul className="home-tasks">
          <li className="is-done"><span />Varmala flowers collected<small>Priya</small></li>
          <li className="is-done"><span />Baraat band confirmed<small>Rohan mama</small></li>
          <li><span />Shagun envelopes ready<small>Sunita bua</small></li>
          <li><span />Vidaai car decorated<small>Kabir</small></li>
        </ul>}>
        <p>Give each family member clear tasks and a run sheet for the day. See what is done and what still needs doing, without forty phone calls.</p>
      </Chapter>
    </section>

    <Showcase />

    <section className="home-steps home-reveal" aria-labelledby="home-steps-title">
      <div className="home-section-head">
        <p className="home-eyebrow">Ready in an evening</p>
        <h2 id="home-steps-title">From names to WhatsApp in three steps</h2>
      </div>
      <ol>
        <li><span>1</span><h3>Pick a design</h3><p>Browse by region, mood and time of day, and see each one with your own names.</p></li>
        <li><span>2</span><h3>Add your functions</h3><p>Times, venues, family names and a photo if you like. The preview follows every change.</p></li>
        <li><span>3</span><h3>Send it</h3><p>Share one link and the videos on WhatsApp. Update it any time; the link stays the same.</p></li>
      </ol>
    </section>

    <Guides />

    <GetTheApp />

    <Pricing prices={prices} />

    <Faq items={questions} />

    <section className="home-blessing home-reveal">
      <Rangoli className="home-blessing-rangoli" />
      <Kalash className="home-blessing-kalash" />
      <p className="home-blessing-line">May every guest arrive, every ritual begin on time, and every elder bless you with a smile.</p>
      <a className="home-button" href="/invitations">Start with the invitation</a>
    </section>
  </main>
}
