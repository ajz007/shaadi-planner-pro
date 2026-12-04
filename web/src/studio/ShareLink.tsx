import { useState } from 'react'
import { useWorkspaceData } from '../WorkspaceData'

export type InvitationShare = { url?: string; enabled: boolean; contacts: boolean; photo: boolean }

// The invitation's public link, made at the first publish. Families forward
// it on WhatsApp; anyone with it can open the invitation, without RSVP.
export function ShareLink({ path, share, live, weddingName, onChange }: {
  path: string; share: InvitationShare; live: boolean; weddingName: string; onChange: (share: InvitationShare) => void
}) {
  const { request } = useWorkspaceData()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function save(change: Partial<Pick<InvitationShare, 'enabled' | 'contacts' | 'photo'>> & { renew?: boolean }, done = '') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      onChange(await request<InvitationShare>(path + '/invitation/share', change))
      setNotice(done)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change the link.')
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(share.url!)
      setNotice('Link copied.')
    } catch {
      setNotice('Select the link above and copy it.')
    }
  }

  const working = Boolean(share.url) && share.enabled && live
  const message = 'You’re invited to ' + weddingName + '’s wedding. Open the invitation: ' + share.url
  return <section className="focus-card studio-share" aria-labelledby="studio-share-title">
    <h2 id="studio-share-title">Share link</h2>
    {!share.url ? <p className="studio-video-note">Publish the invitation to get one link you can send on WhatsApp or post in a family group.</p> : <>
      <p>Anyone with this link can open the invitation. It shows every function that isn’t family-only, and has no RSVP:
        guests reply to your contacts on WhatsApp.</p>
      <div className="studio-share-url">
        <input readOnly value={share.url} aria-label="Share link" onFocus={event => event.currentTarget.select()} />
      </div>
      {!live && <p className="studio-video-note">The invitation is hidden from guests, so this link shows nothing until you publish again.</p>}
      {live && !share.enabled && <p className="studio-video-note">This link is turned off.</p>}
      <div className="focus-actions">
        {working && <>
          <button type="button" onClick={() => void copy()}>Copy link</button>
          <a className="focus-secondary" href={'https://wa.me/?text=' + encodeURIComponent(message)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
        </>}
        {share.enabled
          ? <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
            if (window.confirm('Turn off this link? Anyone who opens it will see that it is unavailable.')) void save({ enabled: false }, 'Link turned off.')
          }}>Turn off link</button>
          : <button type="button" className="focus-secondary" disabled={busy} onClick={() => void save({ enabled: true }, 'Link turned on.')}>Turn on link</button>}
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          if (window.confirm('Make a new link? The current link stops working, so send the new one to anyone who should still see the invitation.')) {
            void save({ renew: true }, 'New link ready. The old link no longer works.')
          }
        }}>Make a new link</button>
      </div>
      <fieldset className="studio-share-options" disabled={busy}>
        <legend>On the share link</legend>
        <label><input type="checkbox" checked={share.contacts} onChange={event => void save({ contacts: event.target.checked })} />
          Show your contacts’ phone numbers</label>
        <label><input type="checkbox" checked={share.photo} onChange={event => void save({ photo: event.target.checked })} />
          Show your couple photo, also in the WhatsApp preview</label>
      </fieldset>
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>
}
