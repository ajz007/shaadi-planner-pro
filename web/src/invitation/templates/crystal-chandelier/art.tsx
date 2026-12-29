// Crystal Ballroom artwork, drawn freshly in SVG: a three-tier chandelier,
// crystal drops, a candelabra, a plaster ceiling rose and gilded frame corners.
// Colours come from the template's custom properties, so every palette
// recolours the same drawings.
import { useId } from 'react'

type Point = [number, number]
const r = (n: number) => Math.round(n * 10) / 10

// A point on a cubic Bézier curve.
const cubic = (p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point => {
  const u = 1 - t
  return [0, 1].map(i => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]) as Point
}
const quad = (p0: Point, p1: Point, p2: Point, t: number): Point => {
  const u = 1 - t
  return [0, 1].map(i => u * u * p0[i] + 2 * u * t * p1[i] + t * t * p2[i]) as Point
}

// One cut-glass drop. The outer group places it; the inner one swings from
// its top under CSS, so scrolling can sway it.
export function Drop({ x, y, size = 1, long }: { x: number; y: number; size?: number; long?: boolean }) {
  const h = long ? 26 : 18, w = long ? 5.5 : 4.6
  return <g transform={`translate(${r(x)} ${r(y)}) scale(${size})`}>
    <g className="cc-drop" data-crystal="">
      <path className="cc-drop-body" d={`M0 0L${w} ${h * .36}L0 ${h}L${-w} ${h * .36}Z`} />
      <path className="cc-drop-facet" d={`M0 0V${h}M${-w} ${h * .36}H${w}M0 0L${w * .45} ${h * .36}L0 ${h}`} />
      <path className="cc-drop-shine" d={`M${-w * .55} ${h * .3}L${-w * .1} ${h * .12}L${-w * .2} ${h * .5}Z`} />
    </g>
  </g>
}

// A string of beads that dips between two points, with drops along it.
function Swag({ from, to, dip, beads = 11, drops = 3 }: { from: Point; to: Point; dip: number; beads?: number; drops?: number }) {
  const mid: Point = [(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + dip]
  const points = Array.from({ length: beads }, (_, i) => quad(from, mid, to, (i + .5) / beads))
  const hang = Array.from({ length: drops }, (_, i) => quad(from, mid, to, (i + 1) / (drops + 1)))
  return <g>
    <path className="cc-swag" d={`M${r(from[0])} ${r(from[1])}Q${r(mid[0])} ${r(mid[1])} ${r(to[0])} ${r(to[1])}`} />
    {points.map(([x, y], i) => <circle key={i} className="cc-bead" cx={r(x)} cy={r(y)} r="1.9" />)}
    {hang.map(([x, y], i) => <Drop key={'d' + i} x={x} y={y + 1} size={.62} />)}
  </g>
}

type Candle = { x: number; cup: number; s: number }

function Light({ x, cup, s, glow }: Candle & { glow: string }) {
  return <g>
    <circle className="cc-glow" cx={x} cy={r(cup - 27 * s)} r={r(30 * s)} fill={`url(#${glow})`} />
    <path className="cc-cup" d={`M${r(x - 11 * s)} ${cup}Q${x} ${r(cup + 9 * s)} ${r(x + 11 * s)} ${cup}Z`} />
    <ellipse className="cc-dish" cx={x} cy={cup} rx={r(13 * s)} ry={r(3.2 * s)} />
    <rect className="cc-candle" x={r(x - 3.3 * s)} y={r(cup - 19 * s)} width={r(6.6 * s)} height={r(19 * s)} rx="1.4" />
    <g className="cc-flame-wrap" style={{ transformOrigin: `${x}px ${r(cup - 19 * s)}px` }}>
      <path className="cc-flame" d={`M${x} ${r(cup - 38 * s)}C${r(x + 5.5 * s)} ${r(cup - 30 * s)} ${r(x + 5 * s)} ${r(cup - 22 * s)} ${x} ${r(cup - 21 * s)}C${r(x - 5 * s)} ${r(cup - 22 * s)} ${r(x - 5.5 * s)} ${r(cup - 30 * s)} ${x} ${r(cup - 38 * s)}Z`} />
      <path className="cc-flame-core" d={`M${x} ${r(cup - 30 * s)}C${r(x + 2.4 * s)} ${r(cup - 26 * s)} ${r(x + 2 * s)} ${r(cup - 22.5 * s)} ${x} ${r(cup - 22 * s)}C${r(x - 2 * s)} ${r(cup - 22.5 * s)} ${r(x - 2.4 * s)} ${r(cup - 26 * s)} ${x} ${r(cup - 30 * s)}Z`} />
    </g>
  </g>
}

function Tier({ n, attach, low, candles, glow, metal }: { n: number; attach: number; low: number; candles: Candle[]; glow: string; metal: string }) {
  return <g className={'cc-tier is-' + n}>
    {candles.map(({ x, cup }) => {
      const dir = Math.sign(x - 200)
      const p0: Point = [200 + dir * 4, attach], p1: Point = [200 + (x - 200) * .18, low + 12], p2: Point = [x, low + 8], p3: Point = [x, cup + 6]
      const [hx, hy] = cubic(p0, p1, p2, p3, .72)
      return <g key={x}>
        <path className="cc-arm" stroke={`url(#${metal})`} d={`M${p0[0]} ${p0[1]}C${r(p1[0])} ${r(p1[1])} ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]}`} />
        <path className="cc-curl" d={`M${r(hx)} ${r(hy)}c${-dir * 7} 2 ${-dir * 9} 9 ${-dir * 4} 12c${dir * 3} 2 ${dir * 6} -1 ${dir * 4} -4`} />
        <Drop x={hx} y={hy + 2} size={.8} long />
      </g>
    })}
    {candles.map(candle => <Light key={'l' + candle.x} {...candle} glow={glow} />)}
  </g>
}

// The chandelier, 400 × 400. Tiers light one after another from the top
// through the classes .cc-tier.is-3, .is-2 and .is-1.
export function Chandelier({ className }: { className?: string }) {
  const id = useId()
  const glow = id + 'g', metal = id + 'm', glass = id + 'c'
  const top: Candle[] = [{ x: 152, cup: 92, s: .72 }, { x: 248, cup: 92, s: .72 }]
  const middle: Candle[] = [{ x: 98, cup: 146, s: .86 }, { x: 302, cup: 146, s: .86 }, { x: 158, cup: 150, s: .78 }, { x: 242, cup: 150, s: .78 }]
  const bottom: Candle[] = [{ x: 34, cup: 206, s: 1 }, { x: 366, cup: 206, s: 1 }, { x: 112, cup: 214, s: .94 }, { x: 288, cup: 214, s: .94 }]
  const rays = [98, 302, 152, 248]
  return <svg className={'cc-chandelier ' + (className ?? '')} viewBox="0 0 400 400" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={glow}>
        <stop offset="0" stopColor="var(--cc-flame-core)" stopOpacity=".95" />
        <stop offset=".35" stopColor="var(--cc-glow)" stopOpacity=".6" />
        <stop offset="1" stopColor="var(--cc-glow)" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={metal} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--cc-gilt-1)" /><stop offset=".45" stopColor="var(--cc-gilt-2)" /><stop offset="1" stopColor="var(--cc-gilt-3)" />
      </linearGradient>
      <linearGradient id={glass} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="var(--cc-gilt-3)" /><stop offset=".3" stopColor="var(--cc-gilt-1)" /><stop offset=".55" stopColor="var(--cc-gilt-2)" /><stop offset="1" stopColor="var(--cc-gilt-3)" />
      </linearGradient>
    </defs>
    {/* Bead chains from the crown to the upper arms */}
    {rays.map(x => <Swag key={'ray' + x} from={[200, 26]} to={[x, x === 98 || x === 302 ? 140 : 86]} dip={-6} beads={x === 98 || x === 302 ? 13 : 8} drops={0} />)}
    <Tier n={1} attach={226} low={254} candles={bottom} glow={glow} metal={metal} />
    <Tier n={2} attach={160} low={188} candles={middle} glow={glow} metal={metal} />
    <Tier n={3} attach={104} low={124} candles={top} glow={glow} metal={metal} />
    {/* Stem: crown, knop, urn, bowl and finial */}
    <g className="cc-stem" fill={`url(#${glass})`}>
      <path d="M186 0H214L210 10Q200 16 190 10Z" />
      <rect x="197" y="10" width="6" height="292" rx="3" />
      <ellipse cx="200" cy="34" rx="9" ry="11" />
      <path d="M186 60Q200 52 214 60L208 92Q200 98 192 92Z" />
      <ellipse cx="200" cy="104" rx="16" ry="6" />
      <path d="M182 150Q200 140 218 150L212 168Q200 176 188 168Z" />
      <ellipse cx="200" cy="222" rx="38" ry="11" />
      <path d="M164 222Q200 270 236 222Z" />
      <ellipse cx="200" cy="276" rx="10" ry="13" />
      <path d="M194 296Q200 288 206 296L203 316H197Z" />
    </g>
    <ellipse className="cc-stem-shine" cx="191" cy="230" rx="10" ry="3" />
    {/* Front swags and the drops below the bowl */}
    <Swag from={[34, 210]} to={[112, 218]} dip={34} />
    <Swag from={[112, 218]} to={[176, 238]} dip={30} beads={9} drops={2} />
    <Swag from={[224, 238]} to={[288, 218]} dip={30} beads={9} drops={2} />
    <Swag from={[288, 218]} to={[366, 210]} dip={34} />
    <Swag from={[98, 150]} to={[158, 154]} dip={22} beads={8} drops={2} />
    <Swag from={[242, 154]} to={[302, 150]} dip={22} beads={8} drops={2} />
    {[170, 182, 194, 206, 218, 230].map((x, i) => <Drop key={x} x={x} y={232 + Math.abs(i - 2.5) * -3} size={i === 2 || i === 3 ? 1.1 : .9} long />)}
    <Drop x={200} y={316} size={2.3} long />
  </svg>
}

// A plaster ceiling rose, seen from below at a slight angle.
export function CeilingRose({ className }: { className?: string }) {
  const leaves = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2
    return [r(150 + Math.cos(a) * 112), r(30 + Math.sin(a) * 19)]
  })
  return <svg className={'cc-rose ' + (className ?? '')} viewBox="0 0 300 62" aria-hidden="true" focusable="false">
    <ellipse className="cc-rose-ring is-outer" cx="150" cy="30" rx="146" ry="27" />
    {leaves.map(([x, y], i) => <ellipse key={i} className="cc-rose-leaf" cx={x} cy={y} rx="11" ry="4.5" />)}
    <ellipse className="cc-rose-ring is-mid" cx="150" cy="30" rx="92" ry="16" />
    <ellipse className="cc-rose-ring is-inner" cx="150" cy="30" rx="44" ry="8" />
    <ellipse className="cc-rose-boss" cx="150" cy="30" rx="16" ry="4" />
  </svg>
}

// A three-candle silver or brass candelabra for the table and the venue.
export function Candelabra({ className }: { className?: string }) {
  const id = useId()
  const glow = id + 'g', metal = id + 'm'
  const candles: Candle[] = [{ x: 22, cup: 58, s: .78 }, { x: 98, cup: 58, s: .78 }, { x: 60, cup: 40, s: .9 }]
  return <svg className={'cc-candelabra ' + (className ?? '')} viewBox="0 0 120 140" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={glow}>
        <stop offset="0" stopColor="var(--cc-flame-core)" stopOpacity=".9" />
        <stop offset=".4" stopColor="var(--cc-glow)" stopOpacity=".5" />
        <stop offset="1" stopColor="var(--cc-glow)" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={metal} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="var(--cc-gilt-3)" /><stop offset=".35" stopColor="var(--cc-gilt-1)" /><stop offset=".6" stopColor="var(--cc-gilt-2)" /><stop offset="1" stopColor="var(--cc-gilt-3)" />
      </linearGradient>
    </defs>
    <path className="cc-arm" stroke={`url(#${metal})`} d="M60 92C44 92 22 86 22 64M60 92C76 92 98 86 98 64" />
    <path className="cc-curl" d="M40 89c-6 2-7 8-3 10M80 89c6 2 7 8 3 10" />
    <g fill={`url(#${metal})`}>
      <rect x="57" y="44" width="6" height="74" rx="3" />
      <ellipse cx="60" cy="92" rx="9" ry="5" />
      <ellipse cx="60" cy="72" rx="6" ry="7" />
      <path d="M50 116Q60 110 70 116L78 132H42Z" />
      <rect x="36" y="131" width="48" height="6" rx="3" />
    </g>
    {candles.map(candle => <Light key={candle.x} {...candle} glow={glow} />)}
  </svg>
}

// An acanthus scroll for the corners of the gilded frames. CSS mirrors it
// for the other three corners.
export function FrameCorner({ className }: { className?: string }) {
  return <svg className={'cc-corner ' + (className ?? '')} viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    <path className="cc-corner-line" d="M3 53V22C3 11 11 3 22 3H53" />
    <path className="cc-corner-line is-thin" d="M9 53V25C9 16 16 9 25 9H53" />
    <path className="cc-corner-leaf" d="M14 30C14 20 20 14 30 14C26 18 25 22 27 26C22 24 18 25 14 30Z" />
    <path className="cc-corner-line is-thin" d="M30 14C38 14 42 19 40 24C38 28 33 27 33 23M14 30C14 38 19 42 24 40C28 38 27 33 23 33" />
    <circle className="cc-corner-dot" cx="22" cy="22" r="2.4" />
  </svg>
}

// A short hanging trio of drops on a gilded bow, for section headings.
export function Girandole({ className }: { className?: string }) {
  return <svg className={'cc-girandole ' + (className ?? '')} viewBox="0 0 120 50" aria-hidden="true" focusable="false">
    <path className="cc-bow" d="M8 8Q34 26 60 8Q86 26 112 8" />
    <circle className="cc-bead is-gold" cx="60" cy="8" r="3.4" />
    <circle className="cc-bead is-gold" cx="8" cy="8" r="2.4" /><circle className="cc-bead is-gold" cx="112" cy="8" r="2.4" />
    <Drop x={34} y={17} size={.9} />
    <Drop x={60} y={11} size={1.25} long />
    <Drop x={86} y={17} size={.9} />
  </svg>
}
