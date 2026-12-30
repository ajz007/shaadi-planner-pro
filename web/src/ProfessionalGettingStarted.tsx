import { useEffect } from 'react'
import '@fontsource/marcellus/400.css'
import '@fontsource/mukta/400.css'
import '@fontsource/mukta/600.css'
import '@fontsource/mukta/700.css'
import { ProfessionalPublicCTA, measureProfessional, supportEmail, useProfessionalPublic } from './ProfessionalPublicActions'
import { SiteNav } from './SiteNav'
import { PlannerVideoLink, plannerVideos } from './PlannerVideoLink'
import type { PlannerVideo } from './PlannerVideoLink'
import { WhatsAppLink, whatsAppDisplay } from './WhatsAppLink'
import './professional-planner.css'
import './professional-public.css'
import './getting-started.css'

const demo = '/for-wedding-planners/demo'
const wedding = demo + '#owner/aarav-meera/'

type Step = {
  title: string
  detail: string
  video?: PlannerVideo
  // Where this step starts in the how-to, in seconds. Used until the step's own video is up.
  from?: number
  link?: { href: string; label: string }
}
// The steps name the buttons in ProfessionalWorkspace.tsx, ProfessionalProjects.tsx and the wedding's own pages.
const parts: { title: string; note?: string; steps: Step[] }[] = [
  { title: 'Open your account', steps: [
    { title: 'Request your free wedding', video: 'request',
      detail: 'Open this page in Chrome or Safari and tap “Start free”. Sign in with Google, then give your business name and how many weddings you do in a year. We check each request and contact you.' },
    { title: 'Create your organization', from: 24, link: { href: '/#professional', label: 'Open your agency' },
      detail: 'Once you’re approved, sign in again with the same Google account and tap “Create organization”. Your free wedding is added.' },
    { title: 'Put the app on your phone', video: 'app', link: { href: '/', label: 'Go to the home page' },
      detail: 'It isn’t in the Play Store or App Store. Open our home page in Chrome or Safari, scroll down to “Get the app” and follow the steps for your phone.' },
  ] },
  { title: 'Set up your first wedding', steps: [
    { title: 'Create the wedding', from: 34, link: { href: '/#professional', label: 'Open your agency' },
      detail: 'Tap “New wedding”. Enter the couple’s names and the wedding date, tick the box to use your free credit, then tap “Create wedding”.' },
    { title: 'Bring in the guest list', video: 'excel', from: 48, link: { href: wedding + 'guest-list', label: 'See a sample guest list' },
      detail: 'Open Guest List. Add guests one by one, or choose “Import guests” from the menu to use your Excel or CSV file. You check every row before it’s added.' },
    { title: 'Add the functions', video: 'clash', from: 88, link: { href: wedding + 'schedule-board', label: 'See a sample schedule' },
      detail: 'Open Functions & Events and add the haldi, sangeet, wedding and so on, with times and the people needed. The Schedule Board shows when one person is needed in two places.' },
    { title: 'Invite your team', video: 'staff', from: 71, link: { href: demo + '#staff', label: 'See what staff see' },
      detail: 'In your agency, open Team and add each person’s Google email. Send them the invitation on WhatsApp. After they accept, assign them to a wedding in Projects. Working alone? Skip this.' },
    { title: 'Give out the tasks', video: 'late', from: 107, link: { href: demo + '#owner', label: 'See a sample dashboard' },
      detail: 'Open Tasks in the wedding. Give each task a person and a due date. Late tasks from all your weddings show on your agency dashboard.' },
  ] },
  { title: 'Run the wedding', note: 'Do these in any order, when you need them.', steps: [
    { title: 'Collect RSVPs', video: 'rsvp', link: { href: wedding + 'guest-list', label: 'See who has replied' },
      detail: 'Open RSVP, create a link for each family and send the links on WhatsApp. Families reply without signing in, and the count updates.' },
    { title: 'Plan rooms and pickups', video: 'rooms', link: { href: wedding + 'accommodation', label: 'See sample rooms' },
      detail: 'Accommodation gives each family a room. Transportation lists who needs a pickup, and you add the car and driver.' },
    { title: 'Track vendors and payments', video: 'vendors', link: { href: wedding + 'vendor-payments', label: 'See sample payments' },
      detail: 'Open Vendors. Add each contract, record what you’ve paid, and send the vendor a call sheet for the day. The call sheet shows no prices.' },
    { title: 'Share progress with your client', video: 'client', from: 121, link: { href: demo + '#client', label: 'See what clients see' },
      detail: 'In your agency, open Clients. Choose what to show, tap “Publish portal”, then invite your client’s Google email and send them the link.' },
    { title: 'Reuse the plan for your next client', video: 'template', link: { href: demo + '#owner', label: 'Look around the sample agency' },
      detail: 'In your agency, open Templates and save a wedding you’ve planned. The next one starts with its functions and tasks, with dates worked out from the new wedding day.' },
  ] },
]

const videoFor = ({ video, from }: Step) =>
  (video && plannerVideos[video]) || (from === undefined ? '' : plannerVideos.howTo + '?t=' + from)

export function ProfessionalGettingStarted() {
  const session = useProfessionalPublic()
  useEffect(() => { document.title = 'Getting Started for Wedding Planners | Shaadi Planner Pro' }, [])
  const askForHelp = {
    message: 'Hi, I’m a wedding planner and I need help getting started with Shaadi Planner Pro.',
    onClick: () => measureProfessional('planner_whatsapp_click', 'getting_started'),
  }
  let number = 0
  return <main className="public-shell professional-landing getting-started">
    <SiteNav planner />
    <section className="professional-public-heading">
      <a href="/for-wedding-planners">← For wedding planners</a>
      <h1>Get started, step by step</h1>
      <p>From your first sign-in to sharing progress with your client. You can stop after any step and come back later.</p>
      <div className="public-actions">
        <ProfessionalPublicCTA session={session} placement="getting_started" />
        <PlannerVideoLink className="public-sample-link" />
      </div>
    </section>
    {parts.map(part => {
      const start = number + 1
      number += part.steps.length
      return <section className="professional-section" key={part.title} aria-label={part.title}>
        <h2>{part.title}</h2>
        {part.note && <p className="getting-started-note">{part.note}</p>}
        <ol className="getting-started-steps" start={start} style={{ counterReset: 'step ' + (start - 1) }}>
          {part.steps.map(step => {
            const video = videoFor(step)
            return <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.detail}</p>
              {(video || step.link) && <div>
                {video && <a className="getting-started-video" href={video} target="_blank" rel="noreferrer" aria-label={'Watch: ' + step.title}
                  onClick={() => measureProfessional('planner_video_click', step.title)}><span aria-hidden="true">▶</span> Watch</a>}
                {step.link && <a href={step.link.href}>{step.link.label}</a>}
              </div>}
            </li>
          })}
        </ol>
      </section>
    })}
    <section className="professional-section professional-contact" aria-labelledby="getting-started-help">
      <div>
        <h2 id="getting-started-help">Stuck on a step?</h2>
        <p>Message us on WhatsApp at {whatsAppDisplay}, or email <a href={'mailto:' + supportEmail}>{supportEmail}</a>.</p>
      </div>
      <WhatsAppLink className="professional-whatsapp" {...askForHelp}>Get help on WhatsApp</WhatsAppLink>
    </section>
  </main>
}
