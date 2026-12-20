import { pauseAnalytics, startCheckoutAnalytics, trackStorefrontEvent } from './shopAnalytics'
import { productByID } from './Shop'

// Razorpay checkout, shared by the purchase page and the invitation studio,
// which opens it in place so buyers don't leave the page to pay.
export type Checkout = { key: string; order: string; email: string; amount: number; currency: string }
export type Purchase = { state: 'pending' | 'paid' | 'refunded'; test: boolean; bundleProduct?: string; checkout?: Checkout; payment?: string; product: string; wedding?: string; amount?: number; creditQuantity?: number }
type Confirmation = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type Razorpay = new (options: {
  key: string; order_id: string; amount: number; currency: string
  name: string; description: string; prefill: { email: string }
  modal: { ondismiss: () => void }; handler: (payment: Confirmation) => void
}) => { open: () => void }

export async function shopRequest<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/excel/' + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

let checkoutScript: Promise<Razorpay> | undefined
export function loadCheckout() {
  const read = () => (window as Window & { Razorpay?: Razorpay }).Razorpay
  checkoutScript ??= new Promise<Razorpay>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    const failed = () => {
      script.remove()
      reject(new Error('Razorpay could not load. Check your connection and try again.'))
    }
    const timeout = window.setTimeout(failed, 10_000)
    script.onload = () => {
      window.clearTimeout(timeout)
      const checkout = read()
      if (checkout) resolve(checkout)
      else failed()
    }
    script.onerror = () => { window.clearTimeout(timeout); failed() }
    document.head.append(script)
  }).catch(error => { checkoutScript = undefined; throw error })
  return checkoutScript
}

// Checkout starts and confirmed purchases go to Google Analytics, for
// visitors who allowed it, once per order. Test purchases are left out.
// Returns whether an event was sent.
export function trackPurchase(purchase: Purchase, code: string) {
  if (purchase.test) return false
  const order = code.split('.')[0]
  const event = purchase.state === 'paid' ? 'purchase' : purchase.state === 'pending' && purchase.checkout ? 'begin_checkout' : ''
  const amount = purchase.state === 'paid' ? purchase.amount : purchase.checkout?.amount
  if (!event || !amount) return false
  const key = 'spp-ga-' + event + ':' + order
  try {
    if (localStorage.getItem(key)) return false
    localStorage.setItem(key, '1')
  } catch { return false }
  trackStorefrontEvent(event, {
    transaction_id: order, value: amount / 100, currency: 'INR',
    items: [{ item_id: purchase.product, item_name: purchase.product === 'professional-credit-pack' ? 'Professional wedding credits' : (productByID(purchase.product)?.name ?? purchase.product), price: amount / 100, quantity: 1 }],
  })
  return true
}

// A checkout start in the studio, where Google Analytics is otherwise off.
// The purchase page still records the purchase itself.
export async function trackStudioCheckout(purchase: Purchase, code: string) {
  if (purchase.test || purchase.state !== 'pending' || !purchase.checkout) return
  try {
    if (await startCheckoutAnalytics() && !trackPurchase(purchase, code)) pauseAnalytics()
  } catch { /* Analytics must never interrupt checkout. */ }
}

// Opens Razorpay for an order. checkoutLanding marks the order the way the
// purchase page does when a buyer reaches it. The callbacks report what the
// buyer did. Google Analytics runs only on public pages and the purchase
// page, so a payment made elsewhere goes to the purchase page afterwards to
// be recorded there (trackPurchase). Only its start is recorded in place
// (trackStudioCheckout).
// Returns true once Razorpay is open.
export async function payOrder(code: string, on: {
  latest?: (purchase: Purchase) => void; verifying?: () => void; paid: (purchase: Purchase) => void
  pending: (message: string) => void; dismissed: () => void; failed: (message: string) => void
}, checkoutLanding = false): Promise<boolean> {
  const latest = await shopRequest<Purchase>('status', checkoutLanding ? { code, checkoutLanding } : { code })
  on.latest?.(latest)
  if (latest.state === 'paid') { on.paid(latest); return false }
  const info = latest.checkout
  if (!info) { on.pending('This payment can’t be opened right now. If you’ve just paid, it may still be confirming: check again in a moment.'); return false }
  const RazorpayCheckout = await loadCheckout()
  const attempt = window.crypto?.randomUUID?.()
  const record = (event: string) => {
    if (attempt) void shopRequest('checkout-event', { code, event, attempt }).catch(() => {})
  }
  new RazorpayCheckout({
    key: info.key, order_id: info.order, amount: info.amount, currency: info.currency,
    name: 'ShaadiPlannerPro', description: latest.product === 'professional-credit-pack' ? 'Professional wedding credits' : (productByID(latest.product)?.name ?? 'Digital download'), prefill: { email: info.email },
    modal: { ondismiss: () => { record('checkout_dismissed'); on.dismissed() } },
    handler: async payment => {
      on.verifying?.()
      try {
        const result = await shopRequest<Purchase>('confirm', {
          code, order: payment.razorpay_order_id, payment: payment.razorpay_payment_id, signature: payment.razorpay_signature,
        })
        on.latest?.(result)
        if (result.state === 'paid') on.paid(result)
        else on.pending('Razorpay is still confirming the payment. Check again in a moment.')
      } catch (failure) {
        on.failed(failure instanceof Error && !(failure instanceof SyntaxError) ? failure.message : 'Something went wrong. Please try again.')
      }
    },
  }).open()
  record('checkout_opened')
  return true
}
