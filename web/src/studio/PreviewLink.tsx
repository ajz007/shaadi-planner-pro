import { useState } from 'react'
import { trackFunnel } from '../funnel'
import { useWorkspaceData } from '../WorkspaceData'

export type InvitationPreviewLink = { url?: string; expiresAt?: string }

const lastDay = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' })

// A link to the saved draft, so the family can check it before it is
// published or paid for. The page is marked as a preview and ends in a week.
export function PreviewLink({ path, link, saveDraft, onChange }: {
  path: string; link?: InvitationPreviewLink; saveDraft: () => Promise<void>; onChange: (link: InvitationPreviewLink) => void
}) {
  const { request } = useWorkspaceData()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function save(enabled: boolean, done: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (enabled) await saveDraft()
      onChange(await request<InvitationPreviewLink>(path + '/invitation/preview-link', { enabled }))
      if (enabled) trackFunnel('preview_link')
      setNotice(done)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not change the preview link.')
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link!.url!)
      setNotice('Link copied.')
    } catch {
      setNotice('Select the link above and copy it.')
    }
  }

  const message = 'Here’s a preview of the wedding invitation. Have a look and tell me if anything should change: ' + link?.url
  return <section className="focus-card studio-share" aria-labelledby="studio-family-preview-title">
    <h2 id="studio-family-preview-title">Ask your family first</h2>
    <p>Send a free preview to parents or siblings before you publish. It’s marked PREVIEW, leaves out contacts and music, and works for 7 days.</p>
    {!link?.url ? <div className="focus-actions">
      <button type="button" disabled={busy} onClick={() => void save(true, 'Preview link ready to send.')}>{busy ? 'Making the link…' : 'Make a preview link'}</button>
    </div> : <>
      <div className="studio-share-url">
        <input readOnly value={link.url} aria-label="Family preview link" onFocus={event => event.currentTarget.select()} />
      </div>
      <p className="studio-video-note">Shows your latest saved draft{link.expiresAt && <>, until {lastDay.format(new Date(link.expiresAt))}</>}.</p>
      <div className="focus-actions">
        <a className="package-button" href={'https://wa.me/?text=' + encodeURIComponent(message)} target="_blank" rel="noreferrer">Send on WhatsApp</a>
        <button type="button" className="focus-secondary" onClick={() => void copy()}>Copy link</button>
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => void save(true, 'The link works for another 7 days.')}>Keep for 7 more days</button>
        <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          if (window.confirm('Turn off this preview link? Anyone who opens it will see that it has ended.')) void save(false, 'Preview link turned off.')
        }}>Turn off</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>
}
