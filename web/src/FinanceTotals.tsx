import { categoryKey, financeTotals, withQuery } from './financeLinks'
import type { FinanceLinks } from './financeLinks'
import type { Finance } from './WorkspaceFinance'

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const count = (number: number, one: string, many: string) => number + ' ' + (number === 1 ? one : many)

// Budget, committed, paid, outstanding and remaining, each opening the records behind it.
export function FinanceTotals({ finance, links, onOpen }: { finance: Finance; links: FinanceLinks; onOpen: () => void }) {
  const totals = financeTotals(finance)
  const { budgets, contracts } = finance
  const budgeted = budgets.filter(row => row.budget > 0).length
  const over = budgets.filter(row => row.committed > row.budget).length
  const paid = contracts.filter(contract => contract.paid > 0).length
  const owing = contracts.filter(contract => contract.value > contract.paid).length
  const importedOnly = !paid && totals.imported.length > 0
  const items = [
    { label: 'Category budget', value: totals.budget, records: budgeted,
      detail: count(budgeted, 'category with a budget', 'categories with a budget'), href: withQuery(links.budget, 'show', 'budgeted') },
    { label: 'Committed', value: totals.committed, records: contracts.length,
      detail: count(contracts.length, 'contract', 'contracts'), href: links.payments },
    importedOnly ? { label: 'Paid', value: totals.paid, records: totals.imported.length,
      detail: count(totals.imported.length, 'imported category', 'imported categories'), href: withQuery(links.budget, 'show', 'imported') }
      : { label: 'Paid', value: totals.paid, records: paid,
        detail: count(paid, 'contract with payments', 'contracts with payments'), href: withQuery(links.payments, 'show', 'paid') },
    { label: 'Outstanding', value: totals.outstanding, records: owing,
      detail: count(owing, 'contract still owing', 'contracts still owing'), href: withQuery(links.payments, 'show', 'unpaid') },
    { label: 'Budget remaining', value: totals.budget - totals.committed, records: budgets.length,
      detail: over ? count(over, 'category over budget', 'categories over budget') : budgets.length ? 'No category over budget' : 'No categories',
      href: over ? withQuery(links.budget, 'show', 'over') : links.budget },
  ]
  return <dl className="focus-summary finance-totals">{items.map(item => <div key={categoryKey(item.label)}>
    <dt>{item.label}</dt><dd>{money.format(item.value / 100)}
      <small>{item.records ? <a href={item.href} onClick={event => {
        // A total for the page already open only changes its list.
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && item.href.split('?')[0] === window.location.hash.split('?')[0]) onOpen()
      }}>{item.detail}</a> : item.detail}</small></dd>
  </div>)}</dl>
}
