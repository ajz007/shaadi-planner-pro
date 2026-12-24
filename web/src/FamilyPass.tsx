import { rememberGuideCreation } from './shopAnalytics'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './family-pass.css'
import { productByID, rupees, WeddingPrice, type WeddingQuote } from './Shop'
import { marketingChoice, attribution } from './shopMeta'
import { workspaceRequest } from './WorkspaceData'
import { trackFunnel } from './funnel'
import { optionsFor, templates, type InvitationContent, type InvitationPerson } from './invitation/model'
import { askToSave, readInvitationStart, saveAsked } from './invitationStart'
import { WorkspaceImport } from './WorkspaceImport'
import { focusLink } from './FocusPages'
import { markFirstVideo, useWeddingDraft, WeddingDetailsFields, WeddingInvitationPreview } from './WeddingInvitationPreview'

type Status = { quote: WeddingQuote; available: boolean; onSale: boolean; testCodeRequired: boolean; bundleProduct?: string; orderCode?: string }
const checkoutURL = (code: string) => '/shop/purchase#' + code
// The account's weddings, as the wedding list has them.
type OwnWedding = { id: string; name: string; role: string; plan?: 'family' | 'invitation'; paid?: boolean; exportOnly?: boolean }
const studioLink = (id: string) => '#workspace/' + id + '/' + focusLink('Digital Invitation').slice(7)

export function FamilyPass({ accountId, onCreated, invitationPack = false, weddings: ownWeddings }: {
  accountId: string; onCreated: (id: string, section?: string) => Promise<void>
  weddings?: OwnWedding[]
  // Offer a free invitation-only wedding beside the Family Pass.
  invitationPack?: boolean
}) {
  const weddings = ownWeddings ?? []
  const { draft, valid, change, clear } = useWeddingDraft(accountId)
  // What they wrote in the public editor before signing in.
  const [edits, setEdits] = useState(() => readInvitationStart()?.edits)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [status, setStatus] = useState<Status>()
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  // The free invitation's own error, so a refused invitation doesn't show under the Family Pass too.
  const [inviteError, setInviteError] = useState('')
  const [busy, setBusy] = useState(false)
  const bundle = productByID(status?.bundleProduct)
  const passReady = status?.available === true
  const free = Boolean(status?.quote?.listAmount) && status?.quote?.amount === 0
  const chosen = draft.template ? templates.find(template => template.id === draft.template) : undefined

  useEffect(() => {
    const controller = new AbortController()
    workspaceRequest<Status>('/family-pass', undefined, controller.signal)
      .then(setStatus).catch(failure => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [accountId, revision])

  async function purchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const result = await workspaceRequest<Status>('/family-pass', { claimFree: free, expectedAmount: status?.quote.amount, email: form.get('email') ?? '', testAccess: form.get('testAccess') ?? '', meta: marketingChoice() === 'yes' ? attribution() : undefined })
      if (result.available) { setStatus(result); setBusy(false) }
      else if (result.orderCode) window.location.assign(checkoutURL(result.orderCode))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Checkout could not start.')
      setBusy(false)
    }
  }

  async function finish(id: string, section?: string) {
    clear()
    setEdits(undefined)
    await onCreated(id, section)
    // The parent stays mounted when navigating between weddings.
    setStatus(undefined)
    setRevision(current => current + 1)
  }

  async function create(invitationOnly = false) {
    const fail = invitationOnly ? setInviteError : setError
    setBusy(true)
    setError('')
    setInviteError('')
    // A name changed on this page drops the cover name that went with the old one.
    const person = (who: InvitationPerson, name: string) => who.name.trim() === name.trim() ? who : { ...who, name, shortName: '' }
    try {
      const result = await workspaceRequest<{ id: string }>('/weddings', {
        name: draft.bride.trim() + ' & ' + draft.groom.trim(), date: draft.date, timeZone: 'Asia/Kolkata',
        draft: { bride: draft.bride, groom: draft.groom, function: draft.function, functionTime: draft.functionTime, timeUnknown: !draft.timeSet,
          template: draft.template, palette: draft.palette,
          ...(edits ? { content: { ...edits.content, bride: person(edits.content.bride, draft.bride), groom: person(edits.content.groom, draft.groom) }, options: edits.options, venue: edits.venue } : {}) },
        ...(invitationOnly ? { plan: 'invitation' } : {}),
      })
      trackFunnel('wedding_created')
      rememberGuideCreation()
      // Came for the invitation: show them a video of it first.
      if (draft.template || invitationOnly) markFirstVideo(result.id)
      // A design chosen on the invitations page, or an invitation-only
      // wedding, opens straight in the studio.
      await finish(result.id, draft.template || invitationOnly ? 'Digital Invitation' : undefined)
    } catch (failure) {
      fail(failure instanceof Error ? failure.message : 'The wedding could not be created.')
    } finally {
      setBusy(false)
    }
  }

  function submitSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (valid && !busy) void create()
  }

  // Visitors who chose a design on the invitations page came for the
  // invitation, so it comes first and opens ready to fill in.
  const invitationFirst = invitationPack && Boolean(chosen)
  const [invitationOpen, setInvitationOpen] = useState(invitationFirst)
  // Below the invitation, the Family Pass starts folded to one line on phones, so the invitation stays the clear next step.
  const [passOpen, setPassOpen] = useState(() => !invitationFirst || typeof window.matchMedia !== 'function'
    || window.matchMedia('(min-width: 46rem)').matches)
  // One free invitation draft per account: someone who has one is sent back to it, where the names, date
  // and design can all still change. A wedding with the planner already includes the invitation studio.
  const draftWedding = weddings.find(wedding => wedding.plan === 'invitation' && wedding.paid === false && wedding.role === 'owner' && !wedding.exportOnly)
  const plannerWedding = weddings.find(wedding => wedding.plan !== 'invitation' && !wedding.exportOnly
    && (wedding.role === 'owner' || wedding.role === 'co-organizer'))
  // They pressed Save in the editor and signed in: save it without asking for the same details again.
  // An account with a Family Pass to use, or a wedding already, chooses for itself below.
  const saved = useRef(false)
  const saveNow = Boolean(edits) && saveAsked() && invitationPack && valid && ownWeddings !== undefined && status?.available === false && !draftWedding && !plannerWedding
  useEffect(() => {
    if (!saveNow || saved.current) return
    saved.current = true
    askToSave(false)
    void create(true)
  }, [saveNow]) // eslint-disable-line react-hooks/exhaustive-deps

  // One free draft per account: put what they just made into the one they have.
  // Its date, functions, photo and contacts stay.
  async function replaceDraft(id: string) {
    if (!edits) return
    setBusy(true)
    setInviteError('')
    try {
      const path = '/weddings/' + id + '/guest-rsvp/invitation'
      const current = await workspaceRequest<{ content: InvitationContent; revision: number }>(path)
      const { contacts, couplePhoto, events } = current.content
      await workspaceRequest(path, { revision: current.revision, content: { ...edits.content, contacts, couplePhoto, events },
        template: { id: draft.template, options: chosen ? optionsFor(chosen, edits.options) : {} } })
      clear()
      window.location.assign(studioLink(id))
    } catch (failure) {
      setInviteError(failure instanceof Error ? failure.message : 'The invitation could not be saved.')
      setBusy(false)
    }
  }
  const invitationOnly = invitationPack && <section className="focus-card family-pass-invitation" aria-labelledby="family-pass-invitation-title">
    <h2 id="family-pass-invitation-title">{draftWedding ? 'Continue your invitation' : invitationFirst ? 'Start your invitation' : 'Just need the invitation?'}</h2>
    {draftWedding ? <>
      <p>You’re already designing a free invitation for <strong>{draftWedding.name}</strong>. Carry on there: you can still change the names,
        date and design{chosen ? <>, including switching to <strong>{chosen.name}</strong></> : ''}.</p>
      <div className="focus-actions"><a className="package-button" href={studioLink(draftWedding.id)}>Continue designing</a>
        {edits && chosen && <button type="button" className="focus-secondary" disabled={busy} onClick={() => {
          if (window.confirm('Replace the names, wording and design in ' + draftWedding.name + ' with the invitation you just made? Its date, functions, photo and contacts stay.')) void replaceDraft(draftWedding.id)
        }}>{busy ? 'Saving…' : 'Use the one I just made'}</button>}</div>
      {inviteError && <p role="alert">{inviteError}</p>}
      <p className="family-pass-aside">Making invitations for two couples? Get the Invitation Pack for this one when it’s ready, and
        you can start the next one free.</p>
    </> : <>
    {plannerWedding && <div className="family-pass-included">
      <p><strong>{plannerWedding.name}</strong> already includes the invitation studio and WhatsApp videos with its Family Pass.</p>
      <a className="package-button" href={studioLink(plannerWedding.id)}>Open its invitation studio</a>
      <p className="family-pass-aside">Making one for another couple? Start a separate invitation below.</p>
    </div>}
    {invitationFirst && chosen && <p className="family-pass-chosen">You chose <strong>{chosen.name}</strong>. {edits ? 'Everything you wrote comes with it.' : 'Add your wedding details to start designing.'}</p>}
    <p>Design it free: try every design with your names and functions, and watch preview videos. Get the Invitation Pack only when you’re
      ready to publish and send it. Guest lists and household RSVPs stay with the Family Pass.</p>
    {!invitationOpen ? <button type="button" className="focus-secondary" onClick={() => setInvitationOpen(true)}>Start my free invitation</button>
      : <form onSubmit={event => { event.preventDefault(); if (valid && !busy) void create(true) }}>
        <fieldset className="workspace-fields" disabled={busy}>
          <WeddingDetailsFields draft={draft} change={change} />
          <div className="focus-actions"><button disabled={!valid || busy}>{busy ? edits ? 'Saving your invitation…' : 'Starting…' : edits ? 'Save my invitation' : 'Start designing'}</button></div>
        </fieldset>
        {inviteError && <p role="alert">{inviteError}</p>}
      </form>}
    </>}
  </section>

  if (passReady) return <>
    <section className="focus-card">
      <h2>Create your wedding</h2>
      <p>Your Family Pass is ready. Enter your wedding details to start from scratch.</p>
      {chosen && <p>Your invitation will start with the <strong>{chosen.name}</strong> design. You can change it at any time.</p>}
      <form onSubmit={submitSetup}>
        <fieldset className="workspace-fields" disabled={busy}>
          <WeddingDetailsFields draft={draft} change={change} />
          <div className="focus-actions"><button disabled={!valid || busy}>{busy ? 'Creating wedding…' : 'Create wedding'}</button></div>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
    {invitationOnly}
    <WorkspaceImport onCreated={finish} />
  </>

  return <div className="family-pass-entry">
    {invitationFirst && <>{invitationOnly}<p className="family-pass-or"><span>or</span></p></>}
    {invitationFirst && !passOpen ? <section className="focus-card family-pass-checkout family-pass-folded">
      <h2>Plan the whole wedding: Family Pass {status?.quote && <>· <WeddingPrice quote={status.quote} /></>}</h2>
      <p>Guest lists, household RSVPs, rooms, pickups and budget with your family, with the invitation included.</p>
      <button type="button" className="focus-secondary" onClick={() => setPassOpen(true)}>See the Family Pass</button>
      {error && <p role="alert">{error}</p>}
    </section> : <section className="focus-card family-pass-checkout">
      <h2>{invitationFirst ? 'Plan the whole wedding: Family Pass' : 'Family Pass'} {status?.quote && <>· <WeddingPrice quote={status.quote} /></>}</h2>
      {chosen && !invitationFirst && <p className="family-pass-chosen">You chose <strong>{chosen.name}</strong>. It’s ready in your invitation studio, with your WhatsApp videos, as soon as your wedding is set up.</p>}
      {status?.quote?.discountPercent ? <p>First-wedding offer. Additional weddings cost {rupees(status.quote.listAmount)} each.</p> : <p>One Family Pass creates one online wedding planner.</p>}
      <p>Share invitations, collect RSVPs, and coordinate your guest list, rooms, pickups and budget with your family.</p>
      {bundle && <p><strong>{bundle.name} included at no extra cost.</strong>{bundle.slug === 'complete' &&
        ' Get the Excel planner, vendor negotiation toolkit, and WhatsApp and RSVP message templates.'}{bundle.slug === 'all-in-one' &&
        ' Get the Excel planner, vendor negotiation toolkit, WhatsApp and RSVP message templates, and Sangeet Host Kit PRO.'}</p>}
      {!status && !error && <p role="status">Checking your Family Pass.</p>}
      {status?.orderCode ? <a className="package-button" href={checkoutURL(status.orderCode)}>Return to checkout or check payment</a> :
        free ? <form onSubmit={event => void purchase(event)}>
          <button disabled={busy}>Start my free wedding</button>
        </form> : status?.onSale ? <form className="workspace-fields" onSubmit={event => void purchase(event)}>
          <p>Access lasts through the 90th day after your wedding. Read the <a href="/terms" target="_blank" rel="noreferrer">terms</a> and <a href="/refunds" target="_blank" rel="noreferrer">refund policy</a> before payment.</p>
          <label className="focus-field">Receipt email<input name="email" type="email" required maxLength={254} /></label>
          {status.testCodeRequired && <label className="focus-field">Private test checkout code<input name="testAccess" type="password" required /></label>}
          <button disabled={busy}>Continue to payment · {rupees(status.quote.amount)}</button>
        </form> : status && <p>Family Pass sales are currently paused.</p>}
      {error && <p role="alert">{error}</p>}
      <p><a href="/contact">Get purchase help</a></p>
    </section>}
    {!invitationFirst && invitationOnly}
    <section className="focus-card family-pass-preview" aria-label="Optional invitation preview">
      <button type="button" className="focus-secondary" aria-expanded={previewOpen} aria-controls="family-pass-preview"
        onClick={() => setPreviewOpen(open => !open)}>
        {previewOpen ? 'Hide invitation preview' : 'Want a quick invitation preview before setup?'}
      </button>
      <div id="family-pass-preview" hidden={!previewOpen}>
        {previewOpen && <WeddingInvitationPreview draft={draft} valid={valid} change={change} />}
      </div>
    </section>
  </div>
}
