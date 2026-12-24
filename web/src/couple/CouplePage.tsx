import { useEffect, useId, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { PlannedBy } from '../AgencyBrand'
import type { AgencyBrand } from '../AgencyBrand'
import { useFonts } from '../invitation/effects'
import { Portrait, Truck } from './art'
import { Contest } from './Contest'
import { Functions } from './Functions'
import type { CoupleFunction } from './Functions'
import { blowHorn } from './horn'
import { Quiz } from './Quiz'
import { coupleRequest } from './request'
import { Shoes } from './Shoes'
import { Songs } from './Songs'
import { Wall } from './Wall'
import { defaultHeadline, defaultWelcome, inOrder, publicWelcome } from './model'
import type { CoupleContest, CouplePageContent, CouplePerson, CoupleScore, CoupleSide, CoupleSong, CoupleWish, GuestQuestion } from './model'
import './couple.css'

const fonts = 'https://fonts.googleapis.com/css2?family=Modak&family=Baloo+2:wght@500;700;800&family=Kalam:wght@700&display=swap'
const longDate = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

// Whole days from today, where the wedding is, to its date.
function daysLeft(date: string, zone: string) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return Math.round((Date.parse(date) - Date.parse(today)) / 864e5)
}
const countdown = (days: number) => days > 1 ? days + ' days to go!' : days === 1 ? 'It’s tomorrow!' : days === 0 ? 'It’s today!' : 'They did it!'

function Biodata({ person, heading: Heading }: { person: CouplePerson; heading: 'h3' | 'h4' }) {
  return <article className="couple-card">
    <header><Portrait person={person} /><div><Heading>{person.name}</Heading>{person.city && <p>{person.city}</p>}</div></header>
    {person.facts.length > 0 && <dl>{person.facts.map((fact, index) => <div key={index}>
      {fact.label && <dt>{fact.label}</dt>}
      {fact.said && <dd><s>{fact.said}</s></dd>}
      <dd className="couple-truth">{fact.truth}</dd>
    </div>)}</dl>}
  </article>
}

// preview is the couple's own view while they write: its headings sit below
// the planner page's. contest, quiz, wall, songs, functions and
// reply are what a guest finds there. onFindShoes saves that a family found the shoes.
export function CouplePageView({ page, date, timeZone, contest, quiz, wall, songs, functions, reply, onFindShoes, preview }: {
  page: CouplePageContent; date: string; timeZone: string; contest?: ReactNode; quiz?: ReactNode; wall?: ReactNode; songs?: ReactNode; functions?: ReactNode; reply?: ReactNode; onFindShoes?: () => Promise<string>; preview?: boolean
}) {
  useFonts(fonts)
  const id = useId()
  const [honking, setHonking] = useState(0)
  const people = inOrder(page)
  const [first, second] = people.map(person => person.name.trim() || 'Name')
  const [, month, day] = date.split('-')
  const plate = [...first][0].toUpperCase() + [...second][0].toUpperCase() + ' ' + day + ' ' + month
  const Title = preview ? 'h3' : 'h1', Section = preview ? 'h4' : 'h2'
  // Lines still being written, without the honest version, wait until it is there.
  const written = people.map(person => ({ ...person, name: person.name.trim() || 'Name', facts: person.facts.filter(fact => fact.truth.trim()) }))
  const honk = (event: MouseEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    // A press from the keyboard has no position, so the flowers start from the button.
    blowHorn(event.clientX || box.x + box.width / 2, event.clientY || box.y)
    setHonking(count => count + 1)
  }
  return <div className="couple-page">
    <section className="couple-hero"><div className="couple-rays" /><div className="couple-road" /><div className="couple-in">
      {/* The key restarts the shake on every press. */}
      <div key={honking} className={'couple-truck' + (honking ? ' is-honking' : '')} onClick={honk}>
        <Truck people={people} names={first + ' weds ' + second} plate={plate} id={id} /></div>
      <div className="couple-say">
        <Title>{page.headline.trim() || defaultHeadline}</Title>
        <p>{longDate.format(new Date(date + 'T00:00:00Z'))}{page.place.trim() && ', ' + page.place.trim()}. <strong>{countdown(daysLeft(date, timeZone))}</strong></p>
        <p className="couple-welcome">{page.welcome.trim() || defaultWelcome}</p>
        <button type="button" className="couple-horn" onClick={honk}>Horn OK please!</button>
      </div>
    </div></section>
    {contest}
    <section className="couple-bio"><div className="couple-in">
      <Section>{written.some(person => person.facts.some(fact => fact.said)) ? 'The biodata, corrected' : 'Meet the two of us'}</Section>
      <div className="couple-pair">{written.map((person, index) => <Biodata key={index} person={person} heading={preview ? 'h4' : 'h3'} />)}</div>
    </div></section>
    {quiz}
    {page.shoes && <Shoes bride={page.bride.name.trim() || 'The bride'} groom={page.groom.name.trim() || 'the groom'} onFind={onFindShoes} heading={Section} />}
    {wall}
    {songs}
    {functions}
    {reply && <section className="couple-reply"><div className="couple-in">{reply}</div></section>}
  </div>
}

type GuestCouplePage = { page: CouplePageContent; date: string; timeZone: string; contest?: CoupleContest; wishes?: CoupleWish[]; songs?: CoupleSong[]; quiz?: GuestQuestion[]; functions?: CoupleFunction[]; agency?: AgencyBrand }

// Loads the page, and names the browser tab after the couple.
function useCouplePage<T extends { page: CouplePageContent }>(path: string, token: string, missing: string) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch(path, { credentials: 'omit', signal: controller.signal,
      ...(token && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }) })
      .then(response => {
        if (response.status === 404) throw new Error(missing)
        if (!response.ok) throw new Error('This page can’t be opened right now. Try again in a minute.')
        return response.json() as Promise<T>
      })
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(error => { if (!controller.signal.aborted) setError(error instanceof TypeError ? 'Could not open the page. Check your connection and try again.' : error.message) })
    return () => controller.abort()
  }, [path, token, missing, attempt])
  const names = data && inOrder(data.page).map(person => person.name).join(' weds ')
  useEffect(() => {
    if (!names) return
    const title = document.title
    document.title = names
    return () => { document.title = title }
  }, [names])
  return { data, setData, error, retry: () => { setError(''); setAttempt(count => count + 1) } }
}

function Waiting({ error, retry, children }: { error: string; retry: () => void; children?: ReactNode }) {
  return <main className="couple-waiting">
    <h1>The couple’s page</h1>
    {error ? <><p role="alert">{error}</p><p><button type="button" onClick={retry}>Try again</button></p>{children}</> : <p role="status">Bringing the truck around…</p>}
  </main>
}

type SharedCouplePage = { page: CouplePageContent; date: string; timeZone: string; score?: CoupleScore; agency?: AgencyBrand }

// What anyone sees at /c/{slug}, the couple's public link: no wishes, no songs, no quiz, and nothing to fill in.
export function PublicCouplePage({ slug }: { slug: string }) {
  const { data, error, retry } = useCouplePage<SharedCouplePage>('/api/public-couple-page/' + slug, '', 'This link is unavailable. Ask the couple for a new one.')
  if (!data) return <Waiting error={error} retry={retry} />
  const over = daysLeft(data.date, data.timeZone) < 0
  return <main>
    <CouplePageView page={{ ...data.page, welcome: data.page.welcome.trim() || publicWelcome }} date={data.date} timeZone={data.timeZone}
      contest={data.score && <Contest page={data.page} contest={data.score} visitor over={over} heading="h2" />}
      reply={!over && <><h2>Are you invited?</h2>
        <p>Your family has its own link from the couple. Open that one to reply{data.page.wishes && ' and to leave them a wish'}.</p></>} />
    <PlannedBy brand={data.agency} />
  </main>
}

// What guests see at /couple, with their household's own RSVP link token.
export function LiveCouplePage({ token }: { token: string }) {
  const { data, setData, error, retry } = useCouplePage<GuestCouplePage>('/api/guest-couple-page', token, 'This page isn’t available right now. Your invitation may still open.')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  // Sends one change, shows the page as it is after it, and says what went wrong, if anything did.
  async function send(path: string, body: object, read: (reply: unknown) => Partial<GuestCouplePage>) {
    const result = await coupleRequest(token, path, body)
    if (result.problem !== undefined) return result.problem
    const update = read(result.reply)
    setData(data => data && { ...data, ...update })
    return ''
  }
  async function join(side: CoupleSide) {
    setJoining(true)
    setJoinError('')
    setJoinError(await send('guest-couple-side', { side }, contest => ({ contest: contest as CoupleContest })))
    setJoining(false)
  }
  const wall = (reply: unknown) => reply as Pick<GuestCouplePage, 'wishes' | 'contest'>
  const actions = {
    post: (name: string, message: string) => send('guest-couple-wish', { name, message }, wall),
    remove: (id: string) => send('guest-couple-wish/remove', { id }, wall),
    react: (id: string, emoji: string, on: boolean) => send('guest-couple-reaction', { id, emoji, on }, wall),
  }
  const list = (reply: unknown) => reply as Pick<GuestCouplePage, 'songs' | 'contest'>
  const songActions = {
    ask: (name: string, title: string) => send('guest-couple-song', { name, title }, list),
    vote: (id: string, on: boolean) => send('guest-couple-song/vote', { id, on }, list),
    remove: (id: string) => send('guest-couple-song/remove', { id }, list),
  }
  const findShoes = () => send('guest-couple-shoes', {}, contest => ({ contest: contest as CoupleContest }))
  const answer = (id: string, choice: number) => send('guest-couple-answer', { id, choice }, reply => reply as Pick<GuestCouplePage, 'quiz' | 'contest'>)
  if (!data) return <Waiting error={error} retry={retry}><p><a href={'/rsvp#' + token}>Open your invitation</a></p></Waiting>
  const invitation = <a className="couple-button" href={'/rsvp#' + token}>Open your invitation</a>
  const over = daysLeft(data.date, data.timeZone) < 0
  return <main>
    <CouplePageView page={data.page} date={data.date} timeZone={data.timeZone}
      contest={data.contest && <Contest page={data.page} contest={data.contest} questions={data.quiz?.length ?? 0} over={over} busy={joining} error={joinError} heading="h2"
        onJoin={side => void join(side)} reply={<a className="couple-button" href={'/rsvp#' + token}>Reply now</a>} />}
      quiz={data.quiz && <Quiz questions={data.quiz} answer={answer} heading="h2" />}
      onFindShoes={data.contest && !data.contest.found ? findShoes : undefined}
      wall={data.page.wishes && <Wall page={data.page} wishes={data.wishes ?? []} heading="h2" actions={actions} />}
      songs={data.page.songs && <Songs page={data.page} songs={data.songs ?? []} over={over} heading="h2" actions={songActions} />}
      functions={data.functions && <Functions functions={data.functions} timeZone={data.timeZone} heading="h2" />}
      reply={<><h2>{over ? 'Thank you for coming' : 'So, are you coming?'}</h2>
        <p>{data.functions ? 'Your invitation is where you reply for each person and function.' : 'Your invitation has the functions, times and places for your family.'}</p>{invitation}</>} />
    <PlannedBy brand={data.agency} />
  </main>
}
