import { coupleNames } from '../invitation/names'
import type { InvitationContent } from '../invitation/model'

// The couple page's content. It mirrors couplePage in
// internal/workspace/workspace_couple_page.go, which also sets the limits.
export type CoupleLook = 'bun' | 'long' | 'beard' | 'short' | 'turban'
export type CoupleFact = { label: string; said: string; truth: string }
export type CouplePerson = { name: string; city: string; look: CoupleLook; skin: number; facts: CoupleFact[] }
export type CouplePageContent = {
  bride: CouplePerson; groom: CouplePerson; brideFirst: boolean; headline: string; welcome: string; place: string
  contest: boolean; forfeit: string
  wishes: boolean; checkWishes: boolean
  // Absent on a page last saved before songs were added. checkWishes covers them too.
  songs?: boolean
  // Absent on a page last saved before the game was added.
  shoes?: boolean
  // Absent on a page last saved before functions were added. wear is what to
  // wear, by function id, and is never sent to guests.
  functions?: boolean
  wear?: Record<string, string>
  // Absent without questions, and never sent to guests.
  quiz?: CoupleQuestion[]
}
// answer is the right option's position, or -1 when nobody knows yet.
export type CoupleQuestion = { id: string; question: string; options: string[]; answer: number; note: string }
// A question as one household sees it. It has a choice, and the rest, once the household has answered.
export type GuestQuestion = { id: string; question: string; options: string[]; choice?: number; answer?: number; note?: string; families?: number[] }
export type CoupleSide = 'bride' | 'groom'
export type CoupleTeam = { families: number; points: number }
export type CoupleScore = { bride: CoupleTeam; groom: CoupleTeam }
// The score as one household sees it, with its own side and what it has done.
export type CoupleContest = CoupleScore & { side?: CoupleSide; suggested?: CoupleSide; replied: boolean; wished: boolean; answered: number; found: boolean; voted: boolean }
export type CoupleWish = {
  id: string; name: string; message: string; side?: CoupleSide; mine?: boolean; waiting?: boolean
  reactions: Record<string, number>; reacted: string[]
}

export type CoupleSong = { id: string; name: string; title: string; votes: number; voted?: boolean; mine?: boolean; waiting?: boolean }

export const maxFacts = 6
export const maxQuestions = 5
export const maxOptions = 4
export const looks: { value: CoupleLook; label: string }[] = [
  { value: 'bun', label: 'Bun with flowers and glasses' }, { value: 'long', label: 'Long open hair' },
  { value: 'beard', label: 'Beard and curly hair' }, { value: 'short', label: 'Short hair' }, { value: 'turban', label: 'Turban and beard' },
]
export const skins = ['Light', 'Medium', 'Tan', 'Deep']

export const defaultHeadline = 'Two families, one truck, zero chill'
export const defaultWelcome = 'You’re invited. Go on, blow the horn.'
// On the public link, where not everyone is invited.
export const publicWelcome = 'Go on, blow the horn.'
// Follows "The losing side".
export const defaultForfeit = 'serves the first round of chai at the reception'
// The points in internal/workspace/workspace_couple_contest.go.
export const joinPoints = 10
export const replyPoints = 20
export const wishPoints = 15
export const answerPoints = 5
export const shoesPoints = 10
export const votePoints = 5
// How many songs one family can ask for, from internal/workspace/workspace_couple_songs.go.
export const maxSongs = 3
// The reactions in internal/workspace/workspace_couple_wishes.go.
export const coupleEmojis = ['❤️', '😂', '👏', '🔥']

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
  return { bride: starter(bride, 'bun'), groom: starter(groom, 'beard'), brideFirst: true, headline: '', welcome: '', place: '', contest: true, forfeit: '', wishes: true, checkWishes: false, songs: true, shoes: true, functions: true }
}

export const coupleSides = (page: { brideFirst: boolean }): CoupleSide[] => page.brideFirst ? ['bride', 'groom'] : ['groom', 'bride']
export const inOrder = (page: CouplePageContent) => coupleSides(page).map(side => page[side])
