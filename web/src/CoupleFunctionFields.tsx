import type { CouplePageContent } from './couple/model'
import type { Plan } from './Workspace'

// What a line could look like. These are only shown inside empty boxes and are never saved.
const examples: [RegExp, string][] = [
  [/haldi/i, 'Wear yellow you never want to see again.'],
  [/mehn?di/i, 'Short sleeves. Your arms will be busy.'],
  [/sangeet|cocktail|garba|dj/i, 'Wear something you can dance and fall in.'],
  [/reception/i, 'Dress sharp, but leave room for dinner.'],
]
const otherExample = 'Wear your best, and guard your own shoes.'

export function CoupleFunctionFields({ page, functions, timeZone, onChange }: {
  page: CouplePageContent; functions: Plan['functions']; timeZone: string; onChange: (change: Partial<CouplePageContent>) => void
}) {
  const when = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone })
  return <section className="focus-card">
    <h2>Functions and what to wear</h2>
    <label className="focus-field focus-check"><span><input type="checkbox" checked={!!page.functions} onChange={event => onChange({ functions: event.target.checked })} /> Show each family its functions</span></label>
    <p className="focus-note">A family sees only the functions it is invited to, with the time and venue from your plan. Your public link leaves all of this out.</p>
    {page.functions && (functions.length ? functions.map(fn => <label className="focus-field" key={fn.id}>What to wear for {fn.name}
      <input value={page.wear?.[fn.id] ?? ''} maxLength={120} placeholder={examples.find(([name]) => name.test(fn.name))?.[1] ?? otherExample}
        onChange={event => onChange({ wear: { ...page.wear, [fn.id]: event.target.value } })} />
      <small>{when.format(new Date(fn.startsAt))}{fn.familyOnly && ' · Family only'}</small></label>)
      : <p className="focus-note">You haven’t added any functions yet. Once you do, you can write what to wear here.</p>)}
  </section>
}
