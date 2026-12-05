import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from '../WorkspaceData'
import { rupees } from '../Shop'
import { marketingChoice, attribution } from '../shopMeta'
import { trackFunnel } from '../funnel'

type Status = { amount: number; onSale: boolean; paid: boolean; testCodeRequired: boolean; orderCode?: string }
const checkoutURL = (code: string) => '/shop/purchase#' + code

// Shown in the publish step of an unpaid invitation-only wedding. Payment
// happens on the shop's purchase page, which links back to this wedding.
// With upgrade, it offers a paid Invitation Pack wedding the Family Pass for
// the difference in price, turning the same wedding into the full planner.
export function InvitationPackCheckout({ weddingId, upgrade = false }: { weddingId: string; upgrade?: boolean }) {
  const { request } = useWorkspaceData()
  const path = '/weddings/' + weddingId + (upgrade ? '/invitation-upgrade' : '/invitation-pack')
  const [status, setStatus] = useState<Status>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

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
    try {
      const result = await request<Status>(path, {
        expectedAmount: status?.amount, email: form.get('email') ?? '', testAccess: form.get('testAccess') ?? '',
        meta: marketingChoice() === 'yes' ? attribution() : undefined,
      })
      trackFunnel(upgrade ? 'upgrade_checkout' : 'pack_checkout')
      if (result.orderCode) window.location.assign(checkoutURL(result.orderCode))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the payment.')
      setBusy(false)
    }
  }

  if (status?.paid) return null
  const title = upgrade ? 'studio-upgrade-title' : 'studio-pack-title'
  return <section className="focus-card studio-pack" aria-labelledby={title}>
    {upgrade ? <>
      <p className="shop-format">FAMILY PASS UPGRADE{status && ' · ' + rupees(status.amount)}</p>
      <h2 id={title}>Plan the whole wedding here</h2>
      <ul>
        <li>Your guest list, with a private RSVP link for every household, so you know who is coming to what.</li>
        <li>Rooms, travel, tasks and budget, shared with your family.</li>
        <li>Your Invitation Pack counts in full: you pay only the difference. Your invitation and its link stay as they are.</li>
      </ul>
    </> : <>
      <p className="shop-format">INVITATION PACK{status && ' · ' + rupees(status.amount)}</p>
      <h2 id={title}>Send your invitation</h2>
      <ul>
        <li>Publish this invitation with a link anyone can open, and a WhatsApp preview card.</li>
        <li>Both WhatsApp videos without the PREVIEW mark, to download and send.</li>
        <li>Update times, venues and details, and publish again whenever plans change.</li>
        <li>For one couple: once you publish or make a video, the names stay fixed, apart from spelling fixes.</li>
      </ul>
    </>}
    {!status && !error && <p role="status">Checking the price…</p>}
    {status?.orderCode ? <a className="package-button" href={checkoutURL(status.orderCode)}>Return to checkout or check payment</a>
      : status?.onSale ? <form className="workspace-fields" onSubmit={event => void buy(event)}>
        <p>One payment for this wedding. Read the <a href="/terms" target="_blank" rel="noreferrer">terms</a> and <a href="/refunds" target="_blank" rel="noreferrer">refund
          policy</a> before payment.</p>
        <label className="focus-field">Receipt email<input name="email" type="email" required maxLength={254} /></label>
        {status.testCodeRequired && <label className="focus-field">Private test checkout code<input name="testAccess" type="password" required /></label>}
        <button disabled={busy}>{upgrade ? 'Upgrade' : 'Continue to payment'} · {rupees(status.amount)}</button>
      </form>
      : status && <p>{upgrade ? 'The upgrade isn’t available right now. Contact support if you need the planner for this wedding.'
        : 'The Invitation Pack isn’t on sale yet. Keep designing: everything you make now is kept.'}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
