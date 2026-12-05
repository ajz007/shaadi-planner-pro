import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { trackStorefrontEvent } from './shopAnalytics'
import { plannerShowcaseURL, productByID, rupees, weddingPass, WeddingPrice, type WeddingQuote } from './Shop'
import { PlannerExploreLink } from './PlannerExploreLink'
import { SiteNav } from './SiteNav'
import type { ShopProduct } from './Shop'
import { ProductDescription, productDescription } from './ProductDescription'
import { ProductImage } from './ProductImage'
import { attribution, trackProduct } from './shopMeta'
import { useShopPixel } from './ShopMeasurement'
import './excel-kit.css'

type Checkout = { key: string; order: string; email: string; amount: number; currency: string }
type Purchase = { state: 'pending' | 'paid' | 'refunded'; test: boolean; bundleProduct?: string; checkout?: Checkout; payment?: string; product: string; wedding?: string; amount?: number }
type ShopStatus = { firstWeddingOffer?: WeddingQuote; products: Record<string, boolean>; test: boolean; testAccessRequired?: boolean; familyPassBundleProduct?: string }
type Confirmation = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type Razorpay = new (options: {
  key: string; order_id: string; amount: number; currency: string
  name: string; description: string; prefill: { email: string }
  modal: { ondismiss: () => void }; handler: (payment: Confirmation) => void
}) => { open: () => void }

const purchasePath = '/shop/purchase'
const lastPurchase = 'shaadi-excel-purchase'
const upgradeProducts = new Set(['excel-english-v1.3.1', 'essentials-en-v1', 'planner-gu-v1.3.1', 'complete-en-v1', 'all-in-one-en-v1'])

function rememberedPurchase() {
  try { return localStorage.getItem(lastPurchase) || '' } catch { return '' }
}

async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/excel/' + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function errorText(error: unknown) {
  return error instanceof Error && !(error instanceof SyntaxError)
    ? error.message : 'Something went wrong. Please try again.'
}

let checkoutScript: Promise<Razorpay> | undefined
function loadCheckout() {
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

export function DownloadProduct({ item }: { item: ShopProduct }) {
  const [shop, setShop] = useState<ShopStatus>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pixelID = useShopPixel()
  const previous = rememberedPurchase()
  const available = shop?.products[item.id]
  const isPDF = item.slug === 'message-pack'
  const hasWorkbook = item.group === 'Planning'
  const plannerBundle = productByID(shop?.familyPassBundleProduct)
  const hasWord = item.format.includes('Word')
  const description = productDescription(item.slug)
  useEffect(() => {
    document.title = item.name + ' | ShaadiPlannerPro'
    request<ShopStatus>('shop').then(setShop).catch(() => setShop({ products: {}, test: false }))
  }, [item.name])

  async function order(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = form.get('email')
    const testAccess = form.get('testAccess') || ''
    setBusy(true)
    setError('')
    try {
      const { code } = await request<{ code: string }>('orders', { email, testAccess, product: item.id, meta: pixelID ? attribution() : undefined })
      if (pixelID) trackProduct(pixelID, item, 'InitiateCheckout')
      try { localStorage.setItem(lastPurchase, code) } catch { /* The purchase URL also carries the code. */ }
      window.location.assign(purchasePath + '#' + code)
    } catch (failure) {
      setError(errorText(failure))
      setBusy(false)
    }
  }

  return <main className="public-shell excel-kit">
    <SiteNav shop />
    <header className="excel-product-heading">
      <p className="excel-edition">{item.format}</p>
      <h1>{item.name}</h1>
      <p className="excel-intro">{description.lead}</p>
      {hasWorkbook && <a href="/#dashboard">Preview the English sample workbook</a>}
    </header>
    <div className="product-sales">
      <div className="product-sales-main">
        <ProductImage slug={item.slug} eager />
      </div>
      <section id="purchase" className="excel-card product-purchase" aria-labelledby="excel-price">
        <h2 id="excel-price">{rupees(item.amount)} <span>one-time payment</span></h2>
        {item.slug === 'complete' && <p>English Excel planner, vendor negotiation kit and WhatsApp RSVP pack.</p>}
        <p>Download the {isPDF ? 'PDF' : 'ZIP'} as soon as Razorpay confirms your payment. Your emailed receipt includes a private link to download it again on another device.</p>
        <p>No planner account is needed for this download.</p>
        {shop?.test && <p className="excel-notice" role="status">Test checkout. No money will be charged.</p>}
        <form onSubmit={order}>
          <label htmlFor="excel-email">Email for your receipt</label>
          <input name="email" id="excel-email" type="email" autoComplete="email" maxLength={254} required disabled={!available || busy} />
          {shop?.testAccessRequired && <>
            <label htmlFor="excel-test-access">Private test checkout code</label>
            <input name="testAccess" id="excel-test-access" type="password" autoComplete="off" required disabled={!available || busy} />
          </>}
          <button disabled={!available || busy}>{busy ? 'Preparing checkout…' : `Continue to payment · ${rupees(item.amount)}`}</button>
        </form>
        {error && <p role="alert" className="error">{error}</p>}
        {shop && !available && <p role="status">Checkout is currently unavailable.</p>}
        {previous && <p><a href={purchasePath + '#' + previous}>Return to your last purchase</a></p>}
        <p className="product-requirements">{!isPDF && 'Unzip the download. '}{hasWorkbook && 'Open the .xlsx files in Microsoft Excel with automatic calculation enabled. '}{hasWord && 'Use Word or a compatible editor for editable scripts. '}Use a PDF reader for {isPDF ? 'the templates' : 'the guides'}.</p>
        {hasWorkbook && <aside className="excel-planner-offer" aria-label="Online Wedding Planner">
          <h3>Plan together online</h3>
          <p>Share invitations and manage RSVPs, room assignments, and pickups with your family.</p>
          {shop?.firstWeddingOffer && <p>First wedding · <WeddingPrice quote={shop.firstWeddingOffer} />. Additional weddings · {rupees(weddingPass.amount)} each.</p>}
          {plannerBundle && <p>Paid Family Pass purchases include {plannerBundle.name}.</p>}
          <div className="excel-planner-actions">
            <PlannerExploreLink href={plannerShowcaseURL(item.slug)}>Explore the Online Planner</PlannerExploreLink>
            {(plannerBundle || shop?.firstWeddingOffer) && <a href="/#workspace/setup">Start your wedding</a>}
          </div>
        </aside>}
      </section>
      <div className="product-full-description">
        <div className="product-introduction">{description.intro.map(text => <p key={text}>{text}</p>)}</div>
        <ProductDescription item={item} />
        {item.slug === 'sangeet-host-kit' && <p>Hosting solo or planning games? <a href="/shop/sangeet-host-kit-pro">See Sangeet Host Kit PRO</a>.</p>}
        {item.slug === 'sangeet-host-kit-pro' && <p>Hosting as a pair? <a href="/shop/sangeet-host-kit">See the two-anchor Core kit</a>.</p>}
      </div>
    </div>
  </main>
}

function Recovery() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  async function recover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = new FormData(event.currentTarget).get('email')
    setBusy(true)
    setError('')
    setSent(false)
    try {
      await request('recover', { email })
      setSent(true)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }
  return <section className="excel-card">
    <h2>Find a purchase</h2>
    <p>Enter the email you used at checkout. We’ll resend links for confirmed purchases.</p>
    <form onSubmit={recover}>
      <label htmlFor="recovery-email">Checkout email</label>
      <input name="email" id="recovery-email" type="email" autoComplete="email" maxLength={254} required />
      <button disabled={busy}>{busy ? 'Requesting receipt…' : 'Resend purchase receipt'}</button>
    </form>
    {sent && <p role="status">If there’s a confirmed purchase for this address, check your inbox or spam folder in a few minutes.</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>
}

export function ShopPurchase({ code }: { code: string }) {
  const [purchase, setPurchase] = useState<Purchase>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shop, setShop] = useState<{ recovery: boolean; familyPassBundleProduct?: string }>()
  const item = productByID(purchase?.product)
  const bundle = productByID(purchase?.bundleProduct)
  const plannerBundle = productByID(shop?.familyPassBundleProduct)
  const canUpgrade = plannerBundle && purchase?.state === 'paid' && upgradeProducts.has(purchase.product)
  // Checkout starts and confirmed purchases go to Google Analytics, for
  // visitors who allowed it, once per order. Test purchases are left out.
  useEffect(() => {
    if (!purchase || purchase.test) return
    const order = code.split('.')[0]
    const event = purchase.state === 'paid' ? 'purchase' : purchase.state === 'pending' && purchase.checkout ? 'begin_checkout' : ''
    const amount = purchase.state === 'paid' ? purchase.amount : purchase.checkout?.amount
    if (!event || !amount) return
    const key = 'spp-ga-' + event + ':' + order
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch { return }
    trackStorefrontEvent(event, {
      transaction_id: order, value: amount / 100, currency: 'INR',
      items: [{ item_id: purchase.product, item_name: productByID(purchase.product)?.name ?? purchase.product, price: amount / 100, quantity: 1 }],
    })
  }, [purchase, code])
  useEffect(() => {
    document.title = 'Your purchase | ShaadiPlannerPro'
    let active = true
    request<{ recovery: boolean; familyPassBundleProduct?: string }>('shop').then(shop => {
      if (active) setShop(shop)
    }).catch(() => {})
    if (code) {
      setBusy('Checking payment…')
      request<Purchase>('status', { code, checkoutLanding: true }).then(result => {
        if (active) setPurchase(result)
      }).catch(failure => {
        if (active) setError(errorText(failure))
      }).finally(() => { if (active) setBusy('') })
    }
    return () => { active = false }
  }, [code])

  async function refresh() {
    setBusy('Checking payment…')
    setError('')
    try {
      setPurchase(await request<Purchase>('status', { code }))
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy('')
    }
  }

  async function pay() {
    setBusy('Opening Razorpay…')
    setError('')
    setNotice('')
    try {
      // Recheck this order before every retry, including after a tab was closed.
      const latest = await request<Purchase>('status', { code })
      setPurchase(latest)
      const info = latest.checkout
      if (!info) {
        setBusy('')
        return
      }
      const RazorpayCheckout = await loadCheckout()
      const attempt = window.crypto?.randomUUID?.()
      const record = (event: string) => {
        if (attempt) void request('checkout-event', { code, event, attempt }).catch(() => {})
      }
      new RazorpayCheckout({
        key: info.key, order_id: info.order, amount: info.amount, currency: info.currency,
        name: 'ShaadiPlannerPro', description: productByID(latest.product)?.name ?? 'Digital download', prefill: { email: info.email },
        modal: { ondismiss: () => {
          record('checkout_dismissed')
          setNotice('Checkout was closed. Check payment status before trying again if your bank shows a debit.')
          void refresh()
        } },
        handler: async payment => {
          setBusy('Verifying payment…')
          try {
            const result = await request<Purchase>('confirm', {
              code, order: payment.razorpay_order_id, payment: payment.razorpay_payment_id,
              signature: payment.razorpay_signature,
            })
            setPurchase(result)
            if (result.state !== 'paid') setNotice('Razorpay is still confirming the payment. Check payment status in a moment.')
          } catch (failure) {
            setError(errorText(failure))
          } finally {
            setBusy('')
          }
        },
      }).open()
      record('checkout_opened')
      setBusy('Checkout is open…')
    } catch (failure) {
      setError(errorText(failure))
      setBusy('')
    }
  }

  async function download() {
    setBusy('Preparing download…')
    setError('')
    try {
      const response = await fetch('/api/excel/download', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
      })
      if (!response.ok) throw new Error((await response.json()).error)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = /filename="?([^";]+)"?/i.exec(response.headers.get('Content-Disposition') || '')?.[1] || 'ShaadiPlannerPro-download'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy('')
    }
  }

  return <main className="public-shell excel-kit excel-purchase">
    <SiteNav shop />
    <h1>{code ? 'Your purchase' : 'Find your purchase'}</h1>
    {code && <section className="excel-card">
      {purchase?.test && <p className="excel-notice">Test purchase. No money was charged.</p>}
      {item && <p><strong>{item.name}</strong></p>}
      {purchase?.state === 'refunded' ? <>
        <h2>Payment refunded</h2>
        <p>If you already created a wedding, check My weddings for any remaining time to export your plan.</p>
        <a className="shop-primary" href="/#workspace">My weddings</a>
      </> : purchase?.state === 'paid' ? <>
        <h2>Payment confirmed</h2>
        {purchase.product === 'invitation-pack' ? <>
          <p>Your Invitation Pack is ready. Open your invitation with the Google account you bought it with, then publish it and send its WhatsApp videos.</p>
          <div className="excel-status-actions">
            <a className="shop-primary" href={'/#workspace' + (purchase.wedding ? '/' + purchase.wedding : '')}>Open my invitation</a>
          </div>
        </> : purchase.product === 'invitation-upgrade' ? <>
          <p>Your wedding now has the full Family Pass planner: guest lists, household RSVP links and your family’s tasks. Your invitation and its link stay as they are.</p>
          <div className="excel-status-actions">
            <a className="shop-primary" href={'/#workspace' + (purchase.wedding ? '/' + purchase.wedding : '')}>Open my planner</a>
            {bundle && <button className="secondary" disabled={Boolean(busy)} onClick={download}>
              Download {bundle.name}
            </button>}
          </div>
          {bundle && <p>{bundle.name} is included with your upgrade. Your receipt links back to this download.</p>}
        </> : purchase.product === 'wedding-pass' ? <>
          <p>Your Family Pass is ready. Open wedding setup with the Google account used to purchase it.</p>
          <div className="excel-status-actions">
            <a className="shop-primary" href="/#workspace/setup">Continue wedding setup</a>
            {bundle && <button className="secondary" disabled={Boolean(busy)} onClick={download}>
              Download {bundle.name}
            </button>}
          </div>
          {bundle && <p>{bundle.name} is included with your pass. Your receipt links back to this download.</p>}
        </> : <>
          <p>Your download is ready. Keep your emailed receipt to download it again.</p>
          <button disabled={Boolean(busy)} onClick={download}>Download your purchase</button>
        </>}
        <p className="excel-reference">Razorpay reference {purchase.payment}</p>
      </> : <>
        {purchase && <h2>{purchase.checkout ? 'Ready to pay' : 'Payment awaiting confirmation'}</h2>}
        {bundle && <p>Includes {bundle.name} at no extra cost.</p>}
        {purchase?.checkout && item?.id === weddingPass.id && purchase.checkout.amount < item.amount &&
          <p>Regular Family Pass price <del>{rupees(item.amount)}</del> · Your price <strong>{rupees(purchase.checkout.amount)}</strong></p>}
        {purchase?.checkout && <button disabled={Boolean(busy)} onClick={pay}>Pay {rupees(purchase.checkout.amount)} with Razorpay</button>}
        {purchase && !purchase.checkout && <p>Access unlocks after Razorpay confirms the payment. If you just paid, check again in a moment.</p>}
        <div className="excel-status-actions">
          <button className="secondary" disabled={Boolean(busy)} onClick={refresh}>Check payment status</button>
        </div>
      </>}
      {(busy || (notice && purchase?.state !== 'paid')) && <p role="status">{busy || notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </section>}
    {!code && rememberedPurchase() && <p><a href={purchasePath + '#' + rememberedPurchase()}>Return to the last purchase on this device</a></p>}
    {canUpgrade && <section className="excel-card">
      <h2>Upgrade to the Online Planner</h2>
      <p>Plan together online, share invitations, and track RSVPs, rooms and pickups. The paid Family Pass includes {plannerBundle.name} at no extra cost.</p>
      <div className="excel-status-actions">
        <PlannerExploreLink className="shop-primary" href={plannerShowcaseURL() + '?entry=post_purchase'}>Explore the Online Planner</PlannerExploreLink>
        <a href="/?entry=post_purchase#workspace/setup">See my Family Pass price</a>
      </div>
    </section>}
    {/* While an order is open, its payment is the only thing on the page; "Find a purchase" stays in the menu. */}
    {shop?.recovery && (!code || (error && !purchase)) && <Recovery />}
    {!shop?.recovery && !code && <p>Open the private link from your receipt or <a href="/contact">contact support</a> for help.</p>}
  </main>
}
