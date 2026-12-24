import type { CSSProperties, ReactNode } from 'react'
import { answerPoints, coupleSides, defaultForfeit, joinPoints, replyPoints, shoesPoints, votePoints, wishPoints } from './model'
import type { CoupleContest, CouplePageContent, CoupleScore, CoupleSide } from './model'

const families = (count: number) => count === 0 ? 'Nobody here yet' : count === 1 ? '1 family' : count + ' families'

// Bride's side against groom's side. Without onJoin, as in the planner's
// preview, the sides can't be picked. While a pick is saving the buttons only
// ignore presses, because switching them off would lose the keyboard's place.
// A visitor from the public link has no part in it, and only sees the score.
export function Contest({ page, contest: given, questions = 0, visitor, over, onJoin, busy, error, reply, heading: Heading }: {
  page: CouplePageContent; contest: CoupleContest | CoupleScore; questions?: number; visitor?: boolean; over: boolean; onJoin?: (side: CoupleSide) => void
  busy?: boolean; error?: string; reply?: ReactNode; heading: 'h2' | 'h4'
}) {
  const contest: CoupleContest = { replied: false, wished: false, answered: 0, found: false, voted: false, ...given }
  const teams = coupleSides(page).map(side => ({ side, ...contest[side], name: 'Team ' + (page[side].name.trim() || 'Name') }))
  const [first, second] = teams
  const joined = teams.find(team => team.side === contest.side)
  const total = first.points + second.points
  // Neither end gets too narrow to hold its number.
  const share = total ? Math.min(82, Math.max(18, first.points / total * 100)) : 50
  const leader = first.points === second.points ? undefined : first.points > second.points ? first : second
  const standing = !total ? 'No points yet. Someone has to go first.'
    : !leader ? (over ? 'It’s a tie. Everybody pays.' : 'Neck and neck.')
      : over ? leader.name + ' won!' : leader.name + ' is ahead.'
  return <section className="couple-contest"><div className="couple-in">
    <Heading>{over ? 'The final score' : visitor ? 'Whose side is winning?' : joined ? 'You’re ' + joined.name : 'Pick your side'}</Heading>
    <p>The losing side {page.forfeit.trim().replace(/[.\s]+$/, '') || defaultForfeit}.</p>
    <div className="couple-teams" role="group" aria-label="Sides">{teams.map(team => {
      const label = <><strong>{team.name}</strong><span>{families(team.families)}</span>
        {!over && (team.side === contest.side ? <em>✓ Your side</em> : !joined && team.side === contest.suggested && <em>Looks like yours</em>)}</>
      return over || visitor ? <div key={team.side} className={'couple-team is-' + team.side}>{label}</div>
        : <button key={team.side} type="button" className={'couple-team is-' + team.side} aria-pressed={team.side === contest.side} disabled={!onJoin} aria-disabled={busy || undefined}
          onClick={() => { if (!busy && team.side !== contest.side) onJoin?.(team.side) }}>{label}</button>
    })}</div>
    {error && <p role="alert" className="couple-alert">{error}</p>}
    <div className="couple-tug" role="img" aria-label={teams.map(team => team.name + ': ' + team.points + ' points').join(', ')} style={{ '--share': share + '%' } as CSSProperties}>
      {teams.map(team => <span key={team.side} className={'is-' + team.side}>{team.points}</span>)}</div>
    <p role="status"><strong>{standing}</strong> The score is the average for each family, so a bigger side has no head start.</p>
    {visitor ? !over && <p>Invited? Open the link your family got from the couple to pick a side.</p> : !over && <ul className="couple-earn">
      <li className={joined ? 'is-done' : undefined}><b>{joinPoints}</b><span>{joined ? 'You joined a side' : 'Join a side'}</span></li>
      <li className={contest.replied ? 'is-done' : undefined}><b>{replyPoints}</b><span>{contest.replied ? 'You replied to your invitation' : 'Reply to your invitation, whether or not you can come'}</span></li>
      {page.wishes && <li className={contest.wished ? 'is-done' : undefined}><b>{wishPoints}</b><span>{contest.wished ? 'You wrote a wish' : 'Write a wish further down'}</span></li>}
      {questions > 0 && <li className={contest.answered >= questions ? 'is-done' : undefined}><b>{answerPoints}</b><span>{contest.answered >= questions ? 'You answered the quiz, ' + answerPoints + ' for each question'
        : 'Each quiz answer, right or wrong' + (contest.answered ? '. You’ve answered ' + contest.answered + ' of ' + questions : '')}</span></li>}
      {page.shoes && <li className={contest.found ? 'is-done' : undefined}><b>{shoesPoints}</b><span>{contest.found ? 'You found the shoes' : 'Find ' + (page.groom.name.trim() || 'the groom') + '’s shoes'}</span></li>}
      {page.songs && <li className={contest.voted ? 'is-done' : undefined}><b>{votePoints}</b><span>{contest.voted ? 'You voted for a song' : 'Vote for a song further down'}</span></li>}
    </ul>}
    {!over && joined && !contest.replied && reply}
  </div></section>
}
