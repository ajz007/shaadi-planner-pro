// Monsoon Glass artwork: a rain-soaked garden seen through glass, paper boats,
// umbrellas and a peacock feather. Everything is drawn from geometry and
// coloured by class names in style.css, so every palette shares one set of art.
import type { CSSProperties } from 'react'

type Art = { className?: string; style?: CSSProperties }
const f = (n: number) => Math.round(n * 10) / 10

// ---------------- Leaves ----------------
// A long banana-style leaf pointing up from its base at the origin.
function longLeaf(len: number, w: number) {
  return `M0 0C${f(w)} ${f(-len * 0.18)} ${f(w * 0.95)} ${f(-len * 0.72)} 0 ${f(-len)}` +
    `C${f(-w * 0.85)} ${f(-len * 0.72)} ${f(-w)} ${f(-len * 0.2)} 0 0Z`
}
function longVeins(len: number, w: number) {
  let d = `M0 0L0 ${f(-len * 0.97)}`
  for (let t = 0.12; t < 0.9; t += 0.08) {
    const y = -len * t, reach = w * 0.85 * Math.sin(Math.PI * Math.min(1, t * 1.15))
    d += `M0 ${f(y)}Q${f(reach * 0.5)} ${f(y - len * 0.02)} ${f(reach)} ${f(y - len * 0.07)}`
    d += `M0 ${f(y)}Q${f(-reach * 0.5)} ${f(y - len * 0.02)} ${f(-reach)} ${f(y - len * 0.07)}`
  }
  return d
}
// A broad heart-shaped leaf (like the colocasia that fills monsoon gardens), tip up.
function heartLeaf(r: number) {
  return `M0 0C${f(r * 0.25)} ${f(r * 0.18)} ${f(r * 1.05)} ${f(r * 0.1)} ${f(r * 0.95)} ${f(-r * 0.55)}` +
    `C${f(r * 0.85)} ${f(-r * 1.15)} ${f(r * 0.25)} ${f(-r * 1.5)} 0 ${f(-r * 1.75)}` +
    `C${f(-r * 0.25)} ${f(-r * 1.5)} ${f(-r * 0.85)} ${f(-r * 1.15)} ${f(-r * 0.95)} ${f(-r * 0.55)}` +
    `C${f(-r * 1.05)} ${f(r * 0.1)} ${f(-r * 0.25)} ${f(r * 0.18)} 0 0Z`
}
function heartVeins(r: number) {
  let d = `M0 0L0 ${f(-r * 1.65)}`
  for (const [a, l] of [[0.35, 0.8], [0.75, 0.75], [1.1, 0.55]] as const) {
    d += `M0 ${f(-r * a)}Q${f(r * 0.35)} ${f(-r * (a + 0.12))} ${f(r * l)} ${f(-r * (a + 0.32))}`
    d += `M0 ${f(-r * a)}Q${f(-r * 0.35)} ${f(-r * (a + 0.12))} ${f(-r * l)} ${f(-r * (a + 0.32))}`
  }
  return d
}
// A fern frond: a curved stem with paired leaflets shrinking towards the tip.
function frond(len: number) {
  let d = `M0 0Q${f(len * 0.12)} ${f(-len * 0.5)} 0 ${f(-len)}`
  for (let i = 1; i < 14; i++) {
    const t = i / 14, y = -len * t, x = len * 0.12 * 2 * t * (1 - t) * 2, s = len * 0.16 * (1 - t * 0.85)
    d += `M${f(x)} ${f(y)}q${f(s * 0.6)} ${f(-s * 0.15)} ${f(s)} ${f(-s * 0.55)}q${f(-s * 0.45)} ${f(s * 0.05)} ${f(-s)} ${f(s * 0.55)}`
    d += `M${f(x)} ${f(y)}q${f(-s * 0.6)} ${f(-s * 0.15)} ${f(-s)} ${f(-s * 0.55)}q${f(s * 0.45)} ${f(s * 0.05)} ${f(s)} ${f(s * 0.55)}`
  }
  return d
}

type Leaf = { kind: 'long' | 'heart' | 'frond'; x: number; y: number; r: number; size: number; w?: number; tone: 1 | 2 | 3 }
const garden: Leaf[] = [
  { kind: 'long', x: -30, y: 930, r: 28, size: 520, w: 110, tone: 3 },
  { kind: 'long', x: 640, y: 940, r: -32, size: 560, w: 120, tone: 3 },
  { kind: 'heart', x: 90, y: 900, r: -14, size: 150, tone: 2 },
  { kind: 'heart', x: 520, y: 880, r: 18, size: 140, tone: 1 },
  { kind: 'frond', x: 300, y: 940, r: -6, size: 330, tone: 2 },
  { kind: 'long', x: 360, y: 960, r: 12, size: 380, w: 80, tone: 1 },
  { kind: 'long', x: -40, y: 120, r: 118, size: 420, w: 95, tone: 2 },
  { kind: 'long', x: 650, y: 80, r: -122, size: 430, w: 100, tone: 1 },
  { kind: 'frond', x: 40, y: -20, r: 160, size: 300, tone: 3 },
  { kind: 'frond', x: 560, y: -30, r: -155, size: 280, tone: 2 },
  { kind: 'heart', x: 610, y: 430, r: -70, size: 130, tone: 3 },
  { kind: 'heart', x: -10, y: 520, r: 72, size: 120, tone: 1 },
]

function LeafShape({ leaf }: { leaf: Leaf }) {
  const transform = `translate(${leaf.x} ${leaf.y}) rotate(${leaf.r})`
  const body = leaf.kind === 'long' ? longLeaf(leaf.size, leaf.w ?? leaf.size * 0.2) : leaf.kind === 'heart' ? heartLeaf(leaf.size) : ''
  const veins = leaf.kind === 'long' ? longVeins(leaf.size, leaf.w ?? leaf.size * 0.2) : leaf.kind === 'heart' ? heartVeins(leaf.size) : frond(leaf.size)
  return <g transform={transform} className={'mg-leaf is-' + leaf.tone}>
    {body && <path className="mg-leaf-body" d={body} />}
    <path className={leaf.kind === 'frond' ? 'mg-leaf-frond' : 'mg-leaf-vein'} d={veins} />
  </g>
}

// The rain-soaked garden that sits behind every pane of glass.
export function Garden({ className, style }: Art) {
  return <svg className={className} style={style} viewBox="0 0 600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <rect className="mg-garden-sky" width="600" height="900" />
    <ellipse className="mg-garden-glow" cx="300" cy="380" rx="300" ry="260" />
    <g className="mg-garden-blooms">
      {[[120, 640, 18], [470, 610, 15], [210, 760, 12], [420, 770, 20], [80, 300, 11], [530, 300, 13]].map(([x, y, r], i) =>
        <circle key={i} cx={x} cy={y} r={r} />)}
    </g>
    {garden.map((leaf, i) => <LeafShape key={i} leaf={leaf} />)}
  </svg>
}

// ---------------- Paper boat ----------------
export function PaperBoat({ className, style }: Art) {
  return <svg className={className} style={style} viewBox="0 0 120 72" aria-hidden="true" focusable="false">
    <path className="mg-boat-shadow" d="M14 66Q60 74 106 66" />
    <path className="mg-boat-flap" d="M4 40L30 20L36 40Z" />
    <path className="mg-boat-flap" d="M116 40L90 20L84 40Z" />
    <path className="mg-boat-sail" d="M28 40L60 2L92 40Z" />
    <path className="mg-boat-shade" d="M60 2L92 40L60 40Z" />
    <path className="mg-boat-hull" d="M4 40L116 40L98 64L22 64Z" />
    <path className="mg-boat-fold" d="M22 64L36 40M98 64L84 40M60 2L60 40M4 40L116 40" />
  </svg>
}

// ---------------- Umbrella ----------------
const ribs = [12, 42, 72, 100, 128, 158, 188]
const ribPath = (x: number) => `M100 12Q${f(x + (x - 100) * 0.12)} 34 ${x} 88`
export function Umbrella({ className, style }: Art) {
  const panels = ribs.slice(0, -1).map((x, i) => {
    const next = ribs[i + 1], mid = (x + next) / 2
    return `M100 12Q${f(x + (x - 100) * 0.12)} 34 ${x} 88Q${f(mid)} 76 ${next} 88Q${f(next + (next - 100) * 0.12)} 34 100 12Z`
  })
  return <svg className={className} style={style} viewBox="0 0 200 112" aria-hidden="true" focusable="false">
    <path className="mg-umb-shaft" d="M100 12L100 112" />
    {panels.map((d, i) => <path key={i} className={'mg-umb-panel' + (i % 2 ? ' is-alt' : '')} d={d} />)}
    <path className="mg-umb-rib" d={ribs.slice(1, -1).map(ribPath).join('')} />
    <path className="mg-umb-tip" d="M100 12L100 2" />
    <circle className="mg-umb-knob" cx="100" cy="2.5" r="2.5" />
  </svg>
}

// ---------------- Peacock feather ----------------
const barbs = (() => {
  let d = ''
  for (let i = 0; i < 46; i++) {
    const t = i / 46, y = 228 - t * 200, x = 40 + Math.sin(t * 2.4) * 3
    const spread = 8 + 26 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.08)) * (t > 0.15 ? 1 : t / 0.15)
    d += `M${f(x)} ${f(y)}q${f(spread * 0.55)} ${f(-10)} ${f(spread)} ${f(-22)}M${f(x)} ${f(y)}q${f(-spread * 0.55)} ${f(-10)} ${f(-spread)} ${f(-22)}`
  }
  return d
})()
export function Feather({ className, style }: Art) {
  return <svg className={className} style={style} viewBox="0 0 80 240" aria-hidden="true" focusable="false">
    <path className="mg-f-barbs" d={barbs} />
    <ellipse className="mg-f-halo" cx="40" cy="50" rx="24" ry="34" />
    <ellipse className="mg-f-gold" cx="40" cy="52" rx="16" ry="23" />
    <ellipse className="mg-f-green" cx="40" cy="54" rx="11.5" ry="16.5" />
    <ellipse className="mg-f-blue" cx="40" cy="57" rx="7.5" ry="10.5" />
    <ellipse className="mg-f-core" cx="40" cy="59" rx="4" ry="5.5" />
    <path className="mg-f-shaft" d="M40 238C42 180 36 110 40 26" />
  </svg>
}

// A small droplet used for buttons and markers.
export function Drop({ className }: Art) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 3C9 8 6 11.5 6 15a6 6 0 0 0 12 0c0-3.5-3-7-6-12Z" />
  </svg>
}
