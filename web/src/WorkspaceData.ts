import { createContext, useContext, useMemo } from 'react'

export type WorkspaceFetch = (url: string, options?: RequestInit) => Promise<Response>
const liveFetch: WorkspaceFetch = (url, options) => fetch(url, options)

export const WorkspacePreview = createContext<WorkspaceFetch | null>(null)

// Where an agency's pages link to. The public agency demo leads to its own copies of them.
export type AgencyLinks = { agency: string; wedding: string; client: string }
const liveLinks: AgencyLinks = { agency: '#professional', wedding: '/#workspace/', client: '/#client-portal' }
export const AgencyPreview = createContext<AgencyLinks | null>(null)

export function useWorkspaceData() {
  const preview = useContext(WorkspacePreview)
  const agencyPreview = useContext(AgencyPreview)
  const fetchWorkspace = preview ?? liveFetch
  return useMemo(() => ({
    preview: preview !== null,
    agencyPreview: agencyPreview !== null,
    links: agencyPreview ?? liveLinks,
    fetchWorkspace,
    request: createWorkspaceRequest(fetchWorkspace),
  }), [preview, agencyPreview, fetchWorkspace])
}

function createWorkspaceRequest(fetchWorkspace: WorkspaceFetch) {
  return async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const result = await fetchWorkspace('/api/workspace' + path, body === undefined ? { signal } : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch((failure: unknown) => {
      // The browser's own words for this ("Failed to fetch") don't say what to do.
      throw failure instanceof TypeError ? new Error('Could not reach the planner. Check your connection and try again.') : failure
    })
    if (result.status === 204) return undefined as T
    // A proxy in front of the app can answer with an HTML error page.
    const data = await result.json().catch(() => ({}))
    if (!result.ok) {
      const message = data.error || 'The workspace request could not be completed.'
      throw refusals.includes(result.status) ? new WorkspaceRefused(message, result.status) : new Error(message)
    }
    return data
  }
}

// Signed out, removed, or access ended. Anything else (a dropped connection, a
// server fault, too many requests) may pass, so what's on screen can stay.
const refusals = [401, 403, 404, 410]
export class WorkspaceRefused extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export const workspaceRequest = createWorkspaceRequest(liveFetch)
export type Request = typeof workspaceRequest
