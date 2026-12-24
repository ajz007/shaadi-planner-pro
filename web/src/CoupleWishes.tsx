import { useEffect, useState } from 'react'
import { ErrorNotice, HintNotice } from './Notices'
import { useWorkspaceData } from './WorkspaceData'

type Wish = { id: string; name: string; message: string; household: string; status: 'shown' | 'waiting' | 'hidden'; createdAt: string }
const statusText = { shown: 'On the wall', waiting: 'Waiting for you', hidden: 'Hidden' }
const firstWishes = 10

// Where the couple reads the wishes and decides what stays on the wall. It
// stays out of the way until someone has written one.
export function CoupleWishes({ path }: { path: string }) {
  const { request } = useWorkspaceData()
  const [wishes, setWishes] = useState<Wish[]>([])
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState('')
  const [all, setAll] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    request<Wish[]>(path, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setWishes(result) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [path, request, attempt])
  async function set(wish: Wish, status: 'shown' | 'hidden') {
    if (busy) return
    setBusy(wish.id)
    setError('')
    try {
      await request(path + '/' + wish.id, { status })
      setWishes(list => list.map(item => item.id === wish.id ? { ...item, status } : item))
    } catch (error) { setError(error instanceof Error ? error.message : 'Something went wrong. Try again.') }
    finally { setBusy('') }
  }
  if (failed) return <ErrorNotice onRetry={() => { setFailed(false); setAttempt(count => count + 1) }}>The wishes couldn’t be loaded.</ErrorNotice>
  if (!wishes.length) return null
  const waiting = wishes.filter(wish => wish.status === 'waiting').length
  return <section className="focus-card couple-editor-wishes">
    <h2>Wishes from guests</h2>
    {waiting > 0 && <HintNotice>{waiting === 1 ? '1 wish is' : waiting + ' wishes are'} waiting for you to read.</HintNotice>}
    <ErrorNotice>{error}</ErrorNotice>
    <ul>{(all ? wishes : wishes.slice(0, Math.max(firstWishes, waiting))).map(wish => <li key={wish.id}>
      <p className="couple-editor-wish">{wish.message}</p>
      <p className="focus-note">{wish.name}, from {wish.household}. <strong>{statusText[wish.status]}</strong></p>
      <div>
        {wish.status !== 'shown' && <button type="button" className="focus-secondary" aria-disabled={!!busy || undefined} aria-label={(wish.status === 'hidden' ? 'Show again' : 'Show') + ' the wish from ' + wish.name}
          onClick={() => void set(wish, 'shown')}>{wish.status === 'hidden' ? 'Show again' : 'Show on the wall'}</button>}
        {wish.status !== 'hidden' && <button type="button" className="focus-secondary" aria-disabled={!!busy || undefined} aria-label={'Hide the wish from ' + wish.name}
          onClick={() => void set(wish, 'hidden')}>Hide</button>}
      </div>
    </li>)}</ul>
    {!all && wishes.length > Math.max(firstWishes, waiting) && <button type="button" className="focus-secondary" onClick={() => setAll(true)}>Show all {wishes.length} wishes</button>}
  </section>
}
