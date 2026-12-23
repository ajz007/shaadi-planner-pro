import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { GuestRules } from './GuestFilters'

type GuestFilterSettings = { rules: GuestRules; search: string; sort: string }
type SavedGuestFilter = GuestFilterSettings & { name: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSavedGuestFilter(value: unknown): value is SavedGuestFilter {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim() || typeof value.search !== 'string' ||
    typeof value.sort !== 'string' || !['arrival', 'name', 'household'].includes(value.sort) || !isRecord(value.rules)) return false

  return Object.entries(value.rules).every(([field, rule]) => isRecord(rule) &&
    [rule.include, rule.exclude].every(values => values === undefined || Array.isArray(values) && values.every(item =>
      typeof item === 'string' && (field !== 'arrivalDate' || !item ||
        /^\d{4}-\d{2}-\d{2}$/.test(item) && Number.isFinite(Date.parse(item))))))
}

function readSavedFilters(key: string): SavedGuestFilter[] {
  const stored = localStorage.getItem(key)
  if (!stored) return []
  try {
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed.filter(isSavedGuestFilter) : []
  } catch {
    return []
  }
}

export function SavedGuestFilters({ weddingId, personId, canSave, disabled, current, onApply }: {
  weddingId: string
  personId: string
  canSave: boolean
  disabled: boolean
  current: GuestFilterSettings
  onApply: (settings: GuestFilterSettings) => void
}) {
  const key = 'shaadi-guest-filters:' + JSON.stringify([weddingId, personId])
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const [presets, setPresets] = useState(() => {
    try { return readSavedFilters(key) } catch { return [] }
  })
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return
      try { setPresets(readSavedFilters(key)) } catch { setPresets([]) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!canSave || !trimmed) return
    try {
      const latest = readSavedFilters(key)
      if (latest.some(preset => preset.name.toLowerCase() === trimmed.toLowerCase())) {
        setNotice('A filter with that name already exists.')
        return
      }
      const next = [...latest, { ...current, name: trimmed }]
      localStorage.setItem(key, JSON.stringify(next))
      setPresets(next)
      setName('')
      setNotice('Saved “' + trimmed + '”.')
    } catch {
      setNotice('Could not save the filter in this browser.')
    }
  }

  function remove(preset: SavedGuestFilter) {
    try {
      const next = readSavedFilters(key).filter(saved => saved.name !== preset.name)
      localStorage.setItem(key, JSON.stringify(next))
      setPresets(next)
      setNotice('Removed “' + preset.name + '”.')
      summary.current?.focus()
    } catch {
      setNotice('Could not remove the saved filter in this browser.')
    }
  }

  return <details ref={details} className="guest-saved-filters">
    <summary ref={summary}>Saved filters{presets.length > 0 && ' (' + presets.length + ')'}</summary>
    {presets.length > 0 && <ul>
      {presets.map(preset => <li key={preset.name}>
        <button type="button" className="focus-secondary" disabled={disabled} aria-label={'Apply saved filter: ' + preset.name}
          onClick={() => {
            onApply(preset)
            setNotice('')
            if (details.current) details.current.open = false
            summary.current?.focus()
          }}>{preset.name}</button>
        <button type="button" className="focus-secondary" aria-label={'Remove saved filter: ' + preset.name}
          onClick={() => remove(preset)}>Remove</button>
      </li>)}
    </ul>}
    {canSave ? <form onSubmit={save}>
      <label className="focus-field">Filter name
        <input value={name} maxLength={80} onChange={event => setName(event.target.value)} />
      </label>
      <button type="submit" className="focus-secondary" disabled={!name.trim()}>Save current filters</button>
      <p className="focus-note">Kept in this browser until you sign out.</p>
    </form> : <p className="focus-note">Set a filter, search, or sort order to save it.</p>}
    {notice && <p className="focus-note" role="status">{notice}</p>}
  </details>
}
