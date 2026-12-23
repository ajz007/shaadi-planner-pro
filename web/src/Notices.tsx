import type { ReactNode } from 'react'

// The messages every wedding page shares, so an error, a save, a wait or an
// empty list looks and reads the same wherever it appears.

export function ErrorNotice({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  if (!children) return null
  return <div className="notice-error"><p role="alert">{children}</p>
    {onRetry && <button type="button" className="focus-secondary" onClick={onRetry}>Try again</button>}</div>
}

export function SavedNotice({ children }: { children: ReactNode }) {
  return children ? <p role="status" className="notice-saved">{children}</p> : null
}

// Something to do next, when nothing was saved and nothing went wrong.
export function HintNotice({ children }: { children: ReactNode }) {
  return children ? <p role="status" className="notice-hint">{children}</p> : null
}

export function LoadingNotice({ children }: { children: ReactNode }) {
  return <p role="status" className="notice-loading">{children}</p>
}

export function EmptyNotice({ children }: { children: ReactNode }) {
  return <p className="notice-empty">{children}</p>
}
