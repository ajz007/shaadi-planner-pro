// Tea Estate artwork, drawn from geometry. Colours come from the palette's
// custom properties, so one set of drawings serves every palette.
import { useId } from 'react'

const r1 = (n: number) => Math.round(n * 10) / 10
type Surface = (x: number) => number

function line(surface: Surface, from: number, to: number, step: number, shift: (x: number) => number = () => 0) {
  let d = ''
  for (let x = from; x <= to + 0.01; x += step) d += (d ? 'L' : 'M') + r1(x) + ' ' + r1(surface(x) + shift(x))
  return d
}

// ---------- The terraced hillside panorama ----------

const W = 2400, H = 700
type HillSpec = { key: string; surface: Surface; gap: number; rows: number; grow: number; trees: number[]; treeScale: number }
const hillSpecs: HillSpec[] = [
  { key: 'far', surface: x => 300 + 55 * Math.sin(x / 250) + 28 * Math.sin(x / 90 + 1), gap: 9, rows: 24, grow: .02, trees: [360, 880, 1310, 1720, 2060], treeScale: .5 },
  { key: 'mid', surface: x => 410 + 64 * Math.sin(x / 320 + 2) + 20 * Math.sin(x / 130), gap: 13, rows: 22, grow: .04, trees: [140, 560, 640, 1120, 1480, 1900, 2330], treeScale: .78 },
  { key: 'near', surface: x => 545 + 50 * Math.sin(x / 380 + 4) + 16 * Math.sin(x / 160 + 1), gap: 19, rows: 11, grow: .08, trees: [300, 1010, 1750], treeScale: 1.15 },
]

type Row = { d: string; width: number; offset: number }
type Hill = { key: string; fill: string; rows: Row[]; trees: { x: number; y: number; s: number }[] }
let built: Hill[] | undefined
function terrain() {
  built ??= hillSpecs.map(spec => {
    const rows: Row[] = []
    for (let k = 1; k <= spec.rows; k++) {
      const offset = spec.gap * k * (1 + spec.grow * k)
      const gap = spec.gap * (1 + spec.grow * 2 * k)
      rows.push({ d: line(spec.surface, -24, W + 24, 24, x => offset + 3 * Math.sin(x / 70 + k)), width: r1(gap * .62), offset: (k * 53) % 180 })
    }
    return {
      key: spec.key,
      fill: line(spec.surface, -24, W + 24, 24) + `L${W + 24} ${H}L-24 ${H}Z`,
      rows,
      trees: spec.trees.map(x => ({ x, y: r1(spec.surface(x) + spec.gap * 1.5), s: spec.treeScale })),
    }
  })
  return built
}

// A tall, slim shade tree of the kind planted between tea rows.
function ShadeTree({ x, y, s }: { x: number; y: number; s: number }) {
  return <g className="te-tree" transform={`translate(${x} ${y}) scale(${s})`}>
    <path className="te-tree-trunk" d="M0 0V-104M0 -58L-14 -74M0 -80L12 -94" />
    <ellipse className="te-tree-crown" cx="-2" cy="-112" rx="17" ry="24" />
    <ellipse className="te-tree-crown is-light" cx="5" cy="-88" rx="21" ry="15" />
    <ellipse className="te-tree-crown" cx="-15" cy="-74" rx="12" ry="9" />
  </g>
}

// A planter's bungalow: tin roof, veranda posts and a chimney.
function Bungalow({ x, y, s }: { x: number; y: number; s: number }) {
  return <g className="te-bungalow" transform={`translate(${x} ${y}) scale(${s})`}>
    <rect className="te-wall" x="-58" y="-40" width="116" height="40" />
    <path className="te-roof" d="M-72 -38L-40 -66H40L72 -38Z" />
    <rect className="te-roof" x="24" y="-80" width="9" height="20" />
    <path className="te-post" d="M-50 -38V0M-25 -38V0M0 -38V0M25 -38V0M50 -38V0" />
    <rect className="te-window" x="-40" y="-28" width="12" height="16" />
    <rect className="te-window" x="28" y="-28" width="12" height="16" />
    <rect className="te-door" x="-7" y="-26" width="14" height="26" />
  </g>
}

const ridgeFar = line(x => 205 - 95 * Math.abs(Math.sin(x / 430 + .6)) - 22 * Math.sin(x / 97), -24, W + 24, 24) + `L${W + 24} ${H}L-24 ${H}Z`
const ridgeNear = line(x => 255 - 60 * Math.abs(Math.sin(x / 300 + 2)) - 14 * Math.sin(x / 71), -24, W + 24, 24) + `L${W + 24} ${H}L-24 ${H}Z`

export function Terraces({ className, align = 'xMinYMax' }: { className?: string; align?: string }) {
  const id = useId().replace(/:/g, '')
  const hills = terrain()
  return <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={align + ' slice'} aria-hidden="true" focusable="false">
    <defs>
      {hills.map(hill => <clipPath key={hill.key} id={id + hill.key}><path d={hill.fill} /></clipPath>)}
      <radialGradient id={id + 'mist'}><stop offset="0" stopColor="var(--te-mist)" stopOpacity=".9" /><stop offset="1" stopColor="var(--te-mist)" stopOpacity="0" /></radialGradient>
    </defs>
    <path className="te-ridge" d={ridgeFar} />
    <path className="te-ridge is-near" d={ridgeNear} />
    {hills.map((hill, i) => <g key={hill.key} className={'te-hill is-' + hill.key}>
      <path className="te-hill-ground" d={hill.fill} />
      <g clipPath={`url(#${id + hill.key})`}>
        {hill.rows.map((row, k) => <path key={k} className="te-row" d={row.d} strokeWidth={row.width} strokeDashoffset={row.offset} />)}
        {hill.key !== 'far' && hill.rows.map((row, k) => <path key={'h' + k} className="te-row-light" d={row.d} strokeWidth={r1(row.width * .28)}
          transform={`translate(0 ${-r1(row.width * .26)})`} strokeDashoffset={row.offset} />)}
      </g>
      {hill.key === 'mid' && <Bungalow x={2150} y={r1(hillSpecs[1].surface(2150) + 22)} s={.95} />}
      {hill.trees.map(tree => <ShadeTree key={tree.x} {...tree} />)}
      {i < 2 && <ellipse className="te-mist-band" cx={i ? 1500 : 700} cy={i ? 430 : 330} rx="900" ry="70" fill={`url(#${id}mist)`} />}
      {i < 2 && <ellipse className="te-mist-band" cx={i ? 300 : 2000} cy={i ? 450 : 320} rx="700" ry="55" fill={`url(#${id}mist)`} />}
    </g>)}
  </svg>
}

// A strip of tea rows on two overlapping slopes, used between sections.
export function TerraceBand({ className, flip }: { className?: string; flip?: boolean }) {
  const id = useId().replace(/:/g, '')
  const back: Surface = x => 64 + 24 * Math.sin(x / 170 + (flip ? 1 : 3)) + 8 * Math.sin(x / 61)
  const front: Surface = x => 100 + 24 * Math.sin(x / 240 + (flip ? 2.4 : .4)) + 9 * Math.sin(x / 83 + 1)
  const ground = (surface: Surface) => line(surface, -20, 1220, 20) + 'L1220 180L-20 180Z'
  const rows = (surface: Surface, count: number, gap: number, grow: number) => Array.from({ length: count }, (_, k) => {
    const shift = gap * (k + .7) * (1 + grow * k)
    return { d: line(surface, -20, 1220, 20, x => shift + 1.6 * Math.sin(x / 50 + k)), w: r1(gap * (1 + grow * 2 * k) * .6), o: k * 41 }
  })
  return <svg className={className} viewBox="0 0 1200 180" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <clipPath id={id + 'b'}><path d={ground(back)} /></clipPath>
    <clipPath id={id + 'f'}><path d={ground(front)} /></clipPath>
    <path className="te-band-back" d={ground(back)} />
    <g clipPath={`url(#${id}b)`}>{rows(back, 9, 8, .05).map(row => <path key={row.o} className="te-band-backrow" d={row.d} strokeWidth={row.w} strokeDashoffset={row.o} />)}</g>
    {[100, 180, 420, 520, 600, 760, 980, 1100].filter(x => back(x) > 62).slice(0, 4).map((x, i) => <ShadeTree key={x} x={x} y={r1(back(x) + 8)} s={.34 + (i % 2) * .05} />)}
    <path className="te-band-ground" d={ground(front)} />
    <g clipPath={`url(#${id}f)`}>
      {rows(front, 7, 12, .09).map(row => <path key={row.o} className="te-band-row" d={row.d} strokeWidth={row.w} strokeDashoffset={row.o} />)}
      {rows(front, 7, 12, .09).map(row => <path key={'h' + row.o} className="te-band-light" d={row.d} strokeWidth={r1(row.w * .3)} transform={`translate(0 ${-r1(row.w * .28)})`} strokeDashoffset={row.o} />)}
    </g>
    {[300, 860].map(x => <ShadeTree key={x} x={x} y={r1(front(x) + 14)} s={.45} />)}
  </svg>
}

// ---------- Cups, kettle, steam ----------

// A porcelain cup on its saucer, 220 × 170, handle on the left.
function CupShape({ id }: { id: string }) {
  const body = 'M40 60C40 120 70 148 110 148C150 148 180 120 180 60Z'
  return <g className="te-cup">
    <ellipse className="te-saucer-shadow" cx="112" cy="158" rx="104" ry="11" />
    <ellipse className="te-china" cx="110" cy="150" rx="100" ry="15" />
    <ellipse className="te-china-shade" cx="110" cy="148" rx="66" ry="8" />
    <path className="te-cup-handle" d="M44 76C6 70 6 124 54 124" />
    <clipPath id={id + 'cup'}><path d={body} /></clipPath>
    <path className="te-china" d={body} />
    <g clipPath={`url(#${id}cup)`}>
      <path className="te-china-shade" d="M150 50C160 110 140 140 104 152H200V50Z" />
      <rect className="te-cup-band" x="30" y="78" width="160" height="10" />
      {[70, 110, 150].map(x => <path key={x} className="te-cup-leaf" d={`M${x - 9} 104C${x - 4} 96 ${x + 4} 96 ${x + 9} 104C${x + 4} 110 ${x - 4} 110 ${x - 9} 104Z`} />)}
    </g>
    <ellipse className="te-china-rim" cx="110" cy="60" rx="70" ry="13" />
    <ellipse className="te-tea" cx="110" cy="62" rx="62" ry="9.5" />
    <ellipse className="te-tea-shine" cx="92" cy="60" rx="20" ry="3" />
  </g>
}

export function Cup({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={className} viewBox="0 0 220 172" aria-hidden="true" focusable="false"><CupShape id={id} /></svg>
}

// An enamel kettle, 200 × 180, spout on the left.
function KettleShape() {
  return <g className="te-kettle">
    <path className="te-kettle-handle" d="M64 66C62 14 138 14 136 66" />
    <path className="te-kettle-body" d="M10 64C18 66 28 82 44 104L52 112C40 92 26 74 18 60Z" />
    <path className="te-kettle-body" d="M42 156C30 108 52 66 100 64C148 66 170 108 158 156Z" />
    <path className="te-kettle-shade" d="M120 70C150 86 160 120 152 156H128C138 124 136 92 120 70Z" />
    <rect className="te-kettle-base" x="38" y="150" width="124" height="12" rx="6" />
    <ellipse className="te-kettle-lid" cx="100" cy="66" rx="34" ry="8" />
    <circle className="te-kettle-knob" cx="100" cy="55" r="7" />
    <path className="te-kettle-band" d="M48 128C80 136 120 136 152 128" />
    <path className="te-kettle-shine" d="M64 96C56 110 55 126 58 142" />
    <ellipse className="te-kettle-shine is-dot" cx="72" cy="84" rx="4" ry="6" />
  </g>
}

export function Kettle({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 200 172" aria-hidden="true" focusable="false"><KettleShape /></svg>
}

// Three curls of steam, animated in CSS.
export function Steam({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 120 220" aria-hidden="true" focusable="false">
    <path className="te-wisp is-1" d="M60 214C40 184 80 162 60 132C40 102 78 82 60 50C48 30 62 14 58 4" />
    <path className="te-wisp is-2" d="M38 210C22 184 54 168 38 142C24 120 50 100 36 78" />
    <path className="te-wisp is-3" d="M84 210C100 186 70 168 86 142C100 120 74 102 88 82" />
  </svg>
}

// The kettle pouring into a cup, for the closing.
export function TeaService({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={className} viewBox="0 0 400 250" aria-hidden="true" focusable="false">
    <ellipse className="te-table-shadow" cx="200" cy="238" rx="190" ry="9" />
    <g transform="translate(30 106) scale(.78)"><CupShape id={id} /></g>
    <path className="te-pour" d="M181 121C170 126 158 138 146 156" />
    <g className="te-kettle-tilt"><g transform="translate(214 90) scale(.9)"><KettleShape /></g></g>
  </svg>
}

// Two leaves and a bud.
export function Sprig({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 90 112" aria-hidden="true" focusable="false">
    <path className="te-stem" d="M45 110C44 82 47 52 45 20" />
    <path className="te-leaf" d="M44 66C20 64 6 50 4 32C22 34 38 44 44 66Z" />
    <path className="te-leaf is-2" d="M46 48C70 44 84 30 86 12C66 14 52 26 46 48Z" />
    <path className="te-bud" d="M45 24C40 14 42 6 47 0C51 8 51 16 45 24Z" />
    <path className="te-vein" d="M44 66C30 54 18 44 8 35M46 48C58 38 70 28 82 15" />
  </svg>
}

// A single tea leaf, used as a bullet and on the tags.
export function Leaf({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 40 24" aria-hidden="true" focusable="false">
    <path className="te-leaf" d="M2 12C10 2 26 0 38 12C26 24 10 22 2 12Z" />
    <path className="te-vein" d="M2 12H34M14 12L19 7M14 12L19 17M24 12L28 8M24 12L28 16" />
  </svg>
}

// The planter's bungalow on its hill, for the venue.
export function Estate({ className }: { className?: string }) {
  const surface: Surface = x => 92 - 18 * Math.sin((x - 20) / 80)
  return <svg className={className} viewBox="0 0 260 150" aria-hidden="true" focusable="false">
    <path className="te-band-ground" d={line(surface, 0, 260, 10) + 'L260 150L0 150Z'} />
    {[0, 1, 2, 3].map(k => <path key={k} className="te-band-row" d={line(surface, 0, 260, 10, () => 12 + k * 13)} strokeWidth={7 + k} strokeDashoffset={k * 23} />)}
    <Bungalow x={150} y={r1(surface(150) + 4)} s={.78} />
    <ShadeTree x={52} y={r1(surface(52) + 6)} s={.62} />
    <ShadeTree x={232} y={r1(surface(232) + 6)} s={.5} />
  </svg>
}
