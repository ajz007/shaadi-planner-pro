// Tree of Life artwork, drawn freshly in code in the manner of hand-painted
// and block-printed cotton: every motif is an inked outline with its dye fill
// printed slightly out of register. Colours come from CSS custom properties.
import type { CSSProperties } from 'react'

type Pt = [number, number]
const r2 = (n: number) => Math.round(n * 10) / 10
const rot = ([x, y]: Pt, a: number, [cx, cy]: Pt): string => {
  const c = Math.cos(a), s = Math.sin(a)
  return r2(cx + x * c - y * s) + ' ' + r2(cy + x * s + y * c)
}

// A ring of pointed petals around a centre, as one path.
export function petals(count: number, inner: number, outer: number, width: number, [cx, cy]: Pt, phase = 0) {
  const span = outer - inner
  let d = ''
  for (let i = 0; i < count; i++) {
    const a = ((360 / count) * i + phase) * Math.PI / 180
    const p = (x: number, y: number) => rot([x, y], a, [cx, cy])
    d += `M${p(0, -inner)}C${p(width, -(inner + span * .3))} ${p(width, -(outer - span * .25))} ${p(0, -outer)}` +
      `C${p(-width, -(outer - span * .25))} ${p(-width, -(inner + span * .3))} ${p(0, -inner)}Z`
  }
  return d
}

// Almond leaves pointing along an angle (degrees, 0 = right, 90 = down).
type LeafSpec = [number, number, number]
function leaves(list: LeafSpec[], len: number, wide: number) {
  let shape = '', vein = ''
  for (const [x, y, deg] of list) {
    const a = deg * Math.PI / 180, p = (u: number, v: number) => rot([u, v], a, [x, y])
    shape += `M${p(0, 0)}C${p(len * .3, -wide)} ${p(len * .75, -wide * .85)} ${p(len, 0)}C${p(len * .75, wide * .85)} ${p(len * .3, wide)} ${p(0, 0)}Z`
    vein += `M${p(len * .08, 0)}L${p(len * .82, 0)}`
    for (const t of [.3, .5, .68]) vein += `M${p(len * t, 0)}L${p(len * (t + .12), -wide * .55)}M${p(len * t, 0)}L${p(len * (t + .12), wide * .55)}`
  }
  return { shape, vein }
}

// An inked outline with its dye printed a touch off register.
export function Print({ d, tone, className }: { d: string; tone: string; className?: string }) {
  return <g className={className}>
    <path className={'kt-fill ' + tone} d={d} transform="translate(1.2 1)" />
    <path className="kt-line" d={d} />
  </g>
}

export function Flower({ x, y, r, turn = 0 }: { x: number; y: number; r: number; turn?: number }) {
  const c: Pt = [x, y]
  return <g>
    <Print d={petals(10, r * .42, r, r * .3, c, turn)} tone="kt-f-a" />
    <Print d={petals(8, r * .22, r * .66, r * .24, c, turn + 22.5)} tone="kt-f-b" />
    <Print d={`M${x - r * .26} ${y}a${r * .26} ${r * .26} 0 1 0 ${r * .52} 0a${r * .26} ${r * .26} 0 1 0 ${-r * .52} 0Z`} tone="kt-f-c" />
    <path className="kt-dots" d={petals(10, r * .78, r * .8, .5, c, turn)} />
  </g>
}

function Limb({ d }: { d: string }) {
  return <g className="kt-limb"><path className="kt-limb-o" d={d} /><path className="kt-limb-i" d={d} /></g>
}

function Foliage({ list, len = 26, wide = 9 }: { list: LeafSpec[]; len?: number; wide?: number }) {
  const { shape, vein } = leaves(list, len, wide)
  return <><Print d={shape} tone="kt-f-leaf" /><path className="kt-vein" d={vein} /></>
}

// A parrot, perched with its feet at (28, 36), facing right.
export function Parrot() {
  return <g className="kt-parrot">
    <Print d="M13 25C4 31-5 41-12 53L-6 53C1 43 9 35 18 29Z" tone="kt-f-a" />
    <Print d="M8 22C10 12 22 6 34 8C42 9 47 14 48 19C44 24 36 30 26 31C18 32 11 28 8 22Z" tone="kt-f-leaf" />
    <Print d="M18 16C26 14 34 18 37 24C29 28 20 27 13 23C14 20 16 17 18 16Z" tone="kt-f-b" />
    <path className="kt-vein is-dark" d="M19 20Q24 22 28 20M22 24Q27 26 31 24M-4 46L-1 40M-8 50L-5 45" />
    <Print d="M46 13C52 11 56 16 53 21C51 19 49 18 47 19Z" tone="kt-f-c" />
    <circle className="kt-eye" cx="41.5" cy="13.5" r="1.7" />
    <path className="kt-line" d="M26 31L27 36M31 30L32 36" />
  </g>
}

// A peacock standing with its feet at about (50, 72), facing right.
export function Peacock() {
  return <g className="kt-peacock">
    <Print d="M33 50C14 52-6 58-28 72C-12 73 10 68 36 60Z" tone="kt-f-leaf" />
    <path className="kt-vein is-dark" d="M30 54L-18 69M24 57L6 56M10 62L-6 61" />
    {[[-16, 67], [0, 62], [15, 58]].map(([x, y]) => <g key={x}>
      <Print d={`M${x - 4} ${y}a4 3.2 0 1 0 8 0a4 3.2 0 1 0 -8 0Z`} tone="kt-f-b" />
      <circle className="kt-eye" cx={x} cy={y} r="1.3" />
    </g>)}
    <Print d="M30 52C30 38 44 30 56 34C64 37 66 48 60 56C54 62 38 63 30 52Z" tone="kt-f-a" />
    <Print d="M54 37C56 26 58 16 62 10C65 6 71 7 70 13C69 17 66 19 64 23C62 29 62 35 60 41Z" tone="kt-f-a" />
    <path className="kt-vein is-light" d="M38 44Q46 40 54 44M36 50Q46 46 56 50" />
    <Print d="M70 10L77 12.5L70 15Z" tone="kt-f-c" />
    <circle className="kt-eye is-light" cx="66" cy="10.5" r="1.5" />
    <path className="kt-line" d="M64 6L60-2M66 5V-3M68 6L72-1M46 62L44 72M53 62L55 72" />
    <path className="kt-dots" d="M60-2h.1M66-3h.1M72-1h.1" />
  </g>
}

// A small hanging bud on a short stalk.
function Buds({ list }: { list: Pt[] }) {
  return <>
    <path className="kt-limb-o is-thin" d={list.map(([x, y]) => `M${x} ${y}q2 6 0 11`).join('')} />
    <Print d={list.map(([x, y]) => `M${x} ${y + 10}c5 0 8 4 7 9c-1 5-5 7-7 7c-2 0-6-2-7-7c-1-5 2-9 7-9Z`).join('')} tone="kt-f-b" />
    <path className="kt-vein is-dark" d={list.map(([x, y]) => `M${x - 3} ${y + 10}l3 4l3-4`).join('')} />
  </>
}

type LimbSpec = { d: string; base: Pt; flower: [number, number, number]; leaves: LeafSpec[]; delay: number; buds?: Pt[] }
const limbs: LimbSpec[] = [
  { d: 'M190 384C152 380 122 364 102 336C92 320 82 306 66 298', base: [190, 384], flower: [62, 292, 30], delay: .7,
    leaves: [[150, 377, -112], [158, 381, 140], [134, 371, -95], [122, 360, -148], [112, 352, 150], [96, 330, -175], [86, 316, 135]], buds: [[140, 376]] },
  { d: 'M210 364C248 358 282 340 300 310C308 296 320 286 334 282', base: [210, 364], flower: [340, 276, 30], delay: .85,
    leaves: [[246, 357, -68], [240, 360, 40], [264, 351, -85], [280, 338, -40], [288, 330, 30], [304, 304, 2], [316, 291, 45]], buds: [[262, 352]] },
  { d: 'M190 294C152 286 128 262 118 234C112 218 102 208 88 204', base: [190, 294], flower: [82, 198, 26], delay: 1.05,
    leaves: [[156, 286, -116], [160, 290, 150], [140, 278, -100], [128, 258, -150], [126, 262, 160], [120, 240, 175], [106, 212, -140]], buds: [[150, 285]] },
  { d: 'M210 274C246 266 268 242 280 214C286 200 296 190 310 186', base: [210, 274], flower: [316, 180, 26], delay: 1.2,
    leaves: [[244, 266, -64], [242, 270, 28], [258, 258, -80], [272, 232, -28], [268, 240, 40], [282, 220, 20], [296, 196, -40]], buds: [[252, 263]] },
  { d: 'M195 202C172 190 160 166 156 140', base: [195, 202], flower: [154, 128, 22], delay: 1.4,
    leaves: [[176, 190, -150], [178, 194, 165], [162, 166, -165], [160, 170, 160]] },
  { d: 'M205 192C230 178 242 154 244 128', base: [205, 192], flower: [246, 118, 22], delay: 1.5,
    leaves: [[224, 180, -30], [222, 184, 15], [240, 156, -15], [240, 160, 20]] },
]
const grow = (x: number, y: number, delay: number): CSSProperties => ({ transformOrigin: `${x}px ${y}px`, '--d': delay + 's' } as CSSProperties)

// The tree on its hillock, with parrots in the branches and peacocks at the
// foot. Groups carry classes and origins so CSS can grow it part by part.
export function Tree({ className }: { className?: string }) {
  return <svg className={'kt-tree ' + (className ?? '')} viewBox="0 0 400 500" aria-hidden="true" focusable="false">
    <g className="kt-arch">
      <path className="kt-arch-fill" d="M-8 500V196C-8 92 104 24 200 2C296 24 408 92 408 196V500Z" />
      <path className="kt-arch-dots" d="M2 500V198C2 100 108 36 200 14C292 36 398 100 398 198V500" />
      <path className="kt-line" d="M-8 500V196C-8 92 104 24 200 2C296 24 408 92 408 196V500" />
      <path className="kt-sill" d="M-18 499H418V510H-18Z" />
    </g>
    <g className="kt-grow is-trunk" style={grow(200, 450, 0)}>
      <path className="kt-trunk" d="M168 452C184 444 188 422 186 397C183 362 192 332 188 302C184 270 196 242 192 207C189 177 196 152 196 128L204 128C204 152 211 177 208 207C204 242 216 270 212 302C208 332 217 362 214 397C212 422 216 444 232 452Z" />
    </g>
    {limbs.map(limb => <g key={limb.d} className="kt-grow" style={grow(limb.base[0], limb.base[1], limb.delay)}>
      <Limb d={limb.d} />
      <Foliage list={limb.leaves} len={30} wide={10.5} />
      {limb.buds && <Buds list={limb.buds} />}
    </g>)}
    {limbs.map(({ flower: [x, y, r], delay }, i) => <g key={x} className="kt-grow is-bloom" style={grow(x, y, delay + .55)}>
      <Flower x={x} y={y} r={r} turn={i * 9} />
    </g>)}
    <g className="kt-grow is-bloom" style={grow(200, 106, 1.75)}><Flower x={200} y={104} r={32} /></g>
    <path className="kt-mound" d="M96 500C114 452 156 436 200 436C244 436 286 452 304 500Z" />
    <path className="kt-line is-heavy" d="M96 500C114 452 156 436 200 436C244 436 286 452 304 500M80 499H320" />
    <g className="kt-arrive is-peacock is-l" style={{ '--d': '1.9s' } as CSSProperties}><g transform="translate(36 424)"><Peacock /></g></g>
    <g className="kt-arrive is-peacock is-r" style={{ '--d': '2.05s' } as CSSProperties}><g transform="translate(364 424) scale(-1 1)"><Peacock /></g></g>
    <g className="kt-arrive is-bird is-l" style={{ '--d': '2.15s' } as CSSProperties}><g transform="translate(110 251) scale(.82)"><Parrot /></g></g>
    <g className="kt-arrive is-bird is-r" style={{ '--d': '2.35s' } as CSSProperties}><g transform="translate(296 314) scale(-.82 .82)"><Parrot /></g></g>
  </svg>
}

// A branch that grows in under a heading, with a bird that flies in to sit.
export function Sprig({ className, flip }: { className?: string; flip?: boolean }) {
  return <svg className={'kt-sprig ' + (flip ? 'is-flip ' : '') + (className ?? '')} viewBox="0 0 240 70" aria-hidden="true" focusable="false">
    <g className="kt-sprig-branch">
      <Limb d="M6 50C50 46 92 52 132 44C162 38 190 34 220 26" />
      <Foliage len={20} wide={7} list={[[40, 48, -120], [48, 49, 120], [86, 50, -70], [96, 49, 60], [168, 37, -100], [176, 35, 70]]} />
    </g>
    <g className="kt-sprig-bloom" style={{ transformOrigin: '222px 25px' }}><Flower x={222} y={25} r={13} /></g>
    <g className="kt-sprig-bird"><g transform="translate(110 12) scale(.72)"><Parrot /></g></g>
  </svg>
}

// Two birds facing each other on one branch, for the closing.
export function Perch({ className }: { className?: string }) {
  return <svg className={'kt-perch ' + (className ?? '')} viewBox="0 0 320 130" aria-hidden="true" focusable="false">
    <Limb d="M10 104C60 96 110 104 160 98C210 92 260 100 310 92" />
    <Foliage len={22} wide={8} list={[[34, 101, -120], [40, 103, 130], [270, 96, -60], [280, 97, 50], [150, 99, 110], [172, 97, 70]]} />
    <Flower x={160} y={66} r={20} />
    <path className="kt-limb-o is-thin" d="M160 86V97" />
    <g transform="translate(70 63)"><Parrot /></g>
    <g transform="translate(250 57) scale(-1 1)"><Parrot /></g>
  </svg>
}

export function Seed() {
  return <svg className="kt-seed" viewBox="0 0 40 44" aria-hidden="true" focusable="false">
    <Print d="M20 40C11 40 8 31 11 25C13 21 17 19 20 17C23 19 27 21 29 25C32 31 29 40 20 40Z" tone="kt-f-b" />
    <path className="kt-vein is-dark" d="M20 21V36M15 27Q20 30 25 27" />
    <path className="kt-limb-o is-thin" d="M20 17C20 12 21 8 23 5" />
    <Print d="M23 6C26 1 32 1 35 3C33 7 28 9 23 8Z" tone="kt-f-leaf" />
    <Print d="M21 10C17 6 11 6 8 8C11 12 16 13 21 12Z" tone="kt-f-leaf" />
  </svg>
}

// Shared patterns: the printed border band, the all-over buti field, the bark
// and the hillock's scalloped rocks.
export function ArtDefs() {
  return <svg className="kt-defs" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="kt-band" width="48" height="36" patternUnits="userSpaceOnUse">
        <rect width="48" height="36" className="kt-f-a" />
        <path className="kt-f-card" d={petals(4, 2.5, 11, 4.8, [14, 18], 45) + petals(4, 3, 7, 2.6, [14, 18])} />
        <circle className="kt-f-c" cx="14" cy="18" r="2.6" />
        <path className="kt-f-b" d="M38 10.5L44.5 18L38 25.5L31.5 18Z" />
        <circle className="kt-f-card" cx="38" cy="18" r="1.7" />
        <path className="kt-band-dots" d="M2 3.5h44M2 32.5h44" />
      </pattern>
      <pattern id="kt-field" width="84" height="84" patternUnits="userSpaceOnUse">
        <Print d={petals(5, 2, 9, 3.6, [21, 21])} tone="kt-f-b" />
        <Print d={petals(4, 1.5, 6, 2.8, [63, 63], 45)} tone="kt-f-a" />
        <path className="kt-dots" d="M63 21h.1M21 63h.1" />
      </pattern>
      <pattern id="kt-bark" width="14" height="12" patternUnits="userSpaceOnUse">
        <rect width="14" height="12" className="kt-f-bark" />
        <path className="kt-bark-line" d="M0 12Q7 3 14 12M-7 6Q0-3 7 6Q14-3 21 6" />
      </pattern>
      <pattern id="kt-rock" width="22" height="13" patternUnits="userSpaceOnUse">
        <rect width="22" height="13" className="kt-f-c" />
        <path className="kt-rock-line" d="M0 13Q5.5 2 11 13Q16.5 2 22 13M-5.5 6.5Q0-4 5.5 6.5Q11-4 16.5 6.5Q22-4 27.5 6.5" />
        <path className="kt-dots" d="M5.5 10h.1M16.5 10h.1M11 3.5h.1" />
      </pattern>
    </defs>
  </svg>
}

// A printed band, as wide or as tall as its box.
export function Band({ className }: { className?: string }) {
  return <svg className={'kt-band ' + (className ?? '')} aria-hidden="true" focusable="false">
    <rect width="100%" height="100%" fill="url(#kt-band)" />
  </svg>
}

// The dyed ground behind symbols.
export function Roundel({ className }: { className?: string }) {
  return <svg className={'kt-roundel ' + (className ?? '')} viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
    <Print d={petals(12, 30, 48, 9, [0, 0])} tone="kt-f-b" />
    <path className="kt-f-card kt-line" d="M-34 0a34 34 0 1 0 68 0a34 34 0 1 0-68 0Z" />
  </svg>
}
