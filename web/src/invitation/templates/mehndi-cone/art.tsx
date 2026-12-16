// Mehndi Cone artwork. Every motif is drawn from geometry in code and coloured
// through CSS custom properties. The hero mandala is one list of strokes, each
// with the moment the cone pipes it, so the opening canvas and the static SVG
// draw exactly the same pattern.
import type { CSSProperties } from 'react'

type Pt = [number, number]
// A piped stroke: points in a 400×400 box centred on 0,0, line width, the
// moment it starts and how long it takes (seconds), and whether the cone
// follows it. A dot is a single point.
export type Stroke = { p: Pt[]; w: number; s: number; d: number; lead?: boolean; dot?: boolean }

const r2 = (n: number) => Math.round(n * 10) / 10
function rot([x, y]: Pt, deg: number): Pt {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  return [x * c - y * s, x * s + y * c]
}
const polar = (r: number, deg: number): Pt => rot([0, -r], deg)

function cubic(a: Pt, b: Pt, c: Pt, d: Pt, n: number, skipFirst = false) {
  const out: Pt[] = []
  for (let i = skipFirst ? 1 : 0; i <= n; i++) {
    const t = i / n, u = 1 - t
    out.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
      u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]])
  }
  return out
}

// A pointed petal from radius r0 to r1 on the vertical axis, traced up the
// right side and back down the left.
function petalPts(r0: number, r1: number, w: number, n = 16, point = 0.4): Pt[] {
  const span = r1 - r0
  const right = cubic([0, -r0], [w, -(r0 + span * 0.25)], [w * point, -(r1 - span * 0.18)], [0, -r1], n)
  const left = cubic([0, -r1], [-w * point, -(r1 - span * 0.18)], [-w, -(r0 + span * 0.25)], [0, -r0], n, true)
  return [...right, ...left]
}

function circlePts(r: number, n = 72, from = 0): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => polar(r, from + (i / n) * 360))
}

// Scallops bulging outward from radius r, one continuous line.
function scallopPts(r: number, count: number, bulge: number, per = 8): Pt[] {
  const out: Pt[] = []
  const step = 360 / count
  for (let i = 0; i < count; i++) {
    const a0 = i * step, a1 = (i + 1) * step
    for (let j = i ? 1 : 0; j <= per; j++) {
      const t = j / per
      const angle = a0 + (a1 - a0) * t
      out.push(polar(r + Math.sin(t * Math.PI) * bulge, angle))
    }
  }
  return out
}

function spiralPts(cx: number, cy: number, turns: number, grow: number, n = 26): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * turns * Math.PI * 2
    const r = 1 + grow * t
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r] as Pt
  })
}

const turn = (pts: Pt[], deg: number) => pts.map(p => rot(p, deg))

// Where the two initials hide: inside the big petals at upper left and upper right.
export const initialSlots: Pt[] = [polar(137, -67.5), polar(137, 67.5)].map(([x, y]) => [r2(x), r2(y)] as Pt)
export const PIPED = 2.72

function build(): Stroke[] {
  const out: Stroke[] = []
  const add = (p: Pt[], w: number, s: number, d: number, lead = false) => out.push({ p, w: w * 1.3, s, d, lead })
  const dot = (at: Pt, size: number, s: number, lead = false) => out.push({ p: [at], w: size * 1.15, s, d: 0.04, lead, dot: true })

  // Centre: a seed, eight small petals and a ring of dots.
  dot([0, 0], 9, 0, true)
  for (let i = 0; i < 8; i++) add(turn(petalPts(8, 25, 10, 10), i * 45), 1.7, 0.05, 0.28, i === 0)
  for (let i = 0; i < 8; i++) dot(polar(17, i * 45 + 22.5), 3.2, 0.3)
  add(circlePts(30), 1.8, 0.33, 0.24, true)
  for (let i = 0; i < 24; i++) dot(polar(36, i * 15), 3, 0.56 + i * 0.011, true)

  // Lotus ring with veins.
  for (let i = 0; i < 12; i++) add(turn(petalPts(41, 77, 17, 14, 0.55), i * 30), 1.8, 0.84, 0.3, i === 0)
  for (let i = 0; i < 12; i++) add(turn([[0, -47], [0, -69]], i * 30), 1.1, 1.0, 0.14)
  for (let i = 0; i < 12; i++) dot(polar(68, i * 30 + 15), 3.4, 1.1 + i * 0.01)
  add(circlePts(84), 1.8, 1.18, 0.2, true)
  add(scallopPts(84, 24, 9), 1.5, 1.36, 0.24, true)
  for (let i = 0; i < 48; i++) dot(polar(100, i * 7.5), 2.4, 1.58 + i * 0.0035, true)

  // Eight big petals, each with a nested petal, a fringe of lashes and,
  // in six of them, a swirl. The other two hold the initials.
  for (let i = 0; i < 8; i++) {
    const angle = 22.5 + i * 45
    const outer = petalPts(106, 174, 48, 18, 0.3)
    add(turn(outer, angle), 2, 1.74, 0.34, i === 0)
    add(turn(petalPts(117, 162, 31, 14, 0.3), angle), 1.3, 1.88, 0.3)
    const centre: Pt = [0, -140]
    outer.forEach((point, k) => {
      if (k % 3 || k < 3 || k > outer.length - 4 || Math.abs(k - 18) < 2) return
      const dx = point[0] - centre[0], dy = point[1] - centre[1], len = Math.hypot(dx, dy) || 1
      add(turn([point, [point[0] + (dx / len) * 6, point[1] + (dy / len) * 6]], angle), 1.1, 1.98 + k * 0.006, 0.05)
    })
    dot(rot([0, -110], angle), 3, 2.02)
    dot(rot([0, -166], angle), 3, 2.08)
    if (angle !== 67.5 && angle !== 292.5) {
      add(turn(spiralPts(0, -139, 1.4, 1.3), angle), 1.2, 2.1, 0.22)
    }
  }
  // Between the petals: teardrops crowned with three dots.
  for (let i = 0; i < 8; i++) {
    const angle = i * 45
    add(turn(petalPts(108, 146, 13, 10, 0.4), angle), 1.4, 2.0, 0.24)
    dot(polar(118, angle), 2.6, 2.16)
    for (const off of [-4, 0, 4]) dot(polar(off ? 156 : 160, angle + off), 2.6, 2.2)
  }

  // Outer lace.
  add(circlePts(178, 96), 1.6, 2.22, 0.22, true)
  add(scallopPts(178, 40, 10, 6), 1.5, 2.36, 0.24, true)
  for (let i = 0; i < 40; i++) dot(polar(194, i * 9 + 4.5), 2.8, 2.44 + i * 0.006, true)
  return out
}

export const strokes = build()

// One path per line width; dots are zero-length lines with round caps.
const pathsByWidth = (() => {
  const groups = new Map<number, string[]>()
  for (const stroke of strokes) {
    const key = stroke.dot ? -stroke.w : stroke.w
    const d = stroke.dot
      ? `M${r2(stroke.p[0][0])} ${r2(stroke.p[0][1])}h0`
      : 'M' + stroke.p.map(([x, y]) => r2(x) + ' ' + r2(y)).join('L')
    groups.set(key, [...(groups.get(key) ?? []), d])
  }
  return [...groups.entries()].map(([key, ds]) => ({ w: Math.abs(key), dot: key < 0, d: ds.join('') }))
})()

export function HennaMandala({ initials, className }: { initials: [string, string]; className?: string }) {
  return <svg className={'mc-mandala ' + (className ?? '')} viewBox="-200 -200 400 400" aria-hidden="true" focusable="false">
    <g className="mc-mandala-lines">
      {pathsByWidth.map(({ w, dot, d }) => <path key={(dot ? 'd' : 'l') + w} d={d} strokeWidth={w} className={dot ? 'is-dot' : undefined} />)}
    </g>
    <g className="mc-mandala-shine">
      {pathsByWidth.map(({ w, dot, d }) => <path key={(dot ? 'd' : 'l') + w} d={d} strokeWidth={w * 0.34} />)}
    </g>
    <Initials initials={initials} />
  </svg>
}

export function Initials({ initials }: { initials: [string, string] }) {
  return <g className="mc-initials">
    {initials.map((letter, i) => letter && <g key={i} className={'mc-initial is-' + i} style={{ '--x': initialSlots[i][0] + 'px', '--y': initialSlots[i][1] + 'px' } as CSSProperties}>
      <circle className="mc-initial-halo" cx={initialSlots[i][0]} cy={initialSlots[i][1]} r="23" />
      <text x={initialSlots[i][0]} y={initialSlots[i][1] + 8} textAnchor="middle">{letter}</text>
    </g>)}
  </g>
}

// A piping cone: rolled paper with a folded top, tied with thread. Its tip is
// at 0,0, so translating the wrapper puts the tip on the line being drawn.
export function Cone({ className }: { className?: string }) {
  return <svg className={'mc-cone ' + (className ?? '')} viewBox="-6 -122 70 128" aria-hidden="true" focusable="false">
    <path className="mc-cone-shadow" d="M2 4L60-80L66-74Z" />
    <path className="mc-cone-body" d="M0 0L30-96L52-82Z" />
    <path className="mc-cone-fold" d="M0 0L41-89L52-82Z" />
    <path className="mc-cone-wrap" d="M30-96L52-82M18-58L42-46M22-70L46-58" />
    <path className="mc-cone-tie" d="M26-84C32-82 42-77 47-73" />
    <path className="mc-cone-top" d="M30-96C34-110 44-118 56-116C54-106 56-96 52-82Z" />
    <path className="mc-cone-crease" d="M41-89C46-100 50-108 56-116" />
    <circle className="mc-cone-paste" cx="0.5" cy="-0.5" r="2.2" />
  </svg>
}

// A henna paisley with a curled tip, an inner echo and a dotted heart.
export function Paisley({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={'mc-paisley ' + (className ?? '')} style={style} viewBox="0 0 80 110" aria-hidden="true" focusable="false">
    <g className="mc-ink-line">
      <path d="M40 104C14 104 6 80 10 62C15 38 36 30 48 18C56 10 54 4 48 3C58 2 66 12 64 26C62 40 70 50 72 66C76 90 60 104 40 104Z" />
      <path d="M40 94C22 94 16 78 19 65C23 48 38 42 50 32C58 44 62 54 62 68C62 84 54 94 40 94Z" />
      <path d="M40 84C30 84 27 74 29 67C32 57 42 54 50 48C54 56 55 62 55 70C55 78 49 84 40 84Z" />
      <path d="M48 3C44 6 44 12 50 12" />
      {[[14, 72], [16, 52], [24, 38], [36, 28], [70, 52], [72, 76], [64, 94], [24, 98]].map(([x, y], i) => <path key={i} d={`M${x} ${y}l${(x - 40) / 6} ${(y - 64) / 8}`} />)}
    </g>
    <g className="mc-ink-dot">
      {[[41, 66], [36, 72], [46, 72], [41, 76]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" />)}
    </g>
  </svg>
}

// A peacock feather: quill, eye and soft barbs.
export function Feather({ className }: { className?: string }) {
  const barbs = Array.from({ length: 13 }, (_, i) => 30 + i * 7.5)
  return <svg className={'mc-feather ' + (className ?? '')} viewBox="0 0 60 150" aria-hidden="true" focusable="false">
    <path className="mc-feather-quill" d="M30 148C30 110 31 70 30 12" />
    <g className="mc-feather-barbs">
      {barbs.map(y => <path key={y} d={`M30 ${y}C${18 - (y - 30) / 12} ${y - 6} ${10 + (y - 30) / 14} ${y - 14} ${8 + (y - 30) / 10} ${y - 20}M30 ${y}C${42 + (y - 30) / 12} ${y - 6} ${50 - (y - 30) / 14} ${y - 14} ${52 - (y - 30) / 10} ${y - 20}`} />)}
    </g>
    <ellipse className="mc-feather-eye-out" cx="30" cy="30" rx="15" ry="20" />
    <ellipse className="mc-feather-eye-mid" cx="30" cy="32" rx="9.5" ry="13" />
    <ellipse className="mc-feather-eye-in" cx="30" cy="34" rx="5" ry="7" />
  </svg>
}

// A horizontal band of henna lace: scallops, dots and little leaves. Drawn
// with a pattern so it spans any width.
export function Lace({ className, id }: { className?: string; id: string }) {
  return <svg className={'mc-lace ' + (className ?? '')} aria-hidden="true" focusable="false" preserveAspectRatio="none">
    <defs>
      <pattern id={id} width="36" height="30" patternUnits="userSpaceOnUse" x="50%">
        <g className="mc-ink-line">
          <path d="M0 4H36" />
          <path d="M0 4C0 18 18 18 18 4C18 18 36 18 36 4" />
          <path d="M9 8C9 12 13 13 13 9" />
          <path d="M27 8C27 12 31 13 31 9" />
        </g>
        <g className="mc-ink-dot">
          <circle cx="18" cy="21" r="1.8" /><circle cx="18" cy="26.5" r="1.2" />
          <circle cx="0" cy="17" r="1.4" /><circle cx="36" cy="17" r="1.4" />
        </g>
      </pattern>
    </defs>
    <rect width="100%" height="30" fill={`url(#${id})`} />
  </svg>
}

// Small rosette, used for countdown and function medallions.
export function Rosette({ className, petals = 10, bloom }: { className?: string; petals?: number; bloom?: boolean }) {
  const ring = Array.from({ length: petals }, (_, i) => i * (360 / petals))
  const petal = petalPts(30, 47, 11, 8, 0.4).map(([x, y]) => r2(x) + ' ' + r2(y)).join('L')
  return <svg className={'mc-rosette ' + (className ?? '')} viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
    <g className="mc-ink-line">
      {ring.map(a => <path key={a} d={'M' + petal} transform={`rotate(${a})`} />)}
      <circle className="mc-rosette-face" r="28" />
    </g>
    <g className="mc-ink-dot">{ring.map(a => <circle key={a} cy="-38" r="1.7" transform={`rotate(${a + 180 / petals})`} />)}</g>
    {bloom && <g className="mc-rosette-bloom">
      {[0, 60, 120, 180, 240, 300].map(a => <path key={a} className="mc-ink-line" d="M0-5C5-10 5-17 0-21C-5-17-5-10 0-5Z" transform={`rotate(${a})`} />)}
      <circle className="mc-ink-dot" r="3.2" />
      {[30, 90, 150, 210, 270, 330].map(a => <circle key={a} className="mc-ink-dot" cy="-19" r="1.4" transform={`rotate(${a})`} />)}
    </g>}
  </svg>
}

// A filigree corner: two arcs, a fan of petals and a trail of dots.
export function Corner({ className }: { className?: string }) {
  const fan = [8, 26, 44, 62, 80]
  const petal = petalPts(10, 30, 7, 8, 0.4).map(([x, y]) => r2(x) + ' ' + r2(y)).join('L')
  return <svg className={'mc-corner ' + (className ?? '')} viewBox="0 0 90 90" aria-hidden="true" focusable="false">
    <g className="mc-ink-line">
      <path d="M2 60C2 28 28 2 60 2" /><path d="M2 76C2 36 36 2 76 2" />
      {fan.map(a => <path key={a} d={'M' + petal} transform={`translate(2 2) rotate(${a + 90}) translate(0 0)`} />)}
      <path d="M14 14C20 20 24 22 30 22" /><path d="M14 14C20 20 22 24 22 30" />
    </g>
    <g className="mc-ink-dot">
      {[[12, 50], [50, 12], [9, 86], [86, 9], [30, 40], [40, 30]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" />)}
    </g>
  </svg>
}

// A leafy henna vine in leaf green, for edges and dividers.
export function Vine({ className }: { className?: string }) {
  const leaves: [number, number, number][] = [[22, 12, -40], [46, 20, 30], [74, 10, -30], [104, 20, 34], [132, 11, -36], [158, 19, 30]]
  return <svg className={'mc-vine ' + (className ?? '')} viewBox="0 0 180 32" aria-hidden="true" focusable="false">
    <path className="mc-vine-stem" d="M2 16C30 4 40 28 70 16S120 4 150 16S172 22 178 16" />
    {leaves.map(([x, y, a]) => <g key={x} transform={`translate(${x} ${y}) rotate(${a})`}>
      <path className="mc-vine-leaf" d="M0 0C4-6 12-7 16 0C12 7 4 6 0 0Z" />
      <path className="mc-vine-vein" d="M1 0H13" />
    </g>)}
  </svg>
}

// The rule under section titles: two paisleys turned toward a dotted bloom.
export function Rule({ className }: { className?: string }) {
  return <svg className={'mc-rule ' + (className ?? '')} viewBox="0 0 220 26" aria-hidden="true" focusable="false">
    <g className="mc-ink-line">
      <path d="M8 13H76M144 13H212" />
      <path d="M78 13C82 4 94 4 96 12C97 18 90 20 88 15C87 12 90 11 91 13" />
      <path d="M142 13C138 4 126 4 124 12C123 18 130 20 132 15C133 12 130 11 129 13" />
      {[0, 60, 120, 180, 240, 300].map(a => <path key={a} d="M0 -3C3 -6 3 -10 0 -12C-3 -10 -3 -6 0 -3Z" transform={`translate(110 13) rotate(${a})`} />)}
    </g>
    <g className="mc-ink-dot">
      <circle cx="110" cy="13" r="2.2" />
      {[20, 34, 48, 62, 158, 172, 186, 200].map(x => <circle key={x} cx={x} cy="7.5" r="1.3" />)}
    </g>
  </svg>
}

// A small pavilion drawn in henna lines, for the venue.
export function Pavilion({ className }: { className?: string }) {
  return <svg className={'mc-pavilion ' + (className ?? '')} viewBox="0 0 240 150" aria-hidden="true" focusable="false">
    <g className="mc-ink-line">
      <path d="M120 6V16" /><path d="M116 12C118 9 122 9 124 12" />
      <path d="M70 66C70 34 96 18 120 16C144 18 170 34 170 66Z" />
      <path d="M82 66C82 42 102 28 120 26C138 28 158 42 158 66" />
      <path d="M60 66H180M60 74H180" />
      <path d="M68 74V140M172 74V140M92 74V140M148 74V140" />
      <path d="M92 140V108C92 92 104 82 120 80C136 82 148 92 148 108V140" />
      <path d="M102 140V110C102 98 110 90 120 88C130 90 138 98 138 110V140" />
      <path d="M40 140H200M30 146H210" />
      <path d="M40 140C40 120 48 108 56 104C52 116 54 128 60 140" /><path d="M200 140C200 120 192 108 184 104C188 116 186 128 180 140" />
      <path d="M120 98V128M112 112H128" />
    </g>
    <g className="mc-ink-dot">
      {[78, 88, 98, 108, 118, 128, 138, 148, 158].map((x, i) => <circle key={x} cx={x + 2} cy={70} r={i % 2 ? 1.2 : 1.8} />)}
      {[30, 42, 54].map(y => <circle key={y} cx="120" cy={y + 6} r="1.6" />)}
      <circle cx="120" cy="4" r="2.2" />
    </g>
  </svg>
}
