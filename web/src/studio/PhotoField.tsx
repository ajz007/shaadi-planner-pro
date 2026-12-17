import { useState } from 'react'
import type { ChangeEvent, KeyboardEvent, MouseEvent } from 'react'
import { photoUrl } from '../invitation/photos'
import type { InvitationPhoto } from '../invitation/photos'

const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'
const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)))

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
}

// Shrinks a photo on the phone before upload: at most 1,600 pixels a side
// and about 300 KB. Drawing it on a canvas turns it upright and leaves its
// location and camera details behind.
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose a photo smaller than 25 MB.')
  const image = await createImageBitmap(file)
    .catch(() => { throw new Error('Choose a JPG, PNG or WebP photo.') })
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  let smallest: Blob | null = null
  try {
    if (!context) throw new Error('Could not prepare the photo.')
    for (const [maxSide, quality] of [[1600, 0.85], [1600, 0.75], [1280, 0.75], [1024, 0.72], [800, 0.7]]) {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      smallest = await encode(canvas, quality)
      if (smallest && smallest.size <= 300 * 1024) return smallest
    }
  } finally {
    image.close()
  }
  // The server takes up to 400 KB, so a detailed photo still fits.
  if (smallest && smallest.size <= 400 * 1024) return smallest
  throw new Error('Could not reduce this photo enough. Try another one.')
}

// One family photo in the invitation. The photo uploads straight away but
// reaches guests only when the invitation is published.
export function PhotoField({ path, label, hint, photo, onChange, note = true }: {
  path: string; label: string; hint: string; photo?: InvitationPhoto; onChange: (photo?: InvitationPhoto) => void
  // note: the reminder that guest links can be forwarded.
  note?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/workspace' + path + '/invitation/photos', {
        method: 'POST', body: await preparePhoto(file), headers: { 'Content-Type': 'image/jpeg' },
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not upload the photo.')
      onChange({ name: data.name, focusX: 50, focusY: 50 })
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  // Tapping the photo marks what every frame should keep in view.
  function place(event: MouseEvent<HTMLButtonElement>) {
    if (!photo) return
    const box = event.currentTarget.getBoundingClientRect()
    onChange({ ...photo, focusX: clamp((event.clientX - box.left) / box.width * 100),
      focusY: clamp((event.clientY - box.top) / box.height * 100) })
  }
  function nudge(event: KeyboardEvent<HTMLButtonElement>) {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }
    const move = moves[event.key]
    if (!photo || !move) return
    event.preventDefault()
    onChange({ ...photo, focusX: clamp(photo.focusX + move[0]), focusY: clamp(photo.focusY + move[1]) })
  }

  return <fieldset className="inv-editor-box inv-photo-field" disabled={busy}>
    <legend>{label}</legend>
    <p className="inv-editor-hint">{hint}</p>
    {photo && <>
      <button type="button" className="inv-photo-focus" onClick={place} onKeyDown={nudge}
        aria-label={'Point to keep in view: ' + photo.focusX + '% across, ' + photo.focusY + '% down. Tap the photo or use the arrow keys to move it.'}>
        <img src={photoUrl(photo.name)} alt="" />
        <span className="inv-photo-dot" style={{ left: photo.focusX + '%', top: photo.focusY + '%' }} aria-hidden="true" />
      </button>
      <p className="inv-editor-hint">Tap the faces so every frame keeps them in view.</p>
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="focus-actions">
      <label className="focus-secondary inv-editor-file">{busy ? 'Uploading…' : photo ? 'Replace photo' : 'Choose a photo'}
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void choose(event)} /></label>
      {photo && <button type="button" className="focus-secondary" onClick={() => onChange(undefined)}>Remove photo</button>}
    </div>
    {note && <p className="inv-editor-hint">Guest links can be forwarded, so add photos of children only if you’re comfortable with that.</p>}
  </fieldset>
}
