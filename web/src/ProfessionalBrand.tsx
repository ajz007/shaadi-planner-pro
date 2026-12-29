import { useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { AgencyMark } from './AgencyBrand'
import { ErrorNotice, SavedNotice } from './Notices'
import { useWorkspaceData } from './WorkspaceData'
import { Icon } from './Icons'

export type BrandSettings = { logoUrl: string; color: string; guestPages: boolean; revision: number }
const suggestedColor = '#7b2346'
// The most the server takes, as base64 text.
const maxLogo = Math.floor(120 * 1024 / 3) * 4

// Any picture becomes a small PNG, which keeps a transparent background.
async function prepareLogo(file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a picture smaller than 20 MB.')
  const image = await createImageBitmap(file).catch(() => { throw new Error('Choose a PNG, JPG or WebP picture.') })
  try {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the logo.')
    for (const [width, height] of [[600, 260], [420, 180], [280, 120], [180, 80]]) {
      const scale = Math.min(1, width / image.width, height / image.height)
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const encoded = canvas.toDataURL('image/png').split(',')[1]
      if (encoded.length <= maxLogo) return encoded
    }
  } finally {
    image.close()
  }
  throw new Error('This picture has too much detail for a logo. Try a simpler one.')
}

export function ProfessionalBrand({ organizationId, name, brand, onSaved }: {
  organizationId: string; name: string; brand: BrandSettings; onSaved: (brand: BrandSettings) => void
}) {
  const { request: workspaceRequest } = useWorkspaceData()
  const [color, setColor] = useState(brand.color)
  // Off until the owner chooses it, because it also changes links that guests already have.
  const [guestPages, setGuestPages] = useState(brand.guestPages)
  // undefined keeps the saved logo, and an empty one removes it.
  const [logo, setLogo] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(''); setSaved('')
    try { await work() } catch (failure) { setError(failure instanceof Error ? failure.message : 'The change could not be saved.') }
    setBusy(false)
  }
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget, file = input.files?.[0]
    if (file) void run(async () => { try { setLogo(await prepareLogo(file)) } finally { input.value = '' } })
  }
  function save(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      const next = await workspaceRequest<BrandSettings>('/professional/organizations/' + encodeURIComponent(organizationId) + '/brand',
        { color, guestPages, revision: brand.revision, ...(logo ? { logo } : logo === '' && { removeLogo: true }) })
      onSaved(next)
      setLogo(undefined)
      setSaved('Brand saved. Pages opened from now on show it.')
    })
  }
  const logoUrl = logo ? 'data:image/png;base64,' + logo : logo === undefined ? brand.logoUrl : ''
  return <section className="focus-card professional-brand" aria-label="Agency brand">
    <h2>Your brand</h2>
    <p>Your logo and colour appear on client portals, vendor call sheets and pages you print from a wedding.</p>
    <SavedNotice>{saved}</SavedNotice>
    <form className="agency-brand-form" onSubmit={save}>
      <fieldset disabled={busy}>
        <div className="agency-brand-preview"><p>How it looks</p><AgencyMark brand={{ name, logoUrl, color }} /></div>
        <label className="focus-field">Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={choose} /></label>
        <p className="focus-note">A PNG with a transparent background looks best.{logoUrl && <> <button type="button" className="focus-secondary" onClick={() => setLogo('')}>Remove logo</button></>}</p>
        <label><input type="checkbox" checked={!!color} onChange={event => setColor(event.target.checked ? suggestedColor : '')} /> Use my own colour</label>
        {color && <label className="focus-field">Colour<input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>}
        <label><input type="checkbox" checked={guestPages} onChange={event => setGuestPages(event.target.checked)} />
          <span>Show “Planned by {name}” at the end of guests’ invitation, RSVP and schedule pages, for all your weddings, including links you’ve already sent</span></label>
        <ErrorNotice>{error}</ErrorNotice>
        <button><Icon name="check" />{busy ? 'Working…' : 'Save brand'}</button>
      </fieldset>
    </form>
  </section>
}
