// Sends one household's change to the couple page, and answers with the server's
// reply or with what went wrong.
export async function coupleRequest<T>(token: string, path: string, body: object): Promise<{ reply: T; problem?: undefined } | { problem: string }> {
  try {
    const response = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
      body: JSON.stringify({ token, ...body }) })
    // A refusal such as too many wishes explains itself.
    if (response.status === 409) return { problem: (await response.json() as { error: string }).error }
    if (response.status === 404) return { problem: 'The couple’s page has changed. Open it again from your invitation.' }
    if (!response.ok) return { problem: 'That didn’t go through. Try again in a minute.' }
    return { reply: await response.json() as T }
  } catch { return { problem: 'That didn’t go through. Check your connection and try again.' } }
}
