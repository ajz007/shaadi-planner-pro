import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { coupleEmojis, coupleSides } from './model'
import type { CouplePageContent, CoupleWish } from './model'

const firstWishes = 12
// The most wishes the server sends: coupleWall in internal/workspace/workspace_couple_wishes.go.
const mostWishes = 200
const emojiNames: Record<string, string> = { '❤️': 'Love', '😂': 'Funny', '👏': 'Clap', '🔥': 'Fire' }

export type WallActions = {
  // Each resolves to what went wrong, or to nothing.
  post: (name: string, message: string) => Promise<string>
  remove: (id: string) => Promise<string>
  react: (id: string, emoji: string, on: boolean) => Promise<string>
}

function WishForm({ page, post }: { page: CouplePageContent; post: WallActions['post'] }) {
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setDone('')
    const problem = await post(name, message)
    setBusy(false)
    if (problem) return setError(problem)
    setMessage('')
    setDone(page.checkWishes ? 'Sent! It goes on the wall once the couple has read it.' : 'It’s on the wall!')
  }
  return <form className="couple-wish-form" onSubmit={event => void submit(event)}>
    <label>Your name<input required value={name} maxLength={40} autoComplete="name" placeholder="Meena Masi" onChange={event => setName(event.target.value)} /></label>
    <label>Your wish<textarea required rows={3} value={message} maxLength={300} placeholder="A blessing, a joke or a warning"
      onChange={event => { setMessage(event.target.value); setDone('') }} /></label>
    {page.checkWishes && <p>The couple reads each wish before it goes on the wall.</p>}
    {error && <p role="alert">{error}</p>}
    <p role="status">{done}</p>
    <button aria-disabled={busy || undefined}>{busy ? 'Sending…' : 'Put it on the wall'}</button>
  </form>
}

// The wishes guests have written. Without actions, as in the planner's
// preview, nobody can write or react.
export function Wall({ page, wishes, actions, heading: Heading }: {
  page: CouplePageContent; wishes: CoupleWish[]; actions?: WallActions; heading: 'h2' | 'h4'
}) {
  const [shown, setShown] = useState(firstWishes)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState('')
  const busy = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  async function run(action: Promise<string>) {
    busy.current = true
    setError('')
    setError(await action)
    busy.current = false
  }
  async function remove(id: string) {
    await run(actions!.remove(id))
    setAsking('')
    // The button that was pressed is gone with its wish.
    title.current?.focus()
  }
  const [first, second] = coupleSides(page).map(side => page[side].name.trim() || 'Name')
  return <section className="couple-wall"><div className="couple-in">
    <Heading ref={title} tabIndex={-1}>Wishes for {first} and {second}</Heading>
    {actions ? <WishForm page={page} post={actions.post} /> : <p>Guests write their wishes here.</p>}
    {error && <p role="alert" className="couple-alert">{error}</p>}
    {wishes.length === 0 ? actions && <p>The wall is empty. Be the first to write on it.</p>
      : <ul className="couple-wishes">{wishes.slice(0, shown).map(wish => <li key={wish.id}>
        <p className="couple-wish">{wish.message}</p>
        <p className="couple-by">{wish.name}{page.contest && wish.side && <span>, Team {page[wish.side].name}</span>}</p>
        {wish.waiting ? <p className="couple-by">Waiting for the couple to read it. Only your family sees it here.</p>
          : <div className="couple-reactions" role="group" aria-label={'Reactions to the wish from ' + wish.name}>{coupleEmojis.map(emoji => {
            const count = wish.reactions[emoji] ?? 0, mine = wish.reacted.includes(emoji)
            return <button key={emoji} type="button" disabled={!actions} aria-pressed={mine} aria-label={emojiNames[emoji] + ', ' + count}
              onClick={() => { if (!busy.current) void run(actions!.react(wish.id, emoji, !mine)) }}><span aria-hidden="true">{emoji}</span>{count > 0 && count}</button>
          })}</div>}
        {wish.mine && actions && (asking === wish.id
          ? <p className="couple-remove">Remove this wish? <button type="button" autoFocus onClick={() => { if (!busy.current) void remove(wish.id) }}>Remove</button>
            <button type="button" onClick={() => setAsking('')}>Keep it</button></p>
          : <p className="couple-remove"><button type="button" onClick={() => setAsking(wish.id)}>Remove your wish</button></p>)}
      </li>)}</ul>}
    {wishes.length > shown && <button type="button" className="couple-button" onClick={() => setShown(count => count + 24)}>Show more wishes</button>}
    {wishes.length >= mostWishes && shown >= wishes.length && <p>These are the newest {mostWishes} wishes.</p>}
  </div></section>
}
