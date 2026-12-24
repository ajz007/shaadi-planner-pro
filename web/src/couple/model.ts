import { coupleNames } from '../invitation/names'
import type { InvitationContent } from '../invitation/model'

// The couple page's content. It mirrors couplePage in
// internal/workspace/workspace_couple_page.go, which also sets the limits.
export type CoupleLook = 'bun' | 'long' | 'beard' | 'short' | 'turban'
export type CoupleFact = { label: string; said: string; truth: string }
export type CouplePerson = { name: string; city: string; look: CoupleLook; skin: number; facts: CoupleFact[] }
export type CouplePageContent = {
  bride: CouplePerson; groom: CouplePerson; brideFirst: boolean; headline: string; welcome: string; place: string
}

export const maxFacts = 6
export const looks: { value: CoupleLook; label: string }[] = [
  { value: 'bun', label: 'Bun with flowers and glasses' }, { value: 'long', label: 'Long open hair' },
  { value: 'beard', label: 'Beard and curly hair' }, { value: 'short', label: 'Short hair' }, { value: 'turban', label: 'Turban and beard' },
]
export const skins = ['Light', 'Medium', 'Tan', 'Deep']

export const defaultHeadline = 'Two families, one truck, zero chill'
export const defaultWelcome = 'You’re invited. Go on, blow the horn.'

const starterLabels = ['Job', 'Hobbies', 'Cooking', 'Looking for']
const starter = (name: string, look: CoupleLook): CouplePerson =>
  ({ name, city: '', look, skin: 2, facts: starterLabels.map(label => ({ label, said: '', truth: '' })) })

// A first draft from the wedding's name, such as "Aarav & Meera". Which of the
// two is the bride isn't known, so the form asks the couple to check.
export function starterPage(weddingName: string): CouplePageContent {
  const blank = { groom: { name: '', shortName: '' }, bride: { name: '', shortName: '' } } as InvitationContent
  const [first, second] = coupleNames(blank, weddingName)
  // Without two names in it, the wedding's name is something else ("Priya's wedding").
  const [groom, bride] = second ? [first, second].map(name => name.trim().split(/\s+/)[0].slice(0, 30)) : ['', '']
  return { bride: starter(bride, 'bun'), groom: starter(groom, 'beard'), brideFirst: true, headline: '', welcome: '', place: '' }
}

export const inOrder = (page: CouplePageContent) => page.brideFirst ? [page.bride, page.groom] : [page.groom, page.bride]
