import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useWorkspaceData } from './WorkspaceData'
import { localDay } from './WorkspaceGuests'
import { useEditorFocus } from './useEditorFocus'
import { EmptyNotice, ErrorNotice, LoadingNotice, SavedNotice } from './Notices'
import { Icon } from './Icons'

type Person = { id: string; name: string }
type Weight = { personId: string; weight: number }
type Balance = { personId: string; paid: number; share: number; sent: number; received: number; net: number }
type Transfer = { from: string; to: string; amount: number }
type Settlement = Transfer & { id: string; date: string; notes: string; voided: boolean }
export type SettleUp = {
  people: Person[]; shares: Weight[]; overrides: Record<string, Weight[]>
  contracts: { id: string; vendor: string; category: string }[]; settlements: Settlement[]
  result: { balances: Balance[]; transfers: Transfer[]; unattributed: number; unshared: number }
}
type SettlementDraft = { from: string; to: string; amount?: number }

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const inr = (paise: number) => money.format(paise / 100)
const message = (error: unknown) => error instanceof Error ? error.message : 'Could not load who owes whom.'
const text = (data: FormData, name: string) => String(data.get(name) ?? '').trim()

export function WorkspaceSettleUp({ wedding, canEdit, paymentsHref }: {
  wedding: { id: string; name: string; timeZone: string }; canEdit: boolean; paymentsHref: string
}) {
  const { request, preview } = useWorkspaceData()
  const endpoint = '/weddings/' + wedding.id
  const [data, setData] = useState<SettleUp>()
  const [splitTarget, setSplitTarget] = useState<string>()
  const [weights, setWeights] = useState<Record<string, string>>({})
  const [settling, setSettling] = useState<SettlementDraft>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const { heading, returnTarget, fallback } = useEditorFocus(splitTarget ?? settling, busy)

  const load = useCallback(async (signal?: AbortSignal) => {
    const next = await request<SettleUp>(endpoint + '/settle-up', undefined, signal)
    if (!signal?.aborted) { setData(next); setError('') }
  }, [request, endpoint])
  const [attempt, setAttempt] = useState(0)
  const retry = () => { setError(''); setAttempt(count => count + 1) }
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal).catch(error => { if (!controller.signal.aborted) setError(message(error)) })
    return () => controller.abort()
  }, [load, attempt])

  const name = (id: string) => data?.people.find(person => person.id === id)?.name ?? 'Someone removed'
  const contractName = (id: string) => data?.contracts.find(contract => contract.id === id)?.vendor ?? 'A removed contract'

  async function save(path: string, body: object, done: string) {
    setBusy(true); setError(''); setFeedback('')
    try {
      await request(endpoint + '/finance/' + path, body)
      setSplitTarget(undefined); setSettling(undefined); setFeedback(done)
      try { await load() } catch { setData(undefined); setError('Saved. Refresh the page to see the latest balances.') }
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }

  function editSplit(target: string, trigger: HTMLElement) {
    if (!data) return
    returnTarget.current = trigger as HTMLButtonElement
    const current = target === 'default' ? data.shares : data.overrides[target] ?? []
    setWeights(Object.fromEntries(current.map(item => [item.personId, String(item.weight)])))
    setSettling(undefined); setError(''); setFeedback(''); setSplitTarget(target)
  }

  function submitSplit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!splitTarget || !data) return
    const shares = data.people.map(person => ({ personId: person.id, weight: Number(weights[person.id] || 0) }))
      .filter(item => item.weight > 0)
    void save('shares/' + splitTarget, { shares }, splitTarget === 'default' ? 'Split saved.' : 'Split for this vendor saved.')
  }

  function submitSettlement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void save('settlements/new', {
      from: text(form, 'from'), to: text(form, 'to'), amount: text(form, 'amount'), date: text(form, 'date'), notes: text(form, 'notes'),
    }, 'Settlement recorded.')
  }

  function startSettlement(draft: SettlementDraft, trigger: HTMLButtonElement) {
    returnTarget.current = trigger
    setSplitTarget(undefined); setError(''); setFeedback(''); setSettling(draft)
  }

  const result = data?.result
  const weightTotal = Object.values(weights).reduce((sum, value) => sum + Number(value || 0), 0)
  const overrideIds = Object.keys(data?.overrides ?? {})

  return <section aria-label="Settle Up">
    <div className="focus-heading"><div>
      <h2 className="workspace-section-title" ref={fallback} tabIndex={-1}>Settle Up</h2>
      <p>See who has paid vendors, each person's fair share and who owes whom.{!canEdit && ' View only.'}</p>
      <p className="focus-note">Shares are worked out on what has been paid so far, not on full contract values.
        Payments are recorded in <a href={paymentsHref}>Vendor Payments</a>.</p>
    </div>
      <div className="focus-actions">
        {canEdit && <button disabled={busy || preview || !data} onClick={event => editSplit('default', event.currentTarget)}>Set how costs are shared</button>}
        {canEdit && <button className="focus-secondary" disabled={busy || preview || !data || (data.people.length < 2)}
          onClick={event => startSettlement({ from: '', to: '' }, event.currentTarget)}>Record a settlement</button>}
      </div>
    </div>
    <ErrorNotice onRetry={data ? undefined : retry}>{error}</ErrorNotice><SavedNotice>{feedback}</SavedNotice>
    {!data && !error && <LoadingNotice>Working out balances…</LoadingNotice>}

    {canEdit && splitTarget && data && <form className="focus-card" key={splitTarget} onSubmit={submitSplit}>
      <h3 ref={heading} tabIndex={-1}>{splitTarget === 'default' ? 'How the wedding costs are shared' : 'Split for ' + contractName(splitTarget)}</h3>
      <p className="focus-note">{splitTarget === 'default'
        ? 'Give each person a number of shares. Equal numbers split evenly; 2 and 1 means one person carries twice as much. Leave 0 for people who are not sharing costs. For a bride’s and groom’s side split, give shares only to the people on each side.'
        : 'This vendor’s payments are shared this way instead of the wedding split. Set every share to 0 to go back to the wedding split.'}</p>
      <fieldset className="workspace-fields" disabled={busy}>
        <div className="focus-form-grid">{data.people.map(person => <label className="focus-field" key={person.id}>{person.name}
          <input type="number" min="0" max="1000" step="1" inputMode="numeric" value={weights[person.id] ?? ''} placeholder="0"
            onChange={event => setWeights(current => ({ ...current, [person.id]: event.target.value }))} />
          {weightTotal > 0 && Number(weights[person.id] || 0) > 0 && <small>{Math.round(Number(weights[person.id]) * 1000 / weightTotal) / 10}%</small>}
        </label>)}</div>
        <div className="focus-actions">
          <button><Icon name="check" />{busy ? 'Saving…' : 'Save split'}</button>
          <button type="button" className="focus-secondary" onClick={() => setWeights(Object.fromEntries(data.people.map(person => [person.id, '1'])))}>Everyone equal</button>
          <button type="button" className="focus-secondary" onClick={() => setWeights({})}>Clear</button>
          <button type="button" className="focus-secondary" onClick={() => setSplitTarget(undefined)}>Cancel</button>
        </div>
      </fieldset>
    </form>}

    {canEdit && settling && data && <form className="focus-card" key={settling.from + settling.to} onSubmit={submitSettlement}>
      <h3 ref={heading} tabIndex={-1}>Record a settlement</h3>
      <p className="focus-note">Record money one person has given another to even out what they paid vendors.</p>
      <fieldset className="workspace-fields" disabled={busy}>
        <div className="focus-form-grid">
          <label className="focus-field">Paid by<select name="from" required defaultValue={settling.from}>
            <option value="">Choose a person</option>{data.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <label className="focus-field">Paid to<select name="to" required defaultValue={settling.to}>
            <option value="">Choose a person</option>{data.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <label className="focus-field">Amount (INR)<input name="amount" type="number" required min="0.01" step="0.01"
            defaultValue={settling.amount ? settling.amount / 100 : undefined} /></label>
          <label className="focus-field">Date<input name="date" type="date" required defaultValue={localDay(wedding.timeZone)} /></label>
          <label className="focus-field">Notes<input name="notes" maxLength={500} /></label>
        </div>
        <div className="focus-actions"><button><Icon name="check" />{busy ? 'Saving…' : 'Save settlement'}</button>
          <button type="button" className="focus-secondary" onClick={() => setSettling(undefined)}>Cancel</button></div>
      </fieldset>
    </form>}

    {data && result && <>
      {result.unattributed > 0 && <p className="focus-note">{inr(result.unattributed)} has been paid to vendors with no payer recorded, so it is left out
        here. {canEdit ? <>Set who paid it in <a href={paymentsHref}>Vendor Payments</a>.</> : 'The organizer can set who paid it.'}</p>}
      {result.unshared > 0 && <p className="focus-note">{inr(result.unshared)} paid towards vendors has no split yet, so each payer is carrying
        their own payments.{canEdit && ' Set how costs are shared to see who owes whom.'}</p>}

      <div className="focus-card">
        <h3>Who owes whom</h3>
        {result.transfers.length === 0
          ? <EmptyNotice>{result.balances.some(balance => balance.paid > 0) ? 'Everyone is settled up.' : 'No vendor payments with a payer yet.'}</EmptyNotice>
          : result.transfers.map(transfer => <div className="focus-item" key={transfer.from + transfer.to}>
            <span><strong>{name(transfer.from)} pays {name(transfer.to)} {inr(transfer.amount)}</strong></span>
            {canEdit && <button className="focus-secondary" disabled={busy || preview}
              onClick={event => startSettlement(transfer, event.currentTarget)}>Mark settled</button>}
          </div>)}
      </div>

      {result.balances.length > 0 && <div className="table-scroll" tabIndex={0} role="region" aria-label="Balances by person">
        <table className="imported-records"><thead><tr>
          <th>Person</th><th>Paid vendors</th><th>Fair share</th><th>Settlements</th><th>Balance</th>
        </tr></thead><tbody>{result.balances.map(balance => <tr key={balance.personId}>
          <td>{name(balance.personId)}</td><td>{inr(balance.paid)}</td><td>{inr(balance.share)}</td>
          <td>{balance.sent || balance.received ? [balance.sent && 'Gave ' + inr(balance.sent), balance.received && 'Got ' + inr(balance.received)]
            .filter(Boolean).join(' · ') : '—'}</td>
          <td><strong>{balance.net > 0 ? 'Gets back ' + inr(balance.net) : balance.net < 0 ? 'Owes ' + inr(-balance.net) : 'Settled up'}</strong></td>
        </tr>)}</tbody></table>
      </div>}

      <div className="focus-card">
        <h3>How costs are shared</h3>
        {data.shares.length === 0 ? <EmptyNotice>No split set yet.</EmptyNotice>
          : <p>{data.shares.map(share => name(share.personId) + ' ' + share.weight).join(' · ')} shares</p>}
        {overrideIds.map(id => <div className="focus-item" key={id}>
          <span><strong>{contractName(id)}</strong><small>{data.overrides[id].map(share => name(share.personId) + ' ' + share.weight).join(' · ')} shares</small></span>
          {canEdit && <button className="focus-secondary" disabled={busy || preview} onClick={event => editSplit(id, event.currentTarget)}>Change</button>}
        </div>)}
        {canEdit && data.contracts.length > 0 && <label className="focus-field">Split one vendor differently
          <select value="" disabled={busy || preview} onChange={event => { if (event.target.value) editSplit(event.target.value, event.currentTarget) }}>
            <option value="">Choose a vendor</option>
            {data.contracts.filter(contract => !data.overrides[contract.id]).map(contract =>
              <option key={contract.id} value={contract.id}>{contract.vendor} · {contract.category}</option>)}
          </select></label>}
      </div>

      {data.settlements.length > 0 && <details className="focus-card">
        <summary>Settlement history</summary>
        {data.settlements.map(item => <div className="focus-item" key={item.id}>
          <span><strong>{name(item.from)} paid {name(item.to)} {inr(item.amount)} · {item.date}{item.voided && ' · Voided'}</strong>
            {item.notes && <small>{item.notes}</small>}</span>
          {canEdit && !item.voided && <button className="focus-secondary" disabled={busy || preview} onClick={() => {
            if (window.confirm('Void this settlement? It will remain visible in the history.')) {
              void save('settlements/' + item.id, { voidSettlement: true }, 'Settlement voided.')
            }
          }}>Void</button>}
        </div>)}
      </details>}
    </>}
  </section>
}
