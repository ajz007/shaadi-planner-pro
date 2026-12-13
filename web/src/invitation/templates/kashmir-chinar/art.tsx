// Chinar & Snow artwork. Everything is drawn here from simple geometry and
// coloured through the template's CSS custom properties, so one set of art
// serves every palette: chinar leaves, a shikara, layered peaks with snow,
// papier-mâché flower painting, kani paisleys and walnut carving.
import { useId, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'

type Point = [number, number]
const r1 = (n: number) => Math.round(n * 10) / 10

// The chinar leaf: five pointed lobes with a tooth on every edge, on a 100 × 100
// grid with the stem at the bottom. Built once and shared with the canvas fall.
const leafOutline: Point[] = [
  [50, 84], [38, 80], [5, 62], [31, 54], [13, 22], [39, 34], [50, 3], [61, 34], [87, 22], [69, 54], [95, 62], [62, 80],
]
function buildLeaf() {
  let d = `M${leafOutline[0][0]} ${leafOutline[0][1]}`
  for (let i = 1; i <= leafOutline.length; i++) {
    const a = leafOutline[i - 1], b = leafOutline[i % leafOutline.length]
    const edge = i > 1 && i < leafOutline.length
    if (edge) {
      // One small tooth just past the middle of each lobe edge, pointing outward.
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
      let nx = -dy / length, ny = dx / length
      const mx = a[0] + dx * .5, my = a[1] + dy * .5
      if ((mx - 50) * nx + (my - 48) * ny < 0) { nx = -nx; ny = -ny }
      d += `L${r1(a[0] + dx * .46 + nx * 3.6)} ${r1(a[1] + dy * .46 + ny * 3.6)}L${r1(a[0] + dx * .56)} ${r1(a[1] + dy * .56)}`
    }
    d += `L${b[0]} ${b[1]}`
  }
  return d + 'Z'
}
export const leafPath = buildLeaf()
const veins = 'M50 98V84M50 84L50 12M50 84L17 27M50 84L83 27M50 84L10 61M50 84L90 61'

export function ChinarLeaf({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={'kc-leaf ' + (className ?? '')} style={style} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <path d={leafPath} className="kc-leaf-body" />
    <path d={veins} className="kc-leaf-veins" />
  </svg>
}

// A curving branch with leaves in four autumn tones, entering from the top right.
const branchLeaves: [number, number, number, number, number][] = [
  // x, y, rotation, scale, colour 1–4
  [214, 34, 160, .55, 1], [176, 62, 130, .62, 2], [150, 30, 196, .46, 3], [118, 92, 118, .6, 1],
  [92, 64, 176, .44, 4], [70, 122, 104, .56, 2], [40, 140, 140, .46, 3], [128, 132, 70, .4, 4], [246, 70, 110, .44, 3],
]
export function ChinarBranch({ className }: { className?: string }) {
  return <svg className={'kc-branch ' + (className ?? '')} viewBox="0 0 300 200" aria-hidden="true" focusable="false">
    <path d="M304 4C250 20 200 40 160 70C120 100 86 118 42 150" className="kc-twig is-main" />
    <path d="M200 44C206 60 222 72 246 76M160 70C146 60 140 44 150 32M120 98C120 112 124 124 130 134M86 118C82 104 86 90 94 70" className="kc-twig" />
    {branchLeaves.map(([x, y, angle, scale, tone], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale}) translate(-50 -96)`}>
      <path d={leafPath} className={'kc-leaf-body is-' + tone} />
      <path d={veins} className="kc-leaf-veins" />
    </g>)}
  </svg>
}

// Three ridges of peaks with snow caps, a shoreline and a row of poplars.
function cap([px, py]: Point, [lx, ly]: Point, [rx, ry]: Point, depth: number) {
  const left = px - (px - lx) * depth / (ly - py), right = px + (rx - px) * depth / (ry - py)
  const steps = 5, y = py + depth
  let d = `M${px} ${py}L${r1(right)} ${y}`
  for (let i = 1; i < steps; i++) d += `L${r1(right - (right - left) * i / steps)} ${r1(y + (i % 2 ? -6 : 3))}`
  return d + `L${r1(left)} ${y}Z`
}
const far: Point[] = [[0, 200], [90, 150], [150, 172], [240, 92], [300, 140], [370, 112], [450, 168], [540, 64], [612, 130], [680, 104],
  [760, 160], [850, 82], [930, 140], [1010, 112], [1090, 164], [1200, 118]]
const peaks = [3, 7, 11, 13]
const poplars = [70, 92, 300, 318, 336, 690, 712, 960, 980, 1000, 1130]
// On landscape screens the ridges stretch sideways instead of being cropped,
// so the snow peaks always stay in view; on phones they keep their shape.
const landscape = '(min-aspect-ratio: 5/4)'
const subscribe = (change: () => void) => {
  const query = matchMedia(landscape)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}
const useLandscape = () => useSyncExternalStore(subscribe, () => matchMedia(landscape).matches, () => false)
export function Peaks({ className, reflect }: { className?: string; reflect?: boolean }) {
  const wide = useLandscape()
  return <svg className={'kc-peaks ' + (className ?? '')} viewBox="0 0 1200 300" preserveAspectRatio={wide ? 'none' : 'xMidYMax slice'} aria-hidden="true" focusable="false">
    <path className="kc-ridge is-far" d={'M' + far.map(p => p.join(' ')).join('L') + 'V300H0Z'} />
    {peaks.map(i => <path key={i} className="kc-snowcap" d={cap(far[i], far[i - 1], far[i + 1], i === 7 ? 34 : 24)} />)}
    <path className="kc-ridge is-mid" d="M0 246L120 192L210 222L330 164L420 206L520 176L640 232L760 172L880 214L990 182L1100 226L1200 196V300H0Z" />
    <path className="kc-ridge is-mid-cap" d="M330 164L346 176L338 175L330 181L322 175L314 178ZM760 172L776 183L768 182L760 188L752 182L745 184Z" />
    <path className="kc-ridge is-near" d="M0 286Q150 262 300 280T600 276T900 282T1200 270V300H0Z" />
    {!reflect && poplars.map(x => <ellipse key={x} className="kc-poplar" cx={x} cy={268 - (x % 3) * 3} rx="6" ry={22 + (x % 4) * 3} />)}
  </svg>
}

// A full shikara for the opening: long hull with raised ends, a fringed
// canopy on four poles, cushions and a heart-shaped paddle.
export function Shikara({ className }: { className?: string }) {
  const fringe = Array.from({ length: 15 }, (_, i) => 94 + i * 9.4)
  return <svg className={'kc-shikara ' + (className ?? '')} viewBox="0 0 320 120" aria-hidden="true" focusable="false">
    <path className="kc-paddle" d="M40 18L70 88" />
    <path className="kc-paddle-blade" d="M70 86C64 90 64 100 71 104C74 106 77 104 76 100C80 101 82 97 80 93C78 88 74 86 70 86Z" />
    <path className="kc-canopy" d="M88 38Q160 18 232 38Z" />
    <path className="kc-canopy-edge" d="M88 38Q160 18 232 38" />
    {fringe.map((x, i) => <circle key={x} cx={r1(x)} cy="40" r="4.4" className={i % 2 ? 'kc-fringe' : 'kc-fringe is-alt'} />)}
    {[96, 132, 188, 224].map(x => <path key={x} className="kc-pole" d={`M${x} 40V78`} />)}
    <path className="kc-curtain" d="M92 42C104 50 100 62 98 74L92 74Z M228 42C216 50 220 62 222 74L228 74Z" />
    <path className="kc-cushion" d="M104 66H216Q218 78 210 78H110Q102 78 104 66Z" />
    <path className="kc-cushion-line" d="M120 66V78M140 66V78M160 66V78M180 66V78M200 66V78" />
    <path className="kc-hull" d="M4 52C18 66 38 80 80 84H240C282 80 302 66 316 46L312 46C296 62 276 72 240 74H80C46 72 26 64 10 50Z" />
    <path className="kc-hull" d="M10 50C26 64 46 72 80 74H240C276 72 296 62 312 46C300 72 280 90 240 94H80C42 92 20 76 4 52Z" />
    <path className="kc-hull-line" d="M24 66C44 80 64 84 90 85H230C258 84 280 78 298 64" />
    <circle cx="5" cy="51" r="3" className="kc-tip" /><circle cx="315" cy="45" r="3" className="kc-tip" />
  </svg>
}

// The hull alone, as the deck each function's canopy card rests on.
export function Hull({ className }: { className?: string }) {
  return <svg className={'kc-hullart ' + (className ?? '')} viewBox="0 0 320 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path className="kc-hull" d="M2 6C16 22 38 38 80 42H240C282 38 304 22 318 2L314 2C298 18 276 28 240 30H80C46 28 24 18 8 4Z" />
    <path className="kc-hull" d="M8 4C24 18 46 28 80 30H240C276 28 298 18 314 2C302 30 280 50 240 54H80C40 52 18 32 2 6Z" />
    <path className="kc-hull-line" d="M22 24C44 38 64 42 90 43H230C258 42 280 36 298 22" />
  </svg>
}

// Papier-mâché painting: small flowers, buds and leaves on lacquer. One tile,
// repeated, fills any panel frame or lid.
export function Lacquer({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const petals = [0, 72, 144, 216, 288]
  return <svg className={'kc-lacquer ' + (className ?? '')} aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="36" height="36" patternUnits="userSpaceOnUse">
        <g transform="translate(9 9)">
          {petals.map(a => <ellipse key={a} cx="0" cy="-3.6" rx="2.4" ry="3.6" className="kc-paint-1" transform={`rotate(${a})`} />)}
          <circle r="1.7" className="kc-paint-gold" />
        </g>
        <path d="M14 13C18 13 21 16 22 19C18 19 15 17 14 13Z" className="kc-paint-leaf" />
        <path d="M4 15C2 18 2 21 4 23C6 21 6 18 4 15Z" className="kc-paint-leaf" />
        <g transform="translate(27 27)">
          {petals.map(a => <ellipse key={a} cx="0" cy="-2.6" rx="1.8" ry="2.6" className="kc-paint-2" transform={`rotate(${a + 36})`} />)}
          <circle r="1.2" className="kc-paint-gold" />
        </g>
        <path d="M22 32C20 29 20 26 23 24C24 27 24 30 22 32Z" className="kc-paint-leaf" />
        <circle cx="27" cy="9" r="1.1" className="kc-paint-gold" /><circle cx="31" cy="12" r=".8" className="kc-paint-2" />
        <circle cx="9" cy="28" r="1" className="kc-paint-gold" /><circle cx="13" cy="31" r=".8" className="kc-paint-1" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" className="kc-lacquer-ground" />
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// A kani-shawl paisley with an inner paisley, a flower in its belly and a
// row of dots following its curve.
export const paisleyPath = 'M48 116C20 116 6 94 10 72C14 48 36 40 44 26C50 15 50 8 46 2C64 6 78 20 82 40C88 66 84 92 70 106C64 112 56 116 48 116Z'
export function Paisley({ className, style }: { className?: string; style?: CSSProperties }) {
  const dots: Point[] = [[16, 90], [15, 74], [20, 60], [30, 50], [40, 42], [50, 32], [56, 20], [68, 26], [76, 42], [78, 60], [77, 80], [70, 98], [58, 108], [40, 109], [26, 103]]
  return <svg className={'kc-paisley ' + (className ?? '')} style={style} viewBox="0 0 92 120" aria-hidden="true" focusable="false">
    <path d={paisleyPath} className="kc-paisley-body" />
    <path d={paisleyPath} className="kc-paisley-inner" transform="translate(48 82) scale(.62) translate(-48 -82)" />
    {dots.map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="1.6" className="kc-paisley-dot" />)}
    <g transform="translate(47 84)">
      {[0, 60, 120, 180, 240, 300].map(a => <ellipse key={a} cy="-6" rx="3.4" ry="6" className="kc-paisley-petal" transform={`rotate(${a})`} />)}
      <circle r="3" className="kc-paisley-core" />
    </g>
    <path d="M47 62C46 56 50 50 56 46M47 62C44 54 38 52 32 54" className="kc-paisley-vine" />
  </svg>
}

// The rule under each heading: a leaf, a fine line and a paisley pair.
export function Rule({ className }: { className?: string }) {
  return <svg className={'kc-rule ' + (className ?? '')} viewBox="0 0 240 28" aria-hidden="true" focusable="false">
    <path d="M6 14H82M158 14H234" className="kc-rule-line" />
    <circle cx="88" cy="14" r="1.8" className="kc-rule-dot" /><circle cx="152" cy="14" r="1.8" className="kc-rule-dot" />
    <g transform="translate(103 14) rotate(-90) scale(.19) translate(-46 -60)"><path d={paisleyPath} className="kc-rule-paisley" /></g>
    <g transform="translate(137 14) rotate(90) scale(-.19 .19) translate(-46 -60)"><path d={paisleyPath} className="kc-rule-paisley" /></g>
    <g transform="translate(120 14) scale(.2) translate(-50 -50)"><path d={leafPath} className="kc-rule-leaf" /></g>
  </svg>
}

// Walnut carving: a running vine of leaves and small rosettes, repeated along
// a strip of wood.
export function Carving({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'kc-carving ' + (className ?? '')} aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="64" height="22" patternUnits="userSpaceOnUse">
        <path d="M0 11C10 2 22 2 32 11C42 20 54 20 64 11" className="kc-carve-line" />
        <path d="M14 6C12 2 16 0 19 2C19 5 17 7 14 6Z M46 16C48 20 44 22 41 20C41 17 43 15 46 16Z" className="kc-carve-leaf" />
        <circle cx="32" cy="11" r="2.6" className="kc-carve-rose" /><circle cx="0" cy="11" r="1.4" className="kc-carve-rose" /><circle cx="64" cy="11" r="1.4" className="kc-carve-rose" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// A carved-wood ceiling lattice (octagons and squares) for quiet backgrounds.
export function Lattice({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'kc-lattice ' + (className ?? '')} aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
        <path d="M16 0H40L56 16V40L40 56H16L0 40V16Z M40 0L56 16 M0 16L16 0 M0 40L16 56 M40 56L56 40" className="kc-lattice-line" />
        <path d="M28 18L38 28L28 38L18 28Z" className="kc-lattice-line" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// A houseboat moored below the peaks, with a shikara alongside, for the venue.
export function Houseboat({ className }: { className?: string }) {
  const windows = [74, 104, 134, 164, 194, 224, 254]
  return <svg className={'kc-houseboat ' + (className ?? '')} viewBox="0 0 360 170" aria-hidden="true" focusable="false">
    <rect width="360" height="122" className="kc-hb-sky" />
    <path d="M0 96L48 64L84 82L138 40L180 74L226 54L268 82L318 50L360 72V122H0Z" className="kc-ridge is-far" />
    <path d="M138 40L150 50L144 49L138 54L132 49L126 51Z M318 50L330 59L324 58L318 62L312 58L306 60Z" className="kc-snowcap" />
    <rect y="120" width="360" height="50" className="kc-hb-lake" />
    <path d="M40 66H316L304 50H54Z" className="kc-hb-roof" />
    <path d="M60 66H296V104H60Z" className="kc-hb-cabin" />
    {windows.map(x => <path key={x} d={`M${x} 98V80Q${x + 9} 70 ${x + 18} 80V98Z`} className="kc-hb-window" />)}
    <path d="M56 66H300" className="kc-hb-trim" />
    {Array.from({ length: 31 }, (_, i) => <path key={i} d={`M${54 + i * 8.2} 104V112`} className="kc-hb-rail" />)}
    <path d="M50 104H306M50 112H306" className="kc-hb-trim" />
    <path d="M24 112C34 120 44 124 70 124H290C316 124 330 118 340 108L336 112C320 118 306 120 290 120H70C46 120 34 116 28 110Z" className="kc-hull" />
    <path d="M28 112H334L328 124H36Z" className="kc-hull" />
    <path d="M30 140H330M70 150H290M120 158H240" className="kc-hb-ripple" />
    <path d="M196 132C204 138 214 140 232 140H300C316 140 326 136 334 128C328 142 316 146 300 146H232C214 146 202 142 196 132Z" className="kc-hull" />
    <path d="M240 140V128H290V140" className="kc-hb-trim" />
    <path d="M236 128Q265 120 294 128Z" className="kc-canopy" />
  </svg>
}
