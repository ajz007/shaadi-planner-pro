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
export function InvitationPackCheckout({ weddingId }: { weddingId: string }) {
  const { request } = useWorkspaceData()
  const path = '/weddings/' + weddingId + '/invitation-pack'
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
      trackFunnel('pack_checkout')
      if (result.orderCode) window.location.assign(checkoutURL(result.orderCode))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not start the payment.')
      setBusy(false)
    }
  }

  if (status?.paid) return null
  return <section className="focus-card studio-pack" aria-labelledby="studio-pack-title">
    <p className="shop-format">INVITATION PACK{status && ' · ' + rupees(status.amount)}</p>
    <h2 id="studio-pack-title">Send your invitation</h2>
    <ul>
      <li>Publish this invitation with a link anyone can open, and a WhatsApp preview card.</li>
      <li>Both WhatsApp videos without the PREVIEW mark, to download and send.</li>
      <li>Change anything and publish again, as often as you like, until 90 days after the wedding.</li>
    </ul>
    {!status && !error && <p role="status">Checking the price…</p>}
    {status?.orderCode ? <a className="package-button" href={checkoutURL(status.orderCode)}>Return to checkout or check payment</a>
      : status?.onSale ? <form className="workspace-fields" onSubmit={event => void buy(event)}>
        <p>One payment for this wedding. Read the <a href="/terms" target="_blank" rel="noreferrer">terms</a> and <a href="/refunds" target="_blank" rel="noreferrer">refund
          policy</a> before payment.</p>
        <label className="focus-field">Receipt email<input name="email" type="email" required maxLength={254} /></label>
        {status.testCodeRequired && <label className="focus-field">Private test checkout code<input name="testAccess" type="password" required /></label>}
        <button disabled={busy}>Continue to payment · {rupees(status.amount)}</button>
      </form>
      : status && <p>The Invitation Pack isn’t on sale yet. Keep designing: everything you make now is kept.</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
