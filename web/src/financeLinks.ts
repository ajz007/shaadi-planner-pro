import { useEffect, useRef, useState } from 'react'
import type { Finance } from './WorkspaceFinance'

export type FinanceLinks = { budget: string; payments: string }

export const categoryKey = (category: string) => category.trim().toLowerCase()
// Page addresses may already carry the chosen layout.
export const withQuery = (href: string, name: string, value: string) =>
  href + (href.includes('?') ? '&' : '?') + name + '=' + encodeURIComponent(value)

export const displayDay = (value: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'))
// Vendor payments count as coming up this many days before they are due, here and on the agency dashboard.
export const dueSoonDays = 30
export const addDays = (day: string, days: number) => new Date(Date.parse(day + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10)

// The same figures on every finance page. What is owed is counted contract by contract, so it matches the contracts it links to.
export function financeTotals({ budgets, contracts }: Finance) {
  const owedIn = new Map<string, number>()
  const contractsIn = new Map<string, number>()
  for (const contract of contracts) {
    const key = categoryKey(contract.values[0])
    owedIn.set(key, (owedIn.get(key) ?? 0) + Math.max(0, contract.value - contract.paid))
    contractsIn.set(key, (contractsIn.get(key) ?? 0) + 1)
  }
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
  const imported = budgets.filter(row => row.paid > 0 && !contractsIn.has(categoryKey(row.category)))
  return {
    owedIn, contractsIn, imported, importedPaid: sum(imported.map(row => row.paid)),
    budget: sum(budgets.map(row => row.budget)), committed: sum(budgets.map(row => row.committed)),
    paid: sum(budgets.map(row => row.paid)), outstanding: sum([...owedIn.values()]),
  }
}

// List filters kept in the page address, so a total can link to its records and Back returns to them.
export function useLinkedFilters(ready: boolean) {
  const [, redraw] = useState(0)
  useEffect(() => {
    const update = () => redraw(count => count + 1)
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const [route, search] = window.location.hash.split('?')
  const params = new URLSearchParams(search)
  const show = params.get('show') ?? ''
  const category = params.get('category') ?? ''
  const list = useRef<HTMLDivElement>(null)
  const toList = () => {
    list.current?.focus({ preventScroll: true })
    list.current?.scrollIntoView({ block: 'start' })
  }
  const [linked] = useState(!!(show || category))
  useEffect(() => { if (ready && linked) toList() }, [ready, linked])
  function setFilters(next: { show?: string; category?: string }) {
    for (const [name, value] of Object.entries(next)) {
      if (value) params.set(name, value)
      else params.delete(name)
    }
    const query = params.toString()
    window.location.replace(route + (query && '?' + query))
  }
  return { show, category, setFilters, list, toList }
}
