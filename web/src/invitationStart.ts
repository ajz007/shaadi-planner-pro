// The public invitations page keeps the visitor's choice here until they have
// signed in. It is the only part of the draft stored before sign-in.
export const invitationStartKey = 'shaadi-invitation-start'
// design is the template's name, so the sign-in page needn't load the designs to show it.
export type InvitationStart = { bride: string; groom: string; date: string; template: string; palette: string; design?: string }

// The design and names waiting to be saved, for the sign-in page. Undefined when there are none.
export function waitingInvitation(): { design: string; couple: string } | undefined {
  try {
    const start = JSON.parse(localStorage.getItem(invitationStartKey) ?? 'null') as Partial<InvitationStart> | null
    if (!start || typeof start.template !== 'string') return undefined
    const text = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 56) : ''
    const bride = text(start.bride), groom = text(start.groom)
    return { design: text(start.design), couple: bride && groom ? bride + ' & ' + groom : '' }
  } catch { return undefined }
}
