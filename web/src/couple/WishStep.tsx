import { useEffect, useRef, useState } from 'react'
import { coupleSides } from './model'
import type { CoupleContest } from './model'
import { coupleRequest } from './request'
import { WishForm } from './WishForm'

// coupleWishAsk in internal/workspace/workspace_couple_page.go.
export type CoupleWishAsk = { bride: string; groom: string; brideFirst: boolean; checkWishes: boolean }

// Asks for a wish right after a household replies. The wish goes on the
// couple's page. name fills in the form when the link is for one guest.
export function WishStep({ token, ask, name, onSkip }: { token: string; ask: CoupleWishAsk; name: string; onSkip: () => void }) {
  // The contest as it is after the wish, if the couple runs one.
  const [sent, setSent] = useState<{ contest?: CoupleContest }>()
  const title = useRef<HTMLHeadingElement>(null)
  // The button that was pressed has done its job, so reading goes on from here.
  useEffect(() => title.current?.focus(), [sent])
  async function post(name: string, message: string) {
    const result = await coupleRequest<{ contest?: CoupleContest }>(token, 'guest-couple-wish', { name, message })
    if (result.problem !== undefined) return result.problem
    setSent(result.reply)
    return ''
  }
  const names = coupleSides(ask).map(side => ask[side]).join(' and ')
  const side = sent?.contest?.side
  if (sent) return <section className="couple-ask">
    <h2 ref={title} tabIndex={-1}>Your wish is on its way to {names}</h2>
    <p>{ask.checkWishes ? 'They read each wish before other invited families can see it.' : 'Other invited families can read it on the couple’s page.'}
      {/* After the wedding day the score is final, and a wish no longer counts. */}
      {sent.contest?.wished && (side ? ' It earned points for Team ' + ask[side] + '.' : ' Pick a side there to make your family’s points count.')}</p>
    <a className="couple-ask-button" href={'/couple#' + token}>See the couple’s page</a>
  </section>
  return <section className="couple-ask">
    <h2 ref={title} tabIndex={-1}>Send your wishes to {names}</h2>
    <p>Your reply is saved. Want to leave them a note too?</p>
    <WishForm post={post} send="Send your wish" name={name}>
      <p>{ask.checkWishes ? 'The couple reads it first. After that, other invited families can read it on the couple’s page.'
        : 'Other invited families can read it on the couple’s page.'}</p>
    </WishForm>
    <button type="button" className="couple-ask-skip" onClick={onSkip}>Not now</button>
  </section>
}
