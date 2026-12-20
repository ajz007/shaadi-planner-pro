import type { InvitationContent, OptionValues } from './invitation/model'

// The public invitations page and the editor there keep the visitor's
// invitation here until they have signed in. Nothing of it is sent before.
export const invitationStartKey = 'shaadi-invitation-start'
// The one function in an invitation made before signing in. The server gives
// it its own id (guestFunctionID in internal/workspace/workspace.go).
export const guestFunctionId = '00000000-0000-4000-8000-000000000001'

// What the visitor wrote in the editor. timeSet: they chose the time
// themselves; until then guests read "Time to be announced".
export type GuestEdits = { content: InvitationContent; options: OptionValues; function: string; functionTime: string; timeSet: boolean; venue: string }
// design is the template's name, so the sign-in page needn't load the designs to show it.
export type InvitationStart = { bride: string; groom: string; date: string; template: string; palette: string; design?: string; edits?: GuestEdits }

export function readInvitationStart(): InvitationStart | undefined {
  try {
    const start = JSON.parse(localStorage.getItem(invitationStartKey) ?? 'null') as Partial<InvitationStart> | null
    if (!start || typeof start.template !== 'string') return undefined
    const text = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 56) : ''
    const edits = start.edits
    return { bride: text(start.bride), groom: text(start.groom), date: text(start.date), template: start.template, palette: text(start.palette),
      design: text(start.design), ...(edits && edits.content?.bride && edits.content.groom && typeof edits.function === 'string' ? { edits } : {}) }
  } catch { return undefined }
}

export function saveInvitationStart(start: InvitationStart) {
  try {
    localStorage.setItem(invitationStartKey, JSON.stringify(start))
    return true
  } catch { return false }
}

// Set by the editor's Save button, for this tab only. Without it, someone who
// left a draft here and signs in for something else, such as a Family Pass,
// isn't given a wedding they didn't ask for.
const saveKey = 'shaadi-invitation-save'
export function askToSave(asked: boolean) {
  try {
    if (asked) sessionStorage.setItem(saveKey, '1')
    else sessionStorage.removeItem(saveKey)
  } catch { /* Setup shows its Save button instead. */ }
}
export function saveAsked() {
  try { return sessionStorage.getItem(saveKey) === '1' } catch { return false }
}

// The design and names waiting to be saved, for the sign-in page. Undefined when there are none.
export function waitingInvitation(): { design: string; couple: string; edited: boolean } | undefined {
  const start = readInvitationStart()
  return start && { design: start.design ?? '', couple: start.bride && start.groom ? start.bride + ' & ' + start.groom : '', edited: Boolean(start.edits) }
}
