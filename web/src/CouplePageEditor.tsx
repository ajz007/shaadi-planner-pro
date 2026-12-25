import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Contest } from './couple/Contest'
import { CouplePageView } from './couple/CouplePage'
import { defaultForfeit, defaultHeadline, defaultWelcome, inOrder, looks, maxFacts, skins, starterPage } from './couple/model'
import type { CoupleFact, CouplePageContent, CouplePerson, CoupleScore } from './couple/model'
import { Functions } from './couple/Functions'
import { Quiz } from './couple/Quiz'
import { Songs } from './couple/Songs'
import { Wall } from './couple/Wall'
import { CoupleFunctionFields } from './CoupleFunctionFields'
import { CoupleQuizFields } from './CoupleQuizFields'
import { CouplePublicLink } from './CouplePublicLink'
import type { CoupleShare } from './CouplePublicLink'
import { CoupleSongs } from './CoupleSongs'
import { CoupleWishes } from './CoupleWishes'
import { firstName } from './invitation/names'
import type { InvitationContent } from './invitation/model'
import { ErrorNotice, HintNotice, LoadingNotice, SavedNotice } from './Notices'
import type { Plan } from './Workspace'
import { useWorkspaceData } from './WorkspaceData'
import './couple-editor.css'
import { Icon } from './Icons'

type Settings = { page?: CouplePageContent; enabled: boolean; revision: number; score: CoupleScore; share: CoupleShare }
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'

// What an answer could look like. These are only shown inside empty boxes and are never saved.
const examples: Record<string, [string, string]> = {
  Job: ['Sound engineer in films', 'Gets paid to say “one more take”.'],
  Hobbies: ['Reading and classical music', 'Buying books. Then buying more books.'],
  Cooking: ['Knows all traditional dishes', 'Knows all traditional restaurants.'],
  'Looking for': ['Someone from a good family', 'Someone who shares the last modak.'],
}
const otherExample: [string, string] = ['Calm and responsible', 'Calm until someone touches the aux cable.']

function PersonFields({ side, person, onChange }: { side: 'Bride' | 'Groom'; person: CouplePerson; onChange: (person: CouplePerson) => void }) {
  const setFact = (index: number, change: Partial<CoupleFact>) =>
    onChange({ ...person, facts: person.facts.map((fact, at) => at === index ? { ...fact, ...change } : fact) })
  return <section className="focus-card couple-editor-person">
    <h2>{side}</h2>
    <div className="focus-form-grid">
      <label className="focus-field">First name<input value={person.name} maxLength={30} onChange={event => onChange({ ...person, name: event.target.value })} /></label>
      <label className="focus-field">City<input value={person.city} maxLength={60} onChange={event => onChange({ ...person, city: event.target.value })} /></label>
      <label className="focus-field">Drawn with<select value={person.look} onChange={event => onChange({ ...person, look: event.target.value as CouplePerson['look'] })}>
        {looks.map(look => <option key={look.value} value={look.value}>{look.label}</option>)}</select></label>
      <label className="focus-field">Skin tone<select value={person.skin} onChange={event => onChange({ ...person, skin: Number(event.target.value) })}>
        {skins.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}</select></label>
    </div>
    <h3>The biodata</h3>
    <p className="focus-note">Guests see what your parents would write, crossed out, with the honest version below it. Lines without an honest version are left out.</p>
    {person.facts.map((fact, index) => {
      const [said, truth] = examples[fact.label] ?? otherExample
      const name = side + ' line ' + (index + 1)
      return <fieldset className="couple-editor-fact" key={index}>
        <legend className="focus-sr-only">{name}</legend>
        <label className="focus-field">About<input value={fact.label} maxLength={30} onChange={event => setFact(index, { label: event.target.value })} /></label>
        <label className="focus-field">What your parents would write<input value={fact.said} maxLength={100} placeholder={said} onChange={event => setFact(index, { said: event.target.value })} /></label>
        <label className="focus-field">The honest version<textarea rows={2} value={fact.truth} maxLength={160} placeholder={truth}
          onChange={event => setFact(index, { truth: event.target.value.replace(/\n/g, ' ') })} /></label>
        <button type="button" className="focus-secondary" aria-label={'Remove ' + name.toLowerCase()}
          onClick={() => onChange({ ...person, facts: person.facts.filter((_, at) => at !== index) })}>Remove line</button>
      </fieldset>
    })}
    {person.facts.length < maxFacts && <button type="button" className="focus-secondary"
      onClick={() => onChange({ ...person, facts: [...person.facts, { label: '', said: '', truth: '' }] })}>Add a line</button>}
  </section>
}

export function CouplePageEditor({ wedding, functions, rsvpHref }: { wedding: Plan['wedding']; functions: Plan['functions']; rsvpHref: string }) {
  const { request } = useWorkspaceData()
  const path = '/weddings/' + wedding.id
  const [page, setPage] = useState<CouplePageContent>()
  const [enabled, setEnabled] = useState(false)
  // What guests have now, which the tick box may be about to change.
  const [live, setLive] = useState(false)
  const [revision, setRevision] = useState(0)
  const [score, setScore] = useState<CoupleScore>()
  const [share, setShare] = useState<CoupleShare>({ enabled: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const settings = await request<Settings>(path + '/couple-page', undefined, controller.signal)
      let first = settings.page
      if (!first) {
        first = starterPage(wedding.name)
        // The invitation knows who is the bride and who is the groom, if it was written.
        const invitation = await request<{ content?: InvitationContent }>(path + '/guest-rsvp/invitation', undefined, controller.signal).catch(() => undefined)
        const [bride, groom] = [invitation?.content?.bride, invitation?.content?.groom].map(person => person ? firstName(person).slice(0, 30) : '')
        if (bride && groom) first = { ...first, bride: { ...first.bride, name: bride }, groom: { ...first.groom, name: groom }, brideFirst: !!invitation?.content?.brideFirst }
      }
      if (controller.signal.aborted) return
      setPage(first)
      setEnabled(settings.enabled)
      setLive(settings.enabled)
      setRevision(settings.revision)
      setScore(settings.score)
      setShare(settings.share)
    }
    load().catch(error => { if (!controller.signal.aborted) setError(errorText(error)) })
    return () => controller.abort()
  }, [path, request, wedding.name, attempt])

  if (!page || !score) return error ? <ErrorNotice onRetry={() => { setError(''); setAttempt(count => count + 1) }}>{error}</ErrorNotice>
    : <LoadingNotice>Opening the couple’s page…</LoadingNotice>

  const change = (update: Partial<CouplePageContent>) => { setPage({ ...page, ...update }); setSaved('') }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!page) return
    setBusy(true)
    setError('')
    setSaved('')
    try {
      const result = await request<{ revision: number }>(path + '/couple-page', { page, enabled, revision })
      setRevision(result.revision)
      setLive(enabled)
      setSaved(enabled ? 'Saved. Guests can open the page from their RSVP link' + (share.url && share.enabled ? ' or your public link.' : '. For one link anyone can open, create the public link at the top.') : 'Saved. Guests can’t see the page yet.')
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  // As a family sees the quiz before answering.
  const preview = (page.quiz ?? []).map(({ id, question, options }) => ({ id, question: question.trim() || 'Your question', options: options.map((option, index) => option.trim() || 'Answer ' + (index + 1)) }))
  return <div className="couple-editor">
    <div>
      <CouplePublicLink path={path + '/couple-page/share'} share={share} live={live} names={inOrder(page).map(person => person.name.trim()).join(' weds ')} rsvpHref={rsvpHref} onChange={setShare} />
      <CoupleWishes path={path + '/couple-page/wishes'} />
      <CoupleSongs path={path + '/couple-page/songs'} />
      <form onSubmit={event => void save(event)}>
        <p>A playful page about the two of you, painted like the back of a truck. Families open it from the RSVP link they already have. Your public link shows it to everyone else.</p>
        <fieldset className="workspace-fields" disabled={busy}>
          {revision === 0 && <HintNotice>We filled in the names from your wedding. Check who is the bride and who is the groom.</HintNotice>}
          <PersonFields side="Bride" person={page.bride} onChange={bride => change({ bride })} />
          <PersonFields side="Groom" person={page.groom} onChange={groom => change({ groom })} />
          <section className="focus-card">
            <h2>On the truck</h2>
            <label className="focus-field">Whose name comes first?<select value={page.brideFirst ? 'bride' : 'groom'} onChange={event => change({ brideFirst: event.target.value === 'bride' })}>
              <option value="bride">Bride’s name</option><option value="groom">Groom’s name</option></select></label>
            <label className="focus-field">Headline<input value={page.headline} maxLength={80} placeholder={defaultHeadline} onChange={event => change({ headline: event.target.value })} /></label>
            <label className="focus-field">City or place<input value={page.place} maxLength={80} placeholder="Nashik" onChange={event => change({ place: event.target.value })} />
              <small>Just the city. The venue stays in the invitation.</small></label>
            <label className="focus-field">Welcome line<textarea rows={2} value={page.welcome} maxLength={240} placeholder={defaultWelcome} onChange={event => change({ welcome: event.target.value })} /></label>
          </section>
          <section className="focus-card">
            <h2>Bride’s side vs groom’s side</h2>
            <label className="focus-field focus-check"><span><input type="checkbox" checked={page.contest} onChange={event => change({ contest: event.target.checked })} /> Let families pick a side</span></label>
            <p className="focus-note">Each family joins one side and earns its points once: 10 for joining, 20 for replying to the invitation, 15 for a first wish, 5 for each quiz answer, 10 for finding the shoes and 5 for voting for a song. The score is the average for each family.</p>
            {page.contest && <label className="focus-field">The losing side…<input value={page.forfeit} maxLength={120} placeholder={defaultForfeit} onChange={event => change({ forfeit: event.target.value })} />
              <small>Finish the sentence. Guests see it above the score.</small></label>}
          </section>
          <CoupleQuizFields quiz={page.quiz ?? []} onChange={quiz => change({ quiz })} />
          <section className="focus-card">
            <h2>Joota chupai</h2>
            <label className="focus-field focus-check"><span><input type="checkbox" checked={!!page.shoes} onChange={event => change({ shoes: event.target.checked })} /> Let guests look for the groom’s shoes</span></label>
            <p className="focus-note">The bride’s side has hidden them in one of six places, and guests get three tries. Anyone can play, also from your public link. Only invited families earn points.</p>
          </section>
          <section className="focus-card">
            <h2>Wishes</h2>
            <label className="focus-field focus-check"><span><input type="checkbox" checked={page.wishes} onChange={event => change({ wishes: event.target.checked })} /> Let guests write wishes and react to them</span></label>
            <p className="focus-note">Once guests write, their wishes appear at the top of this page. You can hide any of them, and each family can write up to 10.</p>
          </section>
          <section className="focus-card">
            <h2>Songs</h2>
            <label className="focus-field focus-check"><span><input type="checkbox" checked={!!page.songs} onChange={event => change({ songs: event.target.checked })} /> Let guests ask for songs and vote</span></label>
            <p className="focus-note">Guests are told that the top three get played. Each family can ask for 3 songs and vote until the wedding day is over. The list appears at the top of this page, and you can hide any song. Your public link leaves songs out.</p>
          </section>
          {(page.wishes || page.songs) && <section className="focus-card">
            <h2>Check first</h2>
            <label className="focus-field focus-check"><span><input type="checkbox" checked={page.checkWishes} onChange={event => change({ checkWishes: event.target.checked })} /> Check each wish and song before other guests see it</span></label>
          </section>}
          <CoupleFunctionFields page={page} functions={functions} timeZone={wedding.timeZone} onChange={change} />
          <section className="focus-card focus-compose">
            <h2>{live ? 'Guests can see this page' : 'Guests can’t see this page yet'}</h2>
            <label className="focus-field focus-check"><span><input type="checkbox" checked={enabled} onChange={event => { setEnabled(event.target.checked); setSaved('') }} /> Show the page to guests</span></label>
            <p className="focus-note">When it’s on, a “Meet the couple” link appears where families reply on <a href={rsvpHref}>every RSVP link</a>, including links you have already sent.</p>
            <ErrorNotice>{error}</ErrorNotice>
            <SavedNotice>{saved}</SavedNotice>
            <button><Icon name="check" />{busy ? 'Saving…' : 'Save'}</button>
          </section>
        </fieldset>
      </form>
    </div>
    <section className="couple-editor-preview" aria-label="Preview">
      <h2>What guests will see</h2>
      <div tabIndex={0} role="region" aria-label="Page preview, scrollable"><CouplePageView page={page} date={wedding.date} timeZone={wedding.timeZone} preview
        contest={page.contest && <Contest page={page} contest={{ ...score, replied: false, wished: false, answered: 0, found: false, voted: false }} questions={preview.length} over={false} heading="h4" />}
        quiz={preview.length > 0 && <Quiz questions={preview} heading="h4" />}
        wall={page.wishes && <Wall page={page} wishes={[]} heading="h4" />}
        songs={page.songs && <Songs page={page} songs={[]} over={false} heading="h4" />}
        functions={page.functions && functions.length > 0 && <Functions functions={functions.map(fn => ({ name: fn.name, startsAt: fn.startsAt, venue: fn.venue, mapUrl: '', wear: page.wear?.[fn.id]?.trim() ?? '' }))}
          timeZone={wedding.timeZone} heading="h4" />} /></div>
    </section>
  </div>
}
