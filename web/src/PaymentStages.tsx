import { displayDay } from './financeLinks'

export type Stage = { label: string; amount: number; due: string }
export type Due = { label: string; amount: number; left: number; due: string | null }
export type StageInput = { label: string; amount: string; due: string }

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const inr = (paise: number) => money.format(paise / 100)
const paise = (amount: string) => Math.round(Number(amount) * 100) || 0
const maxStages = 12

export const dueLabel = (due: Due, staged: boolean) => due.label || (staged || due.left < due.amount ? 'Balance' : 'Full amount')
export const stageInputs = (stages: Stage[]): StageInput[] =>
  stages.map(stage => ({ label: stage.label, amount: String(stage.amount / 100), due: stage.due }))
export const stagesTotal = (stages: StageInput[]) => stages.reduce((sum, stage) => sum + paise(stage.amount), 0)
// More than the contract is worth can't be saved.
export const stagesExceed = (stages: StageInput[], value: string) => stagesTotal(stages) > paise(value)

export function StageFields({ stages, value, onChange }: { stages: StageInput[]; value: string; onChange: (stages: StageInput[]) => void }) {
  const change = (index: number, next: Partial<StageInput>) => onChange(stages.map((stage, i) => i === index ? { ...stage, ...next } : stage))
  const left = paise(value) - stagesTotal(stages)
  return <fieldset className="payment-stages">
    <legend>Payment stages</legend>
    <p className="focus-note">Optional. Add an advance and instalments, each with its own due date.</p>
    {stages.map((stage, i) => <div className="payment-stage" key={i} role="group" aria-label={'Stage ' + (i + 1)}>
      <label className="focus-field">Stage<input required maxLength={120} value={stage.label} onChange={event => change(i, { label: event.target.value })} /></label>
      <label className="focus-field">Amount (INR)<input required type="number" min="0.01" step="0.01" value={stage.amount} onChange={event => change(i, { amount: event.target.value })} /></label>
      <label className="focus-field">Due date<input required type="date" value={stage.due} onChange={event => change(i, { due: event.target.value })} /></label>
      <button type="button" className="focus-secondary" onClick={() => onChange(stages.filter((_, other) => other !== i))}>Remove<span className="focus-sr-only"> {stage.label || 'stage ' + (i + 1)}</span></button>
    </div>)}
    {stages.length < maxStages && <button type="button" className="focus-secondary"
      onClick={() => onChange([...stages, { label: stages.length ? 'Instalment ' + (stages.length + 1) : 'Advance', amount: '', due: '' }])}>Add a stage</button>}
    {stages.length > 0 && <p role="status" className={left < 0 ? 'payment-late' : 'focus-note'}>{left < 0
      ? 'The stages add up to ' + inr(-left) + ' more than the contract value.'
      : left ? inr(left) + ' is left for the final due date.' : 'The stages cover the whole contract.'}</p>}
  </fieldset>
}

// The next amount to pay on a contract, and whether it is late.
export function NextDue({ schedule, staged, today }: { schedule: Due[]; staged: boolean; today: string }) {
  const next = schedule.find(due => due.left > 0)
  if (!next?.due) return null
  const late = next.due < today
  return <p className={late ? 'payment-late' : undefined}>{late ? 'Late' : next.due === today ? 'Due today' : 'Next due'}: {inr(next.left)} · {dueLabel(next, staged)} · {displayDay(next.due)}</p>
}

export function PaymentSchedule({ schedule, today }: { schedule: Due[]; today: string }) {
  return <ul className="payment-schedule">{schedule.map((due, i) => <li key={i}>
    <strong>{dueLabel(due, true)}</strong> · {inr(due.amount)} · {due.due ? displayDay(due.due) : 'No due date'} · {!due.left ? 'Paid'
      : <span className={due.due && due.due < today ? 'payment-late' : undefined}>{due.left < due.amount ? inr(due.left) + ' left' : 'Not paid'}{due.due && due.due < today && ', late'}</span>}
  </li>)}</ul>
}
