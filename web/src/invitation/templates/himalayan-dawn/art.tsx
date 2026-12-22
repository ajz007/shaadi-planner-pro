// Himalayan Dawn artwork, drawn in code. Ridgelines are grown once from a few
// hand-placed peaks and saddles by seeded midpoint displacement, so they look
// craggy but never change between visits. Colours come from CSS classes, so
// one drawing serves every palette.
import { useId } from 'react'
import type { CSSProperties } from 'react'

type Pt = [number, number]

// A small seeded random generator, so every ridge is the same on every visit.
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function jagged(control: Pt[], rough: number, seed: number, depth = 4): Pt[] {
  const rand = seeded(seed)
  const out: Pt[] = [control[0]]
  const split = (a: Pt, b: Pt, d: number) => {
    if (!d) { out.push(b); return }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const mid: Pt = [(a[0] + b[0]) / 2 + (rand() - 0.5) * len * rough * 0.12, (a[1] + b[1]) / 2 + (rand() - 0.5) * len * rough]
    split(a, mid, d - 1)
    split(mid, b, d - 1)
  }
  for (let i = 1; i < control.length; i++) split(control[i - 1], control[i], depth)
  return out
}

const r1 = (n: number) => Math.round(n * 10) / 10
const line = (points: Pt[]) => points.map(([x, y], i) => (i ? 'L' : 'M') + r1(x) + ' ' + r1(y)).join('')
const fill = (points: Pt[], bottom = 500) => line(points) + `L1600 ${bottom}L0 ${bottom}Z`
const heightAt = (points: Pt[], x: number) => {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i]
    if (x <= bx) return ay + ((by - ay) * (x - ax)) / Math.max(1, bx - ax)
  }
  return points[points.length - 1][1]
}

// A layered pine: three tiers on a short trunk, base at (x, y).
const pine = (x: number, y: number, h: number) => {
  const w = h * 0.34
  return `M${r1(x)} ${r1(y - h)}L${r1(x + w * 0.46)} ${r1(y - h * 0.62)}H${r1(x + w * 0.2)}L${r1(x + w * 0.76)} ${r1(y - h * 0.3)}H${r1(x + w * 0.4)}` +
    `L${r1(x + w)} ${r1(y - h * 0.04)}H${r1(x + w * 0.12)}V${r1(y + h * 0.06)}H${r1(x - w * 0.12)}V${r1(y - h * 0.04)}H${r1(x - w)}` +
    `L${r1(x - w * 0.4)} ${r1(y - h * 0.3)}H${r1(x - w * 0.76)}L${r1(x - w * 0.2)} ${r1(y - h * 0.62)}H${r1(x - w * 0.46)}Z`
}

function forest(points: Pt[], from: number, to: number, step: number, size: [number, number], seed: number, skip?: [number, number]) {
  const rand = seeded(seed)
  let d = ''
  for (let x = from; x < to; x += step * (0.6 + rand() * 0.8)) {
    if (skip && x > skip[0] && x < skip[1]) continue
    const h = size[0] + rand() * (size[1] - size[0])
    d += pine(x, heightAt(points, x) + h * 0.12, h)
  }
  return d
}

// ---------- The great snow range ----------
const range = jagged([
  [0, 250], [110, 205], [200, 228], [300, 168], [390, 196], [470, 132], [545, 160], [615, 104], [690, 128],
  [760, 52], [800, 18], [838, 60], [880, 42], [930, 96], [1000, 78], [1070, 140], [1140, 118], [1220, 176],
  [1300, 150], [1390, 206], [1480, 178], [1600, 236],
], 0.34, 7)
const summits: [number, number][] = [[300, 390], [470, 545], [615, 690], [800, 838], [880, 930], [1000, 1070], [1140, 1220], [1300, 1390], [1480, 1600]]
const shade = summits.map(([peak, saddle], i) => {
  const rand = seeded(40 + i)
  const top = heightAt(range, peak), low = heightAt(range, saddle), depth = 120 + rand() * 70
  return `M${peak} ${r1(top)}L${r1(peak + 8 + rand() * 14)} ${r1(top + depth * 0.3)}L${r1(peak + rand() * 12)} ${r1(top + depth * 0.62)}` +
    `L${r1(peak + 14 + rand() * 10)} ${r1(top + depth)}L${r1((peak + saddle) / 2 + 16)} ${r1(low + depth * 0.55)}L${saddle} ${r1(low)}Z`
}).join('')
const snowline = (() => {
  const rand = seeded(91)
  const pts: Pt[] = []
  for (let x = 0; x <= 1600; x += 22) pts.push([x, 132 + Math.sin(x / 61) * 14 + rand() * 24 - (Math.abs(x - 800) < 260 ? 30 : 0)])
  return 'M0 0' + pts.map(([x, y]) => `L${x} ${r1(y)}`).join('') + 'L1600 0Z'
})()

export function SnowRange({ className }: { className?: string }) {
  const id = 'hd' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return <svg className={'hd-range ' + (className ?? '')} viewBox="0 0 1600 500" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={id}><path d={fill(range)} /></clipPath>
      <linearGradient id={id + 'h'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="hd-haze-top" /><stop offset="1" className="hd-haze-low" /></linearGradient>
    </defs>
    <path className="hd-rock" d={fill(range)} />
    <g clipPath={`url(#${id})`}>
      <path className="hd-snow" d={snowline} />
      <path className="hd-glow" d={snowline} />
      <path className="hd-shade" d={shade} />
      <rect x="0" y="150" width="1600" height="350" fill={`url(#${id}h)`} />
    </g>
    <path className="hd-crest" d={line(range)} vectorEffect="non-scaling-stroke" />
  </svg>
}

// ---------- Foothills, forests and the cabin ----------
type Hill = { points: Pt[]; trees: string }
const hill = (control: Pt[], seed: number, trees?: [number, number, [number, number], [number, number]?]): Hill => {
  const points = jagged(control, 0.22, seed, 3)
  return { points, trees: trees ? forest(points, 0, 1600, trees[0], trees[2], seed + 1, trees[3]) : '' }
}

const hills = [
  hill([[0, 300], [160, 262], [330, 290], [520, 238], [700, 276], [880, 244], [1060, 282], [1240, 236], [1420, 270], [1600, 250]], 11),
  hill([[0, 330], [200, 300], [380, 326], [560, 286], [760, 318], [960, 292], [1150, 326], [1330, 290], [1600, 318]], 12, [26, 0, [16, 26]]),
  hill([[0, 360], [180, 336], [420, 364], [640, 330], [860, 356], [1080, 326], [1300, 352], [1600, 334]], 13, [34, 0, [28, 44]]),
  hill([[0, 392], [240, 378], [520, 406], [760, 384], [960, 398], [1180, 372], [1420, 396], [1600, 380]], 14, [40, 0, [52, 86], [700, 880]]),
]

export function Hills({ layer, className }: { layer: 0 | 1 | 2 | 3; className?: string }) {
  const { points, trees } = hills[layer]
  const cabinX = 790, cabinY = heightAt(points, cabinX) + 4
  return <svg className={'hd-hill is-' + layer + ' ' + (className ?? '')} viewBox="0 0 1600 500" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path className="hd-land" d={fill(points)} />
    {trees && <path className="hd-pines" d={trees} />}
    {layer === 3 && <Cabin x={cabinX} y={cabinY} />}
  </svg>
}

function Cabin({ x, y }: { x: number; y: number }) {
  return <g className="hd-cabin" transform={`translate(${r1(x - 46)} ${r1(y - 78)})`}>
    <g className="hd-smoke"><circle cx="70" cy="-4" r="6" /><circle cx="74" cy="-18" r="8" /><circle cx="68" cy="-34" r="10" /></g>
    <path className="hd-cabin-chimney" d="M62 8h12v26H62z" />
    <path className="hd-cabin-wall" d="M10 40h72v38H10z" />
    <path className="hd-cabin-roof" d="M-4 46L46 0L96 46L88 50L46 12L4 50Z" />
    <path className="hd-cabin-gable" d="M14 42L46 14L78 42Z" />
    <path className="hd-cabin-light" d="M36 26h20v14H36zM20 52h14v12H20zM58 52h14v12H58z" />
    <path className="hd-cabin-door" d="M40 54h12v24H40z" />
    <path className="hd-cabin-logs" d="M10 48h72M10 58h72M10 68h72" />
  </g>
}

// A short ridge band used between sections: three hill layers out of the mist.
export function RidgeBand({ className, seed = 0 }: { className?: string; seed?: number }) {
  return <div className={'hd-band ' + (className ?? '')} data-parallax aria-hidden="true" style={{ '--flip': seed % 2 ? -1 : 1 } as CSSProperties}>
    <SnowRange className="hd-band-layer is-far" />
    <Hills layer={1} className="hd-band-layer is-mid" />
    <Hills layer={2} className="hd-band-layer is-near" />
    <span className="hd-band-mist" />
  </div>
}

// The elevation-profile rule under section titles, with the sun at the top.
export function Profile({ className }: { className?: string }) {
  return <svg className={'hd-profile ' + (className ?? '')} viewBox="0 0 200 28" aria-hidden="true" focusable="false">
    <path className="hd-profile-line" d="M0 24H44L58 15L66 19L80 8L88 13L100 4L110 12L118 9L132 20L146 16L156 24H200" />
    <circle className="hd-profile-sun" cx="100" cy="4" r="3.2" />
  </svg>
}

// A trail cairn: stacked stones, the number painted on the biggest.
export function Cairn({ className }: { className?: string }) {
  return <svg className={'hd-cairn ' + (className ?? '')} viewBox="0 0 64 72" aria-hidden="true" focusable="false">
    <ellipse className="hd-stone is-a" cx="32" cy="58" rx="27" ry="12" />
    <ellipse className="hd-stone is-b" cx="30" cy="38" rx="18" ry="9" />
    <ellipse className="hd-stone is-a" cx="33" cy="23" rx="12" ry="6.5" />
    <ellipse className="hd-stone is-b" cx="31" cy="11" rx="7" ry="4.5" />
  </svg>
}

// The summit: a peak with a small pennant on top.
export function Summit({ className }: { className?: string }) {
  return <svg className={'hd-summit ' + (className ?? '')} viewBox="0 0 64 72" aria-hidden="true" focusable="false">
    <path className="hd-stone is-a" d="M2 68L26 26L34 36L40 28L62 68Z" />
    <path className="hd-summit-snow" d="M26 26L18 40L24 37L28 42L33 36ZM40 28L35 35L39 34L43 38L46 39Z" />
    <path className="hd-summit-pole" d="M26 27V4" />
    <path className="hd-summit-flag" d="M26 4L42 9L26 14Z" />
  </svg>
}

// A small peak for each countdown cell.
export function Peak({ className }: { className?: string }) {
  return <svg className={'hd-peak ' + (className ?? '')} viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path className="hd-peak-body" d="M0 80L50 2L100 80Z" />
    <path className="hd-peak-shade" d="M50 2L60 30L54 46L66 80H100Z" />
    <path className="hd-peak-snow" d="M50 2L36 24L43 21L48 27L54 21L60 25Z" />
  </svg>
}
