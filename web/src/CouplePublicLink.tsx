import { useState } from 'react'
import { ErrorNotice, SavedNotice } from './Notices'
import { useWorkspaceData } from './WorkspaceData'

export type CoupleShare = { url?: string; enabled: boolean }

// The couple page's one public link, for anyone. live says whether guests can
// see the page at all, which the link needs too.
export function CouplePublicLink({ path, share, live, names, rsvpHref, onChange }: {
  path: string; share: CoupleShare; live: boolean; names: string; rsvpHref: string; onChange: (share: CoupleShare) => void
}) {
  const { request } = useWorkspaceData()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  async function save(change: { enabled: boolean; renew?: boolean }, done: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      onChange(await request<CoupleShare>(path, change))
      setNotice(done)
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not change the link.') }
    finally { setBusy(false) }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(share.url!)
      setNotice('Link copied.')
    } catch { setNotice('Select the link above and copy it.') }
  }
  const on = !!share.url && share.enabled
  return <section className="focus-card couple-editor-link">
    <h2>Public link</h2>
    <p>One link for WhatsApp, Instagram or anywhere else. Anyone who has it can see your truck, date, city, biodatas and the score between the two sides.</p>
    <p className="focus-note">It doesn’t show guests’ wishes or the quiz. To pick a side, answer, leave a wish or reply, families still open <a href={rsvpHref}>their own RSVP link</a>. While this link is on, your digital invitation’s share link also shows “Meet the couple”.</p>
    {on && <label className="focus-field">Your public link<input readOnly value={share.url} onFocus={event => event.currentTarget.select()} /></label>}
    {!live ? <p>{on ? 'The page is off, so this link shows nothing. ' : ''}Tick “Show the page to guests” at the end of this form and save{on ? '.' : ', then create the link here.'}</p>
      : !on && share.url && <p>The link is turned off. Turning it on again brings the same link back.</p>}
    <div className="focus-actions">
      {on && live && <>
        <button type="button" onClick={() => void copy()}>Copy link</button>
        <a className="focus-secondary" href={'https://wa.me/?text=' + encodeURIComponent(names + ': meet the couple! ' + share.url)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
        <a className="focus-secondary" href={share.url} target="_blank" rel="noreferrer">Open</a>
      </>}
      {!on && live && <button type="button" onClick={() => void save({ enabled: true }, share.url ? 'Link turned on.' : 'Your link is ready.')}>{share.url ? 'Turn on link' : 'Create public link'}</button>}
      {on && <>
        <button type="button" className="focus-secondary" onClick={() => {
          if (window.confirm('Turn off this link? Anyone who opens it will see that it is unavailable. Families’ own links keep working.')) void save({ enabled: false }, 'Link turned off.')
        }}>Turn off link</button>
        <button type="button" className="focus-secondary" onClick={() => {
          if (window.confirm('Make a new link? The current one stops working wherever you have shared it. Families’ own links keep working.')) void save({ enabled: true, renew: true }, 'New link ready. The old one no longer works.')
        }}>Make a new link</button>
      </>}
    </div>
    <ErrorNotice>{error}</ErrorNotice>
    <SavedNotice>{notice}</SavedNotice>
  </section>
}
