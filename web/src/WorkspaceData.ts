import { createContext, useContext, useMemo } from 'react'

type WorkspaceFetch = (url: string, options?: RequestInit) => Promise<Response>
const liveFetch: WorkspaceFetch = (url, options) => fetch(url, options)

export const WorkspacePreview = createContext<WorkspaceFetch | null>(null)

export function useWorkspaceData() {
  const preview = useContext(WorkspacePreview)
  const fetchWorkspace = preview ?? liveFetch
  return useMemo(() => ({
    preview: preview !== null,
    fetchWorkspace,
    request: createWorkspaceRequest(fetchWorkspace),
  }), [preview, fetchWorkspace])
}

function createWorkspaceRequest(fetchWorkspace: WorkspaceFetch) {
  return async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const result = await fetchWorkspace('/api/workspace' + path, body === undefined ? { signal } : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (result.status === 204) return undefined as T
    // A proxy in front of the app can answer with an HTML error page.
    const data = await result.json().catch(() => ({}))
    if (!result.ok) {
      const message = data.error || 'The workspace request could not be completed.'
      throw result.status >= 400 && result.status < 500 ? new WorkspaceRefused(message, result.status) : new Error(message)
    }
    return data
  }
}

// The server refused (signed out, removed or access ended), as opposed to a
// dropped connection or a server fault, where what's on screen can stay.
export class WorkspaceRefused extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export const workspaceRequest = createWorkspaceRequest(liveFetch)
