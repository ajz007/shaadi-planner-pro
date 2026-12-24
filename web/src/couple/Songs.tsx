import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { maxSongs } from './model'
import type { CouplePageContent, CoupleSong } from './model'

const firstSongs = 10
// How many of the songs with the most votes get played.
const played = 3
const votes = (count: number) => count === 1 ? '1 vote' : count + ' votes'

export type SongActions = {
  // Each resolves to what went wrong, or to nothing.
  ask: (name: string, title: string) => Promise<string>
  vote: (id: string, on: boolean) => Promise<string>
  remove: (id: string) => Promise<string>
}

function SongForm({ page, ask }: { page: CouplePageContent; ask: SongActions['ask'] }) {
  const [title, setTitle] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setSent(false)
    const problem = await ask(name, title)
    setBusy(false)
    if (problem) return setError(problem)
    setTitle('')
    setSent(true)
  }
  return <form className="couple-wish-form" onSubmit={event => void submit(event)}>
    <label>Ask for a song<input required value={title} maxLength={60} placeholder="Gallan Goodiyaan" onChange={event => { setTitle(event.target.value); setSent(false) }} /></label>
    <label>Your name<input required value={name} maxLength={40} autoComplete="name" placeholder="Meena Masi" onChange={event => setName(event.target.value)} /></label>
    <p>{page.checkWishes && 'The couple reads each request before it goes on the list. '}Your family can ask for {maxSongs} songs.</p>
    {error && <p role="alert">{error}</p>}
    <p role="status">{sent && (page.checkWishes ? 'Sent, with your vote. If it isn’t on the list yet, the couple will read it first.' : 'It’s on the list, with your vote.')}</p>
    <button aria-disabled={busy || undefined}>{busy ? 'Sending…' : 'Add it to the list'}</button>
  </form>
}

// The songs guests have asked for, the ones with the most votes first. Without
// actions, as in the planner's preview, nobody can ask or vote. Once the
// wedding day is over, a family can only remove its own.
export function Songs({ page, songs, actions, over, heading: Heading }: {
  page: CouplePageContent; songs: CoupleSong[]; actions?: SongActions; over: boolean; heading: 'h2' | 'h4'
}) {
  const [shown, setShown] = useState(firstSongs)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState('')
  const busy = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  const pressed = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // A vote can move its song up the list, and the browser drops the keyboard's place when it does.
    if (document.activeElement === document.body) pressed.current?.focus({ preventScroll: true })
    pressed.current = null
  }, [songs])
  async function run(action: Promise<string>) {
    busy.current = true
    setError('')
    setError(await action)
    busy.current = false
  }
  async function remove(id: string) {
    await run(actions!.remove(id))
    setAsking('')
    // The button that was pressed is gone with its song.
    title.current?.focus()
  }
  return <section className="couple-songs"><div className="couple-in">
    <Heading ref={title} tabIndex={-1}>{over ? 'The songs you picked' : 'You’re the DJ'}</Heading>
    {!over && <p>Ask for a song and vote for the ones you’ll dance to. The top three get played.</p>}
    {error && <p role="alert" className="couple-alert">{error}</p>}
    {songs.length === 0 ? !over && <p>{actions ? 'No songs yet. Someone has to go first.' : 'The songs guests ask for go here.'}</p>
      : <ol>{songs.slice(0, shown).map((song, index) => <li key={song.id} className={!song.waiting && song.votes > 0 && index < played ? 'is-top' : undefined}>
        <div><strong>{song.title}</strong><small>Asked for by {song.name}</small>
          {song.waiting && <small>Waiting for the couple to read it. Only your family sees it here.</small>}
          {song.mine && actions && <p className="couple-remove">{asking === song.id
            ? <>Remove this song and its votes? <button type="button" autoFocus onClick={() => { if (!busy.current) void remove(song.id) }}>Remove</button>
              <button type="button" onClick={() => setAsking('')}>Keep it</button></>
            : <button type="button" aria-label={'Remove your song ' + song.title} onClick={() => setAsking(song.id)}>Remove your song</button>}</p>}</div>
        {over ? <span>{votes(song.votes)}</span> : !song.waiting && <button type="button" disabled={!actions} aria-pressed={!!song.voted} aria-label={'Vote for ' + song.title + ', ' + votes(song.votes)}
          onClick={event => {
            if (busy.current) return
            pressed.current = event.currentTarget
            void run(actions!.vote(song.id, !song.voted))
          }}><span aria-hidden="true">▲</span> {song.votes}</button>}
      </li>)}</ol>}
    {songs.length > shown && <button type="button" className="couple-button" onClick={() => setShown(count => count + 20)}>Show more songs</button>}
    {actions && !over && <SongForm page={page} ask={actions.ask} />}
  </div></section>
}
