import { useState } from 'react'
import type { MouseEvent } from 'react'
import { shower } from './horn'

const spots = [
  { name: 'Under the sofa', empty: 'Only a remote, missing since Diwali.' },
  { name: 'Inside the dhol', empty: 'That explains nothing about the noise.' },
  { name: 'Masi’s handbag', empty: 'Three mithai boxes. No shoes.' },
  { name: 'The DJ’s speaker', empty: 'Loud. Shoeless.' },
  { name: 'Behind the kadhai', empty: 'The halwai is now angry with you.' },
  { name: 'On the truck', empty: 'Just a very comfortable goat.' },
]
const tries = 3
const hide = () => ({ at: Math.floor(Math.random() * spots.length), tried: [] as number[] })

function Jutti() {
  return <svg viewBox="0 0 120 62" aria-hidden="true">
    <path d="M6 44Q4 20 22 22Q36 38 62 30Q86 22 100 34Q112 36 112 18Q120 40 104 48Q60 56 10 52Z" fill="#d1006c" />
    <path d="M6 44Q4 20 22 22Q30 32 40 34Q24 40 6 44Z" fill="#8f0050" />
    <path d="M6 46Q60 52 108 44L104 52Q60 60 10 56Z" fill="#7a3d10" />
    <circle cx="72" cy="38" r="5" fill="#ffcf24" /><circle cx="86" cy="37" r="3.5" fill="#ffcf24" /><circle cx="58" cy="41" r="3.5" fill="#ffcf24" />
  </svg>
}

// Joota chupai: the bride's side hides the groom's shoes, and three tries to
// find them. It is played in the browser. onFind, for an invited family, saves
// that it found them and resolves to what went wrong, or to nothing.
export function Shoes({ bride, groom, onFind, heading: Heading }: {
  bride: string; groom: string; onFind?: () => Promise<string>; heading: 'h2' | 'h4'
}) {
  const [game, setGame] = useState(hide)
  const [error, setError] = useState('')
  const last = game.tried.at(-1)
  const found = last === game.at
  const over = found || game.tried.length >= tries
  const left = tries - game.tried.length
  async function save() {
    setError('')
    if (onFind) setError(await onFind())
  }
  function look(event: MouseEvent<HTMLButtonElement>, spot: number) {
    if (over || game.tried.includes(spot)) return
    setGame({ ...game, tried: [...game.tried, spot] })
    if (spot !== game.at) return
    const box = event.currentTarget.getBoundingClientRect()
    shower(event.clientX || box.x + box.width / 2, event.clientY || box.y)
    void save()
  }
  return <section className="couple-shoes"><div className="couple-in">
    <Heading>Find {groom}’s shoes</Heading>
    <p>{bride}’s side has hidden them, and no shoes means no wedding. You get three tries.</p>
    <ul className="couple-spots">{spots.map((spot, index) => {
      const tried = game.tried.includes(index), here = over && index === game.at
      // Used buttons only stop working, because switching them off would lose the keyboard's place.
      return <li key={spot.name}><button type="button" aria-disabled={over || tried || undefined} className={here ? 'is-here' : tried ? 'is-empty' : undefined}
        onClick={event => look(event, index)}>{here && <Jutti />}<span>{spot.name}</span>{here ? <small>Here they are</small> : tried && <small>Not here</small>}</button></li>
    })}</ul>
    <p role="status">{found ? 'Found them! Now negotiate. Opening offer: ₹21,000.'
      : over ? 'Out of tries. ' + groom + ' will be marrying in socks.'
        : last !== undefined && spots[last].empty + (left === 1 ? ' One try left.' : ' ' + left + ' tries left.')}</p>
    {error && <p role="alert">{error} <button type="button" className="couple-again" onClick={() => void save()}>Save my points</button></p>}
    <button type="button" className="couple-button" onClick={() => { setGame(hide()); setError('') }}>Hide them again</button>
  </div></section>
}
