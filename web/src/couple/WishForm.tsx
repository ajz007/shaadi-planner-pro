import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

// The form for one wish, on the couple's page and after an RSVP. post resolves
// to what went wrong, or to nothing. children goes above the button.
export function WishForm({ post, send, done = '', name: firstName = '', children }: {
  post: (name: string, message: string) => Promise<string>; send: string; done?: string; name?: string; children?: ReactNode
}) {
  const [name, setName] = useState(firstName)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setSent(false)
    const problem = await post(name, message)
    setBusy(false)
    if (problem) return setError(problem)
    setMessage('')
    setSent(true)
  }
  return <form className="couple-wish-form" onSubmit={event => void submit(event)}>
    <label>Your name<input required value={name} maxLength={40} autoComplete="name" placeholder="Meena Masi" onChange={event => setName(event.target.value)} /></label>
    <label>Your wish<textarea required rows={3} value={message} maxLength={300} placeholder="A blessing, a joke or a warning"
      onChange={event => { setMessage(event.target.value); setSent(false) }} /></label>
    {children}
    {error && <p role="alert">{error}</p>}
    <p role="status">{sent && done}</p>
    <button aria-disabled={busy || undefined}>{busy ? 'Sending…' : send}</button>
  </form>
}
