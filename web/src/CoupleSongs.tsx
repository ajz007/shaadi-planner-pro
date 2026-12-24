import { useEffect, useState } from 'react'
import { ErrorNotice, HintNotice } from './Notices'
import { useWorkspaceData } from './WorkspaceData'

type Song = { id: string; name: string; title: string; household: string; status: 'shown' | 'waiting' | 'hidden'; votes: number }
const statusText = { shown: 'On the list', waiting: 'Waiting for you', hidden: 'Hidden' }
const firstSongs = 10

// The songs guests ask for, the most wanted first, where the couple decides
// what stays on the list. It stays out of the way until someone has asked.
export function CoupleSongs({ path }: { path: string }) {
  const { request } = useWorkspaceData()
  const [songs, setSongs] = useState<Song[]>([])
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState('')
  const [all, setAll] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    request<Song[]>(path, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setSongs(result) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [path, request, attempt])
  async function set(song: Song, status: 'shown' | 'hidden') {
    if (busy) return
    setBusy(song.id)
    setError('')
    try {
      await request(path + '/' + song.id, { status })
      setSongs(list => list.map(item => item.id === song.id ? { ...item, status } : item))
    } catch (error) { setError(error instanceof Error ? error.message : 'Something went wrong. Try again.') }
    finally { setBusy('') }
  }
  if (failed) return <ErrorNotice onRetry={() => { setFailed(false); setAttempt(count => count + 1) }}>The songs couldn’t be loaded.</ErrorNotice>
  if (!songs.length) return null
  const waiting = songs.filter(song => song.status === 'waiting').length
  return <section className="focus-card couple-editor-wishes">
    <h2>Songs guests want</h2>
    {waiting > 0 && <HintNotice>{waiting === 1 ? '1 song is' : waiting + ' songs are'} waiting for you to read.</HintNotice>}
    <ErrorNotice>{error}</ErrorNotice>
    <ul>{(all ? songs : songs.slice(0, Math.max(firstSongs, waiting))).map(song => <li key={song.id}>
      <p className="couple-editor-wish">{song.title}</p>
      <p className="focus-note">{song.votes === 1 ? '1 vote' : song.votes + ' votes'}. Asked for by {song.name}, from {song.household}. <strong>{statusText[song.status]}</strong></p>
      <div>
        {song.status !== 'shown' && <button type="button" className="focus-secondary" aria-disabled={!!busy || undefined} aria-label={(song.status === 'hidden' ? 'Show again: ' : 'Show on the list: ') + song.title}
          onClick={() => void set(song, 'shown')}>{song.status === 'hidden' ? 'Show again' : 'Show on the list'}</button>}
        {song.status !== 'hidden' && <button type="button" className="focus-secondary" aria-disabled={!!busy || undefined} aria-label={'Hide: ' + song.title}
          onClick={() => void set(song, 'hidden')}>Hide</button>}
      </div>
    </li>)}</ul>
    {!all && songs.length > Math.max(firstSongs, waiting) && <button type="button" className="focus-secondary" onClick={() => setAll(true)}>Show all {songs.length} songs</button>}
  </section>
}
