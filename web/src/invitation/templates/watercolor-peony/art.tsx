// Watercolour Peony artwork, drawn in code. Peonies are rings of ruffled
// petals glazed over each other (multiply), so overlaps deepen the way layered
// washes do. Washes are blurred SVG blobs with displaced, pooled edges. Every
// colour comes from CSS custom properties, so one drawing serves each palette.
import type { CSSProperties } from 'react'

type Point = [number, number]
const r2 = (n: number) => Math.round(n * 10) / 10

// A small seeded random, so the hand-made wobble is the same on every render.
function seeded(seed: number) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

// A soft closed blob through jittered points on a circle.
function blob(cx: number, cy: number, r: number, seed: number, n = 9, jitter = .34) {
  const rnd = seeded(seed)
  const pts: Point[] = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + (rnd() - .5) * .35
    const rr = r * (1 - jitter / 2 + rnd() * jitter)
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]
  })
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  let d = 'M' + mid(pts[n - 1], pts[0]).map(r2).join(' ')
  pts.forEach((p, i) => { const m = mid(p, pts[(i + 1) % n]); d += `Q${r2(p[0])} ${r2(p[1])} ${r2(m[0])} ${r2(m[1])}` })
  return d + 'Z'
}

// One ruffled peony petal, base at the flower centre (100, 100), pointing up.
function petal(r: number, w: number, seed: number) {
  const rnd = seeded(seed), j = () => 1 + (rnd() - .5) * .16
  const x = (f: number) => r2(100 + w * f), y = (f: number) => r2(100 - r * f)
  return `M100 100C${x(-.55)} ${y(.22)} ${x(-1 * j())} ${y(.58)} ${x(-.82)} ${y(.84)}` +
    `Q${x(-.6)} ${y(1.02 * j())} ${x(-.3)} ${y(.92)}Q${x(0)} ${y(1.07 * j())} ${x(.3)} ${y(.94)}` +
    `Q${x(.62)} ${y(1.01 * j())} ${x(.82)} ${y(.83)}C${x(1 * j())} ${y(.58)} ${x(.55)} ${y(.22)} 100 100Z`
}

// Rings from the outside in: count, length, width, opacity.
const rings: [number, number, number, number][] = [[8, 88, 44, .55], [7, 70, 40, .66], [6, 50, 31, .76], [5, 31, 22, .86]]
const flower = rings.map(([count, r, w, o], k) => ({
  o, paths: Array.from({ length: count }, (_, i) => {
    const rnd = seeded(k * 31 + i * 7 + 3)
    return { d: petal(r, w, k * 17 + i), turn: r2((360 / count) * i + k * 23 + (rnd() - .5) * 14) }
  }),
}))
const creases = [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ turn: i * 45 + 9, d: i % 2 ? 'M101 44C99 34 99 26 96 18' : 'M99 40C100 32 103 24 104 16' }))
// Inner rings sit a little higher and flatter, so the flower reads as a cup.
const cup = (k: number) => `translate(0 ${-k * 4}) translate(100 100) scale(1 ${1 - k * .035}) translate(-100 -100)`
const stamens = Array.from({ length: 9 }, (_, i) => {
  const a = i * 2.4, rr = 5 + (i % 3) * 3.4
  return [r2(100 + Math.cos(a) * rr), r2(100 + Math.sin(a) * rr)]
})

type Tone = 'a' | 'b'
type Place = { x?: number; y?: number; size?: number; delay?: number }

export function Peony({ tone = 'a', sketch, x, y, size, delay, className }: Place & { tone?: Tone; sketch?: boolean; className?: string }) {
  const fill = sketch ? 'none' : `url(#wp-g-${tone})`
  return <svg className={'wp-peony' + (sketch ? ' is-sketch' : '') + (className ? ' ' + className : '')} viewBox="0 0 200 200" x={x} y={y} width={size} height={size}
    style={delay !== undefined ? { '--d': delay + 's' } as CSSProperties : undefined} aria-hidden="true" focusable="false" overflow="visible">
    <g filter={sketch ? undefined : 'url(#wp-f-edge)'}>
      {flower.map((ring, k) => <g key={k} transform={cup(k)}><g className={'wp-ring is-' + k} style={{ '--k': k } as CSSProperties}>
        {ring.paths.map(p => <path key={p.turn} d={p.d} transform={`rotate(${p.turn} 100 100)`} fill={fill} fillOpacity={ring.o} className="wp-petal" />)}
      </g></g>)}
      {!sketch && <g className="wp-ring is-1 wp-creases" style={{ '--k': 1 } as CSSProperties}>{creases.map(c => <path key={c.turn} d={c.d} transform={`rotate(${c.turn} 100 100)`} />)}</g>}
      <g transform={cup(4)}><g className="wp-ring is-4 wp-heart" style={{ '--k': 4 } as CSSProperties}>
        <path d="M92 98C94 90 104 89 107 96M95 106C100 110 107 107 108 101M91 101C90 96 93 92 97 92" />
        {!sketch && stamens.map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r="1.9" />)}
      </g></g>
    </g>
  </svg>
}

export function Bud({ tone = 'a', sketch, x, y, size, delay, turn = 0 }: Place & { tone?: Tone; sketch?: boolean; turn?: number }) {
  const fill = sketch ? 'none' : `url(#wp-g-${tone}-bud)`
  return <svg className={'wp-bud' + (sketch ? ' is-sketch' : '')} viewBox="0 0 100 100" x={x} y={y} width={size} height={size} overflow="visible"
    style={delay !== undefined ? { '--d': delay + 's' } as CSSProperties : undefined} aria-hidden="true" focusable="false">
    <g transform={`rotate(${turn} 50 50)`} filter={sketch ? undefined : 'url(#wp-f-edge)'}>
      <path className="wp-stem" d="M50 62C50 76 46 88 40 98" />
      <path className="wp-sepal" d="M50 66C38 66 30 58 30 48C40 50 47 56 50 66ZM50 66C62 66 70 58 70 48C60 50 53 56 50 66Z" />
      <g className="wp-bud-head">
        <path d="M50 64C34 62 28 46 34 34C40 24 48 22 50 20C56 26 66 30 66 42C66 54 60 62 50 64Z" fill={fill} fillOpacity=".75" />
        <path d="M50 64C42 58 40 44 46 30C52 38 58 48 50 64Z" fill={fill} fillOpacity=".7" />
      </g>
    </g>
  </svg>
}

// Silver-dollar eucalyptus: round leaves alternating along a curved stem.
const stem: [Point, Point, Point] = [[24, 192], [56, 64], [180, 22]]
const at = (t: number): Point => {
  const [a, c, b] = stem, u = 1 - t
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]
}
const eucalyptus = Array.from({ length: 9 }, (_, i) => {
  const t = .1 + i * .1, [px, py] = at(t), [qx, qy] = at(t + .01)
  const ang = Math.atan2(qy - py, qx - px), side = i % 2 ? 1 : -1, size = 17 - i * 1.1
  const cx = px + Math.cos(ang + side * Math.PI / 2) * size * 1.05, cy = py + Math.sin(ang + side * Math.PI / 2) * size * 1.05
  return { px: r2(px), py: r2(py), cx: r2(cx), cy: r2(cy), r: r2(size), turn: r2(ang * 180 / Math.PI) }
})

export function Eucalyptus({ sketch, x, y, size, turn = 0, delay, flip }: Place & { sketch?: boolean; turn?: number; flip?: boolean }) {
  return <svg className={'wp-euc' + (sketch ? ' is-sketch' : '')} viewBox="0 0 200 200" x={x} y={y} width={size} height={size} overflow="visible"
    style={delay !== undefined ? { '--d': delay + 's' } as CSSProperties : undefined} aria-hidden="true" focusable="false">
    <g transform={`rotate(${turn} 100 100)${flip ? ' translate(200 0) scale(-1 1)' : ''}`} filter={sketch ? undefined : 'url(#wp-f-edge)'}>
      <path className="wp-stem" d={`M${stem[0].join(' ')}Q${stem[1].join(' ')} ${stem[2].join(' ')}`} />
      {eucalyptus.map((leaf, i) => <g key={i}>
        <path className="wp-stem" d={`M${leaf.px} ${leaf.py}L${leaf.cx} ${leaf.cy}`} />
        <ellipse className="wp-round-leaf" cx={leaf.cx} cy={leaf.cy} rx={leaf.r} ry={r2(leaf.r * .86)} transform={`rotate(${leaf.turn} ${leaf.cx} ${leaf.cy})`}
          fill={sketch ? 'none' : 'url(#wp-g-leaf)'} />
      </g>)}
    </g>
  </svg>
}

// A long pointed peony leaf pair.
export function Leaves({ sketch, x, y, size, turn = 0, delay }: Place & { sketch?: boolean; turn?: number }) {
  const fill = sketch ? 'none' : 'url(#wp-g-leaf)'
  return <svg className={'wp-leaves' + (sketch ? ' is-sketch' : '')} viewBox="0 0 200 100" x={x} y={y} width={size} height={size === undefined ? undefined : size / 2}
    overflow="visible" style={delay !== undefined ? { '--d': delay + 's' } as CSSProperties : undefined} aria-hidden="true" focusable="false">
    <g transform={`rotate(${turn} 100 50)`} filter={sketch ? undefined : 'url(#wp-f-edge)'}>
      <path className="wp-leaf" fill={fill} d="M100 50C120 26 158 18 196 26C170 44 136 58 100 50Z" />
      <path className="wp-leaf" fill={fill} d="M100 50C84 30 50 22 6 34C34 54 70 62 100 50Z" />
      <path className="wp-leaf" fill={fill} d="M100 50C110 66 132 84 168 90C150 70 128 54 100 50Z" />
      <path className="wp-vein" d="M104 48C134 34 162 28 190 27M96 49C70 38 40 34 12 35M104 54C124 66 144 80 164 88" />
    </g>
  </svg>
}

// Arrangements. Each child is placed in the arrangement's own grid.
type Arrangement = 'corner' | 'spray' | 'crescent' | 'sprig'
export function Bouquet({ kind, sketch, className, slow }: { kind: Arrangement; sketch?: boolean; className?: string; slow?: boolean }) {
  const s = sketch, d = (n: number) => slow ? n : undefined
  const views: Record<Arrangement, [string, React.ReactNode]> = {
    corner: ['0 0 320 300', <>
      <Eucalyptus sketch={s} x={150} y={110} size={170} turn={18} delay={d(.75)} />
      <Leaves sketch={s} x={-10} y={150} size={170} turn={30} delay={d(.6)} />
      <Leaves sketch={s} x={150} y={20} size={150} turn={-28} delay={d(.65)} />
      <Peony sketch={s} x={64} y={18} size={190} delay={d(.5)} />
      <Peony sketch={s} tone="b" x={-4} y={150} size={128} delay={d(.8)} />
      <Bud sketch={s} x={218} y={176} size={64} turn={130} delay={d(1.05)} />
      <Bud sketch={s} tone="b" x={16} y={8} size={54} turn={-50} delay={d(1.1)} />
    </>],
    spray: ['0 0 260 180', <>
      <Eucalyptus x={110} y={-10} size={150} turn={50} />
      <Leaves x={0} y={84} size={130} turn={18} />
      <Peony x={40} y={14} size={140} />
      <Bud tone="b" x={164} y={104} size={56} turn={120} />
    </>],
    crescent: ['0 0 520 260', <>
      <Eucalyptus x={-10} y={40} size={200} turn={-62} />
      <Eucalyptus x={330} y={40} size={200} turn={62} flip />
      <Leaves x={100} y={150} size={150} turn={-12} />
      <Leaves x={270} y={150} size={150} turn={12} />
      <Peony tone="b" x={92} y={70} size={150} />
      <Peony tone="b" x={278} y={70} size={150} />
      <Peony x={168} y={30} size={190} />
      <Bud x={60} y={52} size={60} turn={-70} />
      <Bud tone="b" x={402} y={52} size={60} turn={70} />
    </>],
    sprig: ['0 0 160 120', <>
      <Eucalyptus x={10} y={-20} size={140} turn={40} />
      <Bud x={92} y={50} size={56} turn={110} />
    </>],
  }
  const [box, body] = views[kind]
  return <svg className={'wp-bouquet is-' + kind + (className ? ' ' + className : '')} viewBox={box} aria-hidden="true" focusable="false" overflow="visible">{body}</svg>
}

// Washes: three soft blobs per preset, tone is one of the palette's wash colours.
const washPresets: [number, number, number, number, 'a' | 'b' | 'c' | 'd'][][] = [
  [[150, 150, 112, 1, 'a'], [92, 196, 66, 2, 'b'], [208, 104, 60, 3, 'c']],
  [[150, 150, 116, 4, 'b'], [204, 190, 70, 5, 'a'], [96, 100, 58, 6, 'c']],
  [[150, 150, 110, 7, 'c'], [100, 110, 70, 8, 'a'], [206, 206, 54, 9, 'd']],
  [[150, 150, 114, 10, 'd'], [208, 112, 64, 11, 'c'], [98, 196, 60, 12, 'b']],
]
const washes = washPresets.map(preset => preset.map(([cx, cy, r, seed, tone]) => ({ d: blob(cx, cy, r, seed * 13), tone })))

export function Wash({ preset = 0, soft, className, style }: { preset?: number; soft?: boolean; className?: string; style?: CSSProperties }) {
  return <svg className={'wp-wash' + (className ? ' ' + className : '')} viewBox="0 0 300 300" aria-hidden="true" focusable="false" style={style} overflow="visible">
    <g filter={soft ? 'url(#wp-f-bleed)' : 'url(#wp-f-wash)'}>
      {washes[preset % washes.length].map((w, i) => <path key={i} d={w.d} className={'wp-w is-' + w.tone} />)}
    </g>
  </svg>
}

// A tapered brushstroke used under headings.
export function Stroke({ className }: { className?: string }) {
  return <svg className={'wp-stroke' + (className ? ' ' + className : '')} viewBox="0 0 220 24" aria-hidden="true" focusable="false" preserveAspectRatio="none">
    <path filter="url(#wp-f-edge)" d="M4 15C30 8 70 7 110 9C150 11 186 9 216 6C200 13 160 17 112 17C70 17 36 20 4 15Z" />
  </svg>
}

// A water drop: the opening's tap target.
export function Drop() {
  return <svg className="wp-drop" viewBox="0 0 60 80" aria-hidden="true" focusable="false">
    <path d="M30 4C38 22 52 36 52 52C52 66 42 76 30 76C18 76 8 66 8 52C8 36 22 22 30 4Z" fill="url(#wp-g-drop)" filter="url(#wp-f-edge)" />
    <path className="wp-drop-shine" d="M19 50C19 42 23 35 27 30" />
  </svg>
}

// Gradients and filters, rendered once per page and shared by every drawing.
export function ArtDefs() {
  const stops = (names: string[]) => names.map((name, i) => <stop key={name} offset={i / (names.length - 1)} className={'wp-s-' + name} />)
  return <svg className="wp-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="wp-g-a" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="96">{stops(['heart', 'p3', 'p2', 'p1'])}</radialGradient>
      <radialGradient id="wp-g-b" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="96">{stops(['heart-b', 'p3b', 'p2b', 'p1b'])}</radialGradient>
      <linearGradient id="wp-g-a-bud" x1="0" y1="1" x2=".4" y2="0">{stops(['p3', 'p2', 'p1'])}</linearGradient>
      <linearGradient id="wp-g-b-bud" x1="0" y1="1" x2=".4" y2="0">{stops(['p3b', 'p2b', 'p1b'])}</linearGradient>
      <linearGradient id="wp-g-leaf" x1="0" y1="0" x2="1" y2="1">{stops(['l1', 'l2'])}</linearGradient>
      <linearGradient id="wp-g-drop" x1=".2" y1="0" x2=".8" y2="1">{stops(['p2', 'p3', 'heart'])}</linearGradient>
      <filter id="wp-f-edge" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id="wp-f-wash" x="-25%" y="-25%" width="150%" height="150%">
        <feTurbulence type="fractalNoise" baseFrequency=".016" numOctaves="3" seed="7" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="38" xChannelSelector="R" yChannelSelector="G" result="shape" />
        <feGaussianBlur in="shape" stdDeviation="2.2" result="soft" />
        <feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="1" seed="2" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.35" result="speckle" />
        <feComposite in="soft" in2="speckle" operator="in" />
      </filter>
      <filter id="wp-f-bleed" x="-35%" y="-35%" width="170%" height="170%">
        <feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="2" seed="11" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="46" xChannelSelector="R" yChannelSelector="G" result="shape" />
        <feGaussianBlur in="shape" stdDeviation="9" />
      </filter>
    </defs>
  </svg>
}
