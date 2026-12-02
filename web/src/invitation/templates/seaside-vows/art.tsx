// Seaside Vows artwork: shells, starfish, palms, footprints, gulls, foam and a
// lighthouse, all drawn from geometry and coloured through the template's
// CSS custom properties so every palette shares one set of art.
import { useId } from 'react'
import type { CSSProperties } from 'react'

type Point = [number, number]
const f = (n: number) => Math.round(n * 100) / 100
const pt = ([x, y]: Point) => f(x) + ' ' + f(y)
const polar = (cx: number, cy: number, r: number, deg: number): Point =>
  [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)]

type Art = { className?: string; style?: CSSProperties }

// ---------------- Scallop shell ----------------
// A fan of ribs from the hinge, with a scalloped outer rim.
const shellRibs = 13
const shellHinge: Point = [60, 92]
const shellAngles = Array.from({ length: shellRibs + 1 }, (_, i) => 162 - (i * 144) / shellRibs)
const shellOutline = (() => {
  const [hx, hy] = shellHinge
  let d = 'M' + pt(polar(hx, hy, 70, shellAngles[0]))
  for (let i = 0; i < shellRibs; i++) {
    const mid = (shellAngles[i] + shellAngles[i + 1]) / 2
    d += 'Q' + pt(polar(hx, hy, 79, mid)) + ' ' + pt(polar(hx, hy, 70, shellAngles[i + 1]))
  }
  return d + `L${hx + 13} ${hy - 2}L${hx + 17} ${hy + 10}L${hx - 17} ${hy + 10}L${hx - 13} ${hy - 2}Z`
})()
const shellRidges = shellAngles.slice(0, -1).map((a, i) => {
  const mid = (a + shellAngles[i + 1]) / 2
  const [x, y] = polar(shellHinge[0], shellHinge[1], 74, mid)
  return `M${shellHinge[0]} ${shellHinge[1] - 6}L${f(x)} ${f(y)}`
}).join('')
const shellArcs = [28, 46, 62].map(r => {
  const a = polar(shellHinge[0], shellHinge[1], r, shellAngles[0] - 4), b = polar(shellHinge[0], shellHinge[1], r, shellAngles[shellRibs] + 4)
  return `M${pt(a)}A${r} ${r} 0 0 1 ${pt(b)}`
}).join('')

export function Shell({ className, style }: Art) {
  const id = useId()
  return <svg className={'sv-shell ' + (className ?? '')} style={style} viewBox="0 0 120 106" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--sv-shell-1)" /><stop offset=".7" stopColor="var(--sv-shell-2)" /><stop offset="1" stopColor="var(--sv-shell-3)" />
      </linearGradient>
    </defs>
    <path d={shellOutline} fill={`url(#${id})`} stroke="var(--sv-shell-line)" strokeWidth="1.6" strokeLinejoin="round" />
    <path d={shellRidges} fill="none" stroke="var(--sv-shell-line)" strokeWidth="1.2" strokeLinecap="round" opacity=".75" />
    <path d={shellArcs} fill="none" stroke="var(--sv-shell-line)" strokeWidth=".8" strokeDasharray="1 3.4" strokeLinecap="round" opacity=".6" />
    <path d={`M${shellHinge[0] - 13} ${shellHinge[1] + 3}H${shellHinge[0] + 13}`} stroke="var(--sv-shell-line)" strokeWidth="1.2" />
  </svg>
}

// ---------------- Starfish ----------------
const starPath = (() => {
  const pts: Point[] = []
  for (let i = 0; i < 10; i++) pts.push(polar(50, 52, i % 2 ? 17 : 44, 90 + i * 36))
  let d = 'M' + pt(pts[0])
  for (let i = 0; i < 10; i++) {
    const next = pts[(i + 1) % 10]
    if (i % 2 === 0) d += 'Q' + pt(polar(50, 52, 30, 90 + i * 36 + 13)) + ' ' + pt(next)
    else d += 'Q' + pt(polar(50, 52, 30, 90 + (i + 1) * 36 - 13)) + ' ' + pt(next)
  }
  return d + 'Z'
})()
const starDots = Array.from({ length: 5 }, (_, arm) => [14, 23, 32].map(r => polar(50, 52, r, 90 + arm * 72))).flat()

export function Starfish({ className, style }: Art) {
  return <svg className={'sv-star ' + (className ?? '')} style={style} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <path d={starPath} fill="var(--sv-coral)" stroke="var(--sv-coral-deep)" strokeWidth="1.6" strokeLinejoin="round" />
    {starDots.map(([x, y], i) => <circle key={i} cx={f(x)} cy={f(y)} r={i % 3 === 2 ? 1.6 : 2.2} fill="var(--sv-coral-light)" />)}
  </svg>
}

// ---------------- Footprints ----------------
const foot = 'M10 15C4 15 2.6 24 3.4 31C4 37 7 40 10.4 40C14 40 16 36 16.2 30C16.4 23 15.4 15 10 15Z'
const toes: [number, number, number][] = [[12.6, 8.4, 2.9], [7.8, 7.6, 2.2], [4.6, 9.4, 1.8], [2.6, 12.4, 1.5], [15.8, 11.6, 1.6]]

export function Footprint({ className, style, left }: Art & { left?: boolean }) {
  return <svg className={'sv-foot ' + (className ?? '')} style={style} viewBox="0 0 20 42" aria-hidden="true" focusable="false">
    <g transform={left ? 'translate(20 0) scale(-1 1)' : undefined} fill="currentColor">
      <path d={foot} />
      {toes.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}
    </g>
  </svg>
}

// A short walk: alternating left and right prints along a gentle curve.
export function Steps({ className, count = 6 }: { className?: string; count?: number }) {
  return <span className={'sv-steps ' + (className ?? '')} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <Footprint key={i} left={i % 2 === 0} className={i % 2 ? 'is-r' : 'is-l'}
      style={{ '--i': i } as CSSProperties} />)}
  </span>
}

// ---------------- Gull ----------------
export function Gull({ className, style }: Art) {
  return <svg className={'sv-gull ' + (className ?? '')} style={style} viewBox="0 0 40 14" aria-hidden="true" focusable="false">
    <path d="M2 10C7 3 13 2 20 9C27 2 33 3 38 10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

// ---------------- Palm ----------------
// Fronds are feathered leaves built along a curved spine.
function frond(start: Point, control: Point, end: Point, width: number) {
  const at = (t: number): Point => {
    const u = 1 - t
    return [u * u * start[0] + 2 * u * t * control[0] + t * t * end[0], u * u * start[1] + 2 * u * t * control[1] + t * t * end[1]]
  }
  const top: Point[] = [], bottom: Point[] = []
  const n = 16
  for (let i = 1; i < n; i++) {
    const t = i / n
    const [x, y] = at(t), [x2, y2] = at(Math.min(1, t + 0.04))
    const len = Math.hypot(x2 - x, y2 - y) || 1
    const tx = (x2 - x) / len, ty = (y2 - y) / len, nx = -ty, ny = tx
    const w = Math.sin(Math.PI * Math.min(1, t * 1.15)) * width
    const reach = w * 1.6
    top.push([x + nx * 2, y + ny * 2], [x + nx * w + tx * reach, y + ny * w + ty * reach])
    bottom.push([x - nx * 2, y - ny * 2], [x - nx * w * 1.15 + tx * reach, y - ny * w * 1.15 + ty * reach])
  }
  return 'M' + pt(start) + top.map(p => 'L' + pt(p)).join('') + 'L' + pt(end) + bottom.reverse().map(p => 'L' + pt(p)).join('') + 'Z'
}
const crown: Point = [70, 76]
const fronds = [
  frond(crown, [30, 40], [-6, 86], 15), frond(crown, [44, 18], [6, 22], 14), frond(crown, [80, 10], [104, 8], 13),
  frond(crown, [128, 24], [168, 58], 15), frond(crown, [120, 62], [150, 126], 14), frond(crown, [44, 92], [20, 148], 12),
]
const spines = [[[30, 40], [-6, 86]], [[44, 18], [6, 22]], [[80, 10], [104, 8]], [[128, 24], [168, 58]], [[120, 62], [150, 126]], [[44, 92], [20, 148]]] as [Point, Point][]

export function Palm({ className, style }: Art) {
  return <svg className={'sv-palm ' + (className ?? '')} style={style} viewBox="-10 0 190 320" aria-hidden="true" focusable="false">
    <path d="M64 80C78 140 98 220 132 320H150C120 226 92 150 78 78Z" fill="var(--sv-trunk)" />
    <path d="M67 104l13-3M71 126l15-3M76 150l16-3M83 176l17-3M91 204l18-3M100 234l19-3M110 266l20-3M120 296l21-2" stroke="var(--sv-trunk-line)" strokeWidth="2.2" strokeLinecap="round" />
    <g className="sv-palm-crown">
      {fronds.map((d, i) => <path key={i} d={d} fill={i % 2 ? 'var(--sv-palm-1)' : 'var(--sv-palm-2)'} />)}
      {spines.map(([c, e], i) => <path key={i} d={`M${pt(crown)}Q${pt(c)} ${pt(e)}`} fill="none" stroke="var(--sv-palm-vein)" strokeWidth="1.4" opacity=".55" />)}
      <circle cx="64" cy="84" r="6.5" fill="var(--sv-nut)" /><circle cx="76" cy="86" r="6" fill="var(--sv-nut)" /><circle cx="70" cy="93" r="5.6" fill="var(--sv-nut)" />
    </g>
  </svg>
}

// ---------------- Foam edge ----------------
// The line where the sea meets the sand: water above, lace and wet sand below.
export function Shoreline({ className, flip }: { className?: string; flip?: boolean }) {
  const edge = 'M0 0H1200V30C1140 44 1090 22 1030 30C960 40 920 54 850 44C780 34 740 18 660 28C590 37 560 52 480 46C400 40 370 24 300 30C230 36 200 52 130 46C80 42 40 28 0 34Z'
  const lace = 'M0 34C40 28 80 42 130 46C200 52 230 36 300 30C370 24 400 40 480 46C560 52 590 37 660 28C740 18 780 34 850 44C920 54 960 40 1030 30C1090 22 1140 44 1200 30'
  const wet = 'M0 34C40 28 80 42 130 46C200 52 230 36 300 30C370 24 400 40 480 46C560 52 590 37 660 28C740 18 780 34 850 44C920 54 960 40 1030 30C1090 22 1140 44 1200 30V58C1120 66 1040 50 960 60C880 70 800 54 700 62C600 70 520 56 420 64C320 72 240 56 140 62C80 66 40 58 0 62Z'
  return <svg className={'sv-shoreline ' + (className ?? '')} viewBox="0 0 1200 80" preserveAspectRatio="none" aria-hidden="true" focusable="false"
    style={flip ? { transform: 'scaleY(-1)' } : undefined}>
    <path d={wet} fill="var(--sv-wet)" opacity=".55" />
    <path d={edge} fill="var(--sv-sea-1)" />
    <path d={lace} fill="none" stroke="var(--sv-foam)" strokeWidth="5" strokeLinecap="round" />
    <path d={lace} fill="none" stroke="var(--sv-foam)" strokeWidth="2" strokeDasharray="2 9" strokeLinecap="round" transform="translate(0 7)" opacity=".85" />
    <path d={lace} fill="none" stroke="var(--sv-foam)" strokeWidth="1.4" strokeDasharray="1 14" strokeLinecap="round" transform="translate(6 13)" opacity=".7" />
  </svg>
}

// One tileable wave for the strip along the bottom of the screen.
export function WaveTile({ className }: { className?: string }) {
  return <svg className={'sv-wave-tile ' + (className ?? '')} viewBox="0 0 800 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M0 22C100 6 150 6 200 22C250 38 300 38 400 22C500 6 550 6 600 22C650 38 700 38 800 22V60H0Z" />
    <path className="sv-wave-crest" d="M0 22C100 6 150 6 200 22C250 38 300 38 400 22C500 6 550 6 600 22C650 38 700 38 800 22" />
  </svg>
}

// ---------------- Sand dollar ----------------
export function SandDollar({ className }: { className?: string }) {
  const petals = Array.from({ length: 5 }, (_, i) => i * 72)
  return <svg className={'sv-dollar ' + (className ?? '')} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="47" fill="var(--sv-dollar)" stroke="var(--sv-dollar-line)" strokeWidth="1.4" />
    <circle cx="50" cy="50" r="42" fill="none" stroke="var(--sv-dollar-line)" strokeWidth=".8" strokeDasharray="1 4" strokeLinecap="round" opacity=".7" />
    <g fill="none" stroke="var(--sv-dollar-line)" strokeWidth="1.3" opacity=".55">
      {petals.map(a => <path key={a} transform={`rotate(${a} 50 50)`} d="M50 46C44 38 44 22 50 13C56 22 56 38 50 46Z" />)}
    </g>
  </svg>
}

// ---------------- Postcard stamp ----------------
export function Stamp({ className, variant }: { className?: string; variant: 'palm' | 'shell' }) {
  const holes = Array.from({ length: 9 }, (_, i) => 6 + i * 8.5)
  return <svg className={'sv-stamp ' + (className ?? '')} viewBox="0 0 80 96" aria-hidden="true" focusable="false">
    <rect x="2" y="2" width="76" height="92" rx="2" fill="var(--sv-card)" />
    {holes.map(x => <g key={x}><circle cx={x + 0.5} cy="2" r="2.6" fill="var(--sv-postcard)" /><circle cx={x + 0.5} cy="94" r="2.6" fill="var(--sv-postcard)" /></g>)}
    {holes.concat([82]).map(y => <g key={'v' + y}><circle cx="2" cy={y + 1} r="2.6" fill="var(--sv-postcard)" /><circle cx="78" cy={y + 1} r="2.6" fill="var(--sv-postcard)" /></g>)}
    <rect x="9" y="9" width="62" height="78" fill="var(--sv-sky-2)" />
    <circle cx={variant === 'palm' ? 50 : 30} cy="50" r="12" fill="var(--sv-sun)" />
    <path d="M9 58C22 54 34 60 46 56C56 53 64 57 71 55V87H9Z" fill="var(--sv-sea-2)" />
    <path d="M9 72C24 68 40 76 56 70C62 68 67 70 71 69V87H9Z" fill="var(--sv-sand-3)" />
    {variant === 'palm'
      ? <g><path d="M24 74C26 64 27 52 30 40" stroke="var(--sv-trunk)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M30 40C24 36 18 38 14 43M30 40C27 33 21 30 15 31M30 40C34 33 41 31 46 34M30 40C37 38 43 42 45 48M30 40C31 34 31 28 28 24"
          stroke="var(--sv-palm-2)" strokeWidth="3" fill="none" strokeLinecap="round" /></g>
      : <g transform="translate(40 60) scale(.24)"><path d={shellOutline} fill="var(--sv-shell-1)" stroke="var(--sv-shell-line)" strokeWidth="4" /><path d={shellRidges} stroke="var(--sv-shell-line)" strokeWidth="3" /></g>}
    <rect x="9" y="9" width="62" height="78" fill="none" stroke="var(--sv-ink)" strokeOpacity=".25" />
  </svg>
}

// The wavy cancellation lines and ring a postcard gets in the mail.
export function Postmark({ className }: { className?: string }) {
  return <svg className={'sv-postmark ' + (className ?? '')} viewBox="0 0 150 60" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="30" cy="30" r="24" /><circle cx="30" cy="30" r="18" strokeDasharray="2 3" />
      {[16, 26, 36, 46].map(y => <path key={y} d={`M58 ${y}C70 ${y - 6} 80 ${y + 6} 92 ${y}C104 ${y - 6} 114 ${y + 6} 126 ${y}C134 ${y - 4} 140 ${y + 2} 148 ${y}`} />)}
    </g>
  </svg>
}

// ---------------- Lighthouse ----------------
export function Lighthouse({ className }: { className?: string }) {
  return <svg className={'sv-lighthouse ' + (className ?? '')} viewBox="0 0 480 200" aria-hidden="true" focusable="false">
    <g className="sv-beam">
      <path d="M240 46L20 0V96Z" fill="var(--sv-beam)" />
      <path d="M240 46L460 0V96Z" fill="var(--sv-beam)" />
    </g>
    <path d="M0 166C40 158 70 172 110 166C150 160 180 172 220 166C260 160 290 172 330 166C370 160 400 170 440 164C456 162 470 164 480 162V200H0Z" fill="var(--sv-sea-2)" />
    <path d="M0 182C40 174 72 186 110 180C150 174 180 186 220 180C260 174 292 186 330 180C372 174 404 184 440 179C458 177 470 180 480 178V200H0Z" fill="var(--sv-sea-3)" />
    <g transform="translate(120 0)">
      <path d="M70 172C80 150 104 146 120 150C138 144 162 152 172 172Z" fill="var(--sv-rock)" />
      <path d="M104 152L110 70H130L136 152Z" fill="var(--sv-tower)" />
      <path d="M108.6 92H131.4L132.6 108H107.4ZM106.4 124H133.6L134.8 140H105.2Z" fill="var(--sv-stripe)" />
      <rect x="104" y="64" width="32" height="6" rx="1.5" fill="var(--sv-ink)" />
      <rect x="110" y="40" width="20" height="24" rx="2" fill="var(--sv-light)" stroke="var(--sv-ink)" strokeWidth="2" />
      <path d="M120 40V64" stroke="var(--sv-ink)" strokeWidth="1.4" />
      <path d="M106 40L120 26L134 40Z" fill="var(--sv-stripe)" />
      <circle cx="120" cy="23" r="2.6" fill="var(--sv-ink)" />
      <path d="M115 152V138C115 134 125 134 125 138V152Z" fill="var(--sv-ink)" opacity=".7" />
    </g>
    <path d="M60 186C66 182 72 182 78 186M330 190C336 186 342 186 348 190M150 176C155 172 160 172 165 176" stroke="var(--sv-foam)" strokeWidth="2" fill="none" strokeLinecap="round" />
    <path d="M380 70C385 64 391 64 396 70C401 64 407 64 412 70M60 56C64 51 68 51 72 56C76 51 80 51 84 56" stroke="var(--sv-ink)" strokeOpacity=".5" strokeWidth="2" fill="none" strokeLinecap="round" />
  </svg>
}

// A small shell between two thin lines, for section headings.
export function ShellRule({ className }: { className?: string }) {
  return <span className={'sv-rule ' + (className ?? '')} aria-hidden="true"><i /><Shell className="sv-rule-shell" /><i /></span>
}
