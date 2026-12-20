import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from '../WorkspaceData'
import { rupees } from '../Shop'
import { marketingChoice, attribution } from '../shopMeta'
import { trackFunnel } from '../funnel'
import { payOrder, trackStudioCheckout } from '../razorpay'

type Status = { amount: number; onSale: boolean; paid: boolean; testCodeRequired: boolean; orderCode?: string; email?: string }
const checkoutURL = (code: string) => '/shop/purchase#' + code

// Set before leaving for payment, so the studio opens on Publish with a
// "payment received" note when the buyer comes back to this wedding.
export const packReturnKey = 'spp-pack-return'
// Set just before the page reloads or leaves for payment, so the studio's
// unsaved-changes warning stays quiet: the draft was saved first.
export const payment = { leaving: false }
// Back to this page from the purchase page's history entry: the page is live again.
if (typeof window !== 'undefined') window.addEventListener('pageshow', () => { payment.leaving = false })

// Shown in the publish step of an unpaid invitation-only wedding. Razorpay
// opens over the studio. Once paid, the shop's purchase page records the
// purchase for Google Analytics and comes back to this wedding by itself.
// If Razorpay can't open here, the purchase page takes over the payment.
// With upgrade, it offers a paid Invitation Pack wedding the Family Pass for
// the difference in price, turning the same wedding into the full planner;
// the upgrade starts folded to one line, so it doesn't crowd the invitation.
// beforeCheckout runs before payment: the studio saves its draft there, so
// what's paid for is the latest version and nothing is lost.
export function InvitationPackCheckout({ weddingId, upgrade = false, beforeCheckout }: {
  weddingId: string; upgrade?: boolean; beforeCheckout?: () => Promise<void>
}) {
  const { request } = useWorkspaceData()
  const path = '/weddings/' + weddingId + (upgrade ? '/invitation-upgrade' : '/invitation-pack')
  const [status, setStatus] = useState<Status>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    request<Status>(path, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setStatus(result) })
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [path, request])

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await beforeCheckout?.()
      const result = await request<Status>(path, {
        expectedAmount: status?.amount, email: form.get('email') ?? '', testAccess: form.get('testAccess') ?? '',
        meta: marketingChoice() === 'yes' ? attribution() : undefined,
      })
      trackFunnel(upgrade ? 'upgrade_checkout' : 'pack_checkout')
      if (!result.orderCode) { setBusy(false); return }
      setStatus(current => current && { ...current, orderCode: result.orderCode })
      await pay(result.orderCode)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the payment.')
      setBusy(false)
    }
  }

  // Razorpay over the studio. Paid, or Razorpay can't load here: on to the purchase page.
  async function pay(code: string) {
    try {
      const opened = await payOrder(code, {
        latest: purchase => void trackStudioCheckout(purchase, code),
        verifying: () => { setBusy(true); setNotice('Confirming your payment…') },
        paid: () => leave(code),
        pending: message => { setNotice(message); setBusy(false) },
        dismissed: () => { setNotice('Payment not finished. Try again when you’re ready. If your bank shows a debit, check the payment first.'); setBusy(false) },
        failed: message => { setNotice(''); setError(message); setBusy(false) },
      }, true)
      if (opened) setNotice('')
    } catch {
      leave(code)
    }
  }
  function leave(code: string) {
    if (!upgrade) try { sessionStorage.setItem(packReturnKey, weddingId) } catch { /* the note is optional */ }
    payment.leaving = true
    window.location.assign(checkoutURL(code))
  }
  async function resume(code: string) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await beforeCheckout?.()
      await pay(code)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not open the payment.')
      setBusy(false)
    }
  }

  if (status?.paid) return null
  const title = upgrade ? 'studio-upgrade-title' : 'studio-pack-title'
  const body = <>
    {upgrade ? <>
      <h2 id={title}>Plan the whole wedding here</h2>
      <ul>
        <li>Your guest list, with a private RSVP link for every household, so you know who is coming to what.</li>
        <li>Rooms, travel, tasks and budget, shared with your family.</li>
        <li>Your Invitation Pack counts in full: you pay only the difference. Your invitation and its link stay as they are.</li>
      </ul>
    </> : <>
      <p className="shop-format">INVITATION PACK{status && ' · ' + rupees(status.amount)}</p>
      <h2 id={title}>Send your invitation and videos</h2>
      <p className="studio-pack-summary">One payment{status && ' of ' + rupees(status.amount)}: your invitation link and both WhatsApp videos.</p>
      <ul>
        <li>Both WhatsApp videos without the PREVIEW mark, to download and send.</li>
        <li>Publish this invitation with a link anyone can open, and a WhatsApp preview card.</li>
        <li>Update times, venues and details, and publish again whenever plans change.</li>
        <li>For one couple: once you publish or make a video, the names stay fixed, apart from spelling fixes.</li>
      </ul>
    </>}
    {!status && !error && <p role="status">Checking the price…</p>}
    {status?.orderCode ? <div className="studio-pack-resume">
      <button type="button" disabled={busy} onClick={() => void resume(status.orderCode!)}>
        {busy ? 'Opening payment…' : (upgrade ? 'Upgrade' : 'Pay') + ' · ' + rupees(status.amount)}</button>
      <a href={checkoutURL(status.orderCode)} onClick={event => {
        // A plain click saves the draft first; a new tab leaves this page as it is.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError('')
        void (beforeCheckout?.() ?? Promise.resolve()).then(() => leave(status.orderCode!), failure => {
          setError(failure instanceof Error ? failure.message : 'Could not save your draft.')
          setBusy(false)
        })
      }}>Check an earlier payment</a>
    </div>
      : status?.onSale ? <form className="workspace-fields" onSubmit={event => void buy(event)}>
        <p>One payment for this wedding. Read the <a href="/terms" target="_blank" rel="noreferrer">terms</a> and <a href="/refunds" target="_blank" rel="noreferrer">refund
          policy</a> before payment.</p>
        <label className="focus-field">Receipt email<input name="email" type="email" required maxLength={254} defaultValue={status.email}
          autoComplete="email" /></label>
        {status.testCodeRequired && <label className="focus-field">Private test checkout code<input name="testAccess" type="password" required /></label>}
        <button disabled={busy}>{busy ? 'Opening payment…' : (upgrade ? 'Upgrade' : 'Continue to payment') + ' · ' + rupees(status.amount)}</button>
      </form>
      : status && <p>{upgrade ? 'The upgrade isn’t available right now. Contact support if you need the planner for this wedding.'
        : 'The Invitation Pack isn’t on sale yet. Keep designing: everything you make now is kept.'}</p>}
    {notice && <p role="status" className="studio-video-note">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </>
  if (upgrade) return <details className="focus-card studio-upgrade">
    <summary>Want guest lists and household RSVPs too? <strong>Upgrade to the Family Pass{status && ' · ' + rupees(status.amount)}</strong></summary>
    <div className="studio-pack">{body}</div>
  </details>
  return <section className="focus-card studio-pack" aria-labelledby={title}>{body}</section>
}
