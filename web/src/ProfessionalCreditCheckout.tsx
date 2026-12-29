import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'

type Pack = { quantity: number; amount: number }
type Order = Pack & { code: string; state: 'pending' | 'paid' | 'refunded'; createdAt: string }
type Status = { onSale: boolean; packs: Pack[] | null; orders: Order[]; testCodeRequired?: boolean; test?: boolean }
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100)
const purchase = (code: string) => '/shop/purchase#' + code
const path = (id: string) => '/professional/organizations/' + encodeURIComponent(id) + '/credit-packs'

export function ProfessionalCreditCheckout({ organizationId, busy }: { organizationId: string; busy: boolean }) {
  const { request: workspaceRequest } = useWorkspaceData()
  const [status, setStatus] = useState<Status>()
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  const [selected, setSelected] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    function refresh() {
      void workspaceRequest<Status>(path(organizationId), undefined, controller.signal).then(result => {
        if (!controller.signal.aborted) {
          setStatus(result)
          setSelected(current => result.packs?.some(pack => pack.quantity === current) ? current : result.packs?.[0]?.quantity ?? 0)
          setError('')
        }
      }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load credit packages.') })
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [organizationId])

  const pack = status?.packs?.find(item => item.quantity === selected)
  const pending = status?.orders.find(order => order.state === 'pending' && order.quantity === selected)
  async function order(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pack || !status?.onSale || pending) return
    setOpening(true); setError('')
    const form = new FormData(event.currentTarget)
    try {
      const { code } = await workspaceRequest<{ code: string }>(path(organizationId), { quantity: pack.quantity, expectedAmount: pack.amount, testAccess: String(form.get('testAccess') || '') })
      window.location.assign(purchase(code))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not prepare checkout.')
      setOpening(false)
    }
  }
  return <div>
    {status?.onSale && <form onSubmit={order}>
      <h4>Buy wedding credits</h4>
      {status.test && <p role="status">Test checkout. No money will be charged.</p>}
      <label className="focus-field">Credit package
        <select value={selected} disabled={busy || opening} onChange={event => setSelected(Number(event.target.value))}>
          {status.packs?.map(item => <option key={item.quantity} value={item.quantity}>{item.quantity} {item.quantity === 1 ? 'wedding' : 'weddings'} · {rupees(item.amount)}</option>)}
        </select>
      </label>
      {pack && <p>{rupees(pack.amount / pack.quantity)} per wedding · one-time payment. Your receipt is sent to your signed-in Google email.</p>}
      {pending ? <a className="package-button" href={purchase(pending.code)}>Resume existing {rupees(pending.amount)} order</a> : <>
        {status.testCodeRequired && <label className="focus-field">Private test checkout code<input type="password" autoComplete="off" name="testAccess" required disabled={busy || opening} /></label>}
        <button disabled={!pack || busy || opening}>{opening ? 'Preparing checkout…' : pack ? 'Continue to Razorpay · ' + rupees(pack.amount) : 'Select a package'}</button>
      </>}
    </form>}
    {status && !status.onSale && <p>Online credit purchases are not currently available.</p>}
    {!!status?.orders.length && <details>
      <summary>Purchase history</summary>
      <ul className="professional-team-list">{status.orders.map(order => <li key={order.code}>
        <div><strong>{order.quantity} {order.quantity === 1 ? 'credit' : 'credits'} · {rupees(order.amount)}</strong><p>{new Date(order.createdAt).toLocaleDateString('en-IN')} · {order.state}</p></div>
        <a className="focus-secondary" href={purchase(order.code)}>{order.state === 'pending' ? 'Check payment' : 'View receipt'}</a>
      </li>)}</ul>
    </details>}
    {error && <p role="alert">{error}</p>}
  </div>
}
