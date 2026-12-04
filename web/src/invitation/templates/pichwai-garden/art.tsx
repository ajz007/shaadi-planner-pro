// Pichwai Garden artwork: flat painted lotuses, kadamba trees, cows and
// embroidered borders, all drawn freshly in SVG. Colours come from the
// palette tokens in style.css, so every piece follows the chosen palette.
import type { CSSProperties } from 'react'

const r2 = (n: number) => Math.round(n * 100) / 100

// A small seeded generator so trees look hand-scattered but never change
// between renders.
function seeded(seed: number) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

const petal = (l: number, w: number) =>
  `M0 0C${r2(-w)} ${r2(-l * .28)} ${r2(-w * .85)} ${r2(-l * .72)} 0 ${r2(-l)}C${r2(w * .85)} ${r2(-l * .72)} ${r2(w)} ${r2(-l * .28)} 0 0Z`

// Side-view petals, back to front: angle, length, width, front row.
const bloom: [number, number, number, boolean][] = [
  [-74, 23, 8, false], [74, 23, 8, false], [-50, 29, 9, false], [50, 29, 9, false],
  [-27, 34, 10, true], [27, 34, 10, true], [0, 37, 11, true],
]

// The petals of one side-view lotus, base at 0,0. Each petal turns from the
// closed bud angle to its open angle in CSS (see .pg-petal).
function Petals() {
  return <>
    {bloom.map(([a, l, w, front], i) => <g key={i} className={'pg-petal' + (front ? ' is-front' : '')} style={{ '--a': a + 'deg', '--i': i } as CSSProperties}>
      <path className="pg-petal-o" d={petal(l, w)} />
      <path className="pg-petal-i" d={petal(l * .6, w * .58)} />
      <path className="pg-petal-v" d={`M0 -4V${r2(-l * .78)}`} />
    </g>)}
    <path className="pg-cup" d="M-15 -1Q0 11 15 -1Q0 4 -15 -1Z" />
  </>
}

export function Lotus({ className }: { className?: string }) {
  return <svg className={'pg-lotus ' + (className ?? '')} viewBox="0 0 100 82" aria-hidden="true" focusable="false">
    <path className="pg-stem" d="M50 66V82" />
    <g transform="translate(50 64)"><Petals /></g>
  </svg>
}

// A lotus with a round leaf either side, used as the crown on every frame.
export function LotusCrown({ className }: { className?: string }) {
  return <svg className={'pg-lotus pg-crown-art ' + (className ?? '')} viewBox="0 0 160 82" aria-hidden="true" focusable="false">
    <g transform="translate(34 64) rotate(-18)"><LeafG r={22} /></g>
    <g transform="translate(126 64) rotate(18) scale(-1 1)"><LeafG r={22} /></g>
    <path className="pg-stem" d="M80 66V82" />
    <g transform="translate(80 64)"><Petals /></g>
  </svg>
}

// A round lotus leaf seen face on, with its notch and veins.
function LeafG({ r }: { r: number }) {
  const n = r * .2
  const veins = [-150, -115, -80, -45, -10, 25, 60, 95, 130, 165].map(a => {
    const t = (a - 90) * Math.PI / 180
    return `M0 0L${r2(Math.cos(t) * r * .86)} ${r2(Math.sin(t) * r * .86)}`
  }).join('')
  return <g className="pg-leaf">
    <path className="pg-leaf-o" d={`M0 0L${r2(-n)} ${r2(-r * .98)}A${r} ${r} 0 1 0 ${r2(n)} ${r2(-r * .98)}Z`} />
    <path className="pg-leaf-v" d={veins} />
    <circle className="pg-leaf-c" r={r * .12} />
  </g>
}

// Top-view lotus for frame corners and countdown roundels.
export function Rosette({ className }: { className?: string }) {
  return <svg className={'pg-rosette ' + (className ?? '')} viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
    <g className="pg-ring-o">{Array.from({ length: 8 }, (_, i) =>
      <path key={i} d={petal(47, 15)} transform={`rotate(${i * 45 + 22.5})`} />)}</g>
    <g className="pg-ring-i">{Array.from({ length: 8 }, (_, i) =>
      <path key={i} d={petal(34, 12)} transform={`rotate(${i * 45})`} />)}</g>
    <circle className="pg-ros-core" r="11" />
    <g className="pg-ros-dots">{Array.from({ length: 12 }, (_, i) => {
      const t = i * Math.PI / 6
      return <circle key={i} cx={r2(Math.cos(t) * 15.5)} cy={r2(Math.sin(t) * 15.5)} r="1.5" />
    })}</g>
  </svg>
}

// One stretch of lotus pond; rendered side by side to span any width.
function PondTile({ flip }: { flip?: boolean }) {
  const lotus = (x: number, y: number, s: number, stem: number, bud = false) => <g transform={`translate(${x} ${y})`}>
    <path className="pg-stem" d={`M0 0V${stem}`} />
    <g transform={`scale(${s})`} className={bud ? 'pg-bud' : undefined}><Petals /></g>
  </g>
  return <svg className="pg-pond-tile" viewBox="0 0 200 120" aria-hidden="true" focusable="false" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <rect className="pg-water" y="62" width="200" height="58" />
    <path className="pg-ripple" d="M0 80q12.5-5 25 0t25 0 25 0 25 0 25 0 25 0 25 0 25 0M0 98q12.5-5 25 0t25 0 25 0 25 0 25 0 25 0 25 0 25 0M0 114q12.5-4 25 0t25 0 25 0 25 0 25 0 25 0 25 0 25 0" />
    <g transform="translate(28 74) scale(1 .62) rotate(-8)"><LeafG r={24} /></g>
    <g transform="translate(150 70) scale(1 .62) rotate(10)"><LeafG r={22} /></g>
    <g transform="translate(96 100) scale(1 .55)"><LeafG r={18} /></g>
    {lotus(62, 46, .92, 30)}
    {lotus(118, 34, .62, 36, true)}
    {lotus(178, 50, .72, 22)}
    <path className="pg-fish" d="M80 108c6-5 14-5 18 0c-4 5-12 5-18 0Zm18 0l6-4v8Z" />
  </svg>
}

export function Pond({ className, tiles = 6 }: { className?: string; tiles?: number }) {
  return <div className={'pg-pond ' + (className ?? '')} aria-hidden="true">
    {Array.from({ length: tiles }, (_, i) => <PondTile key={i} flip={i % 2 === 1} />)}
  </div>
}

// Kadamba: a round, dense canopy studded with orange ball flowers.
const treeRand = seeded(7)
const canopy: [number, number, number][] = [[90, 96, 62], [44, 112, 40], [136, 112, 40], [56, 64, 40], [124, 64, 40], [90, 40, 38]]
const treeLeaves = Array.from({ length: 70 }, () => {
  const t = treeRand() * Math.PI * 2, d = 20 + treeRand() * 62
  return [r2(90 + Math.cos(t) * d * 1.05), r2(88 + Math.sin(t) * d * .86), r2(t * 57.3 + 40)] as const
})
const treeFlowers = Array.from({ length: 24 }, () => {
  const t = treeRand() * Math.PI * 2, d = treeRand() * 66
  return [r2(90 + Math.cos(t) * d * 1.08), r2(86 + Math.sin(t) * d * .82), r2(4.2 + treeRand() * 2.2)] as const
})

export function Kadamba({ className }: { className?: string }) {
  return <svg className={'pg-tree ' + (className ?? '')} viewBox="0 0 180 240" aria-hidden="true" focusable="false">
    <path className="pg-trunk" d="M76 240C80 206 84 176 82 146L74 128L80 126L88 140L92 118L98 120L95 146C96 178 100 208 106 240Z" />
    {canopy.map(([x, y, r], i) => <circle key={i} className="pg-canopy" cx={x} cy={y} r={r} />)}
    {canopy.map(([x, y, r], i) => <circle key={'f' + i} className="pg-canopy-lit" cx={x - r * .12} cy={y - r * .14} r={r * .74} />)}
    {treeLeaves.map(([x, y, a], i) => <ellipse key={i} className="pg-tree-leaf" cx={x} cy={y} rx="6.5" ry="2.4" transform={`rotate(${a} ${x} ${y})`} />)}
    {treeFlowers.map(([x, y, r], i) => <g key={i} className="pg-kadamba">
      <circle cx={x} cy={y} r={r} /><circle className="pg-kadamba-fuzz" cx={x} cy={y} r={r + .9} />
    </g>)}
    <path className="pg-tree-ground" d="M40 240Q90 226 140 240Z" />
  </svg>
}

// A decorated cow in profile, facing right: saddle cloth, garland and bell.
export function Cow({ className }: { className?: string }) {
  return <svg className={'pg-cow ' + (className ?? '')} viewBox="0 0 124 80" aria-hidden="true" focusable="false">
    <path className="pg-cow-tail" d="M25 34C17 41 17 53 18 62" />
    <ellipse className="pg-cow-tuft" cx="18.5" cy="65" rx="2.6" ry="4.6" />
    <path className="pg-cow-horn" d="M101 30C101 23 98 18 93 16M105 30C107 23 107 17 103 13" />
    <path className="pg-cow-body" d="M24 37C24 29 33 27 45 27H66C70 21 76 19 80 23C84 26 88 28 92 30H100C104 29 108 31 110 34L114 42C115 46 112 48 108 47L102 45C99 47 97 50 95 52C94 56 91 58 87 58L88 72H84L82 58H76L77 72H73L71 58C60 59 48 59 40 58V72H36L35 58H32L31 72H27V56C23 52 22 44 24 37Z" />
    <path className="pg-cow-ear" d="M99 33C94 31 90 33 88 36C93 37 97 36 99 33Z" />
    <circle className="pg-cow-eye" cx="105" cy="36" r="1.4" />
    <path className="pg-cow-cloth" d="M42 27H70V45Q67 50 64 45Q61 50 58 45Q55 50 52 45Q49 50 46 45Q43 49 42 45Z" />
    <path className="pg-cow-zari" d="M44 31H68M44 41H68" />
    {[47, 53, 59, 65].map(x => <circle key={x} className="pg-gold-dot" cx={x} cy="36" r="1.3" />)}
    {[[90, 32], [91, 37], [92.5, 42], [94, 47]].map(([x, y], i) => <circle key={i} className={i % 2 ? 'pg-cow-bead' : 'pg-cow-flower'} cx={x} cy={y} r="2.3" />)}
    <path className="pg-gold-fill" d="M93 51H98L97 56H94Z" />
    {[[27, 72], [31, 72], [36, 72], [40, 72], [73, 72], [77, 72], [84, 72], [88, 72]].filter((_, i) => i % 2 === 0).map(([x], i) =>
      <rect key={i} className="pg-gold-fill" x={x} y="70" width="4" height="2.4" />)}
  </svg>
}

function FriezeTile() {
  return <svg className="pg-frieze-tile" viewBox="0 0 240 90" aria-hidden="true" focusable="false">
    <path className="pg-frieze-ground" d="M0 82H240" />
    {Array.from({ length: 20 }, (_, i) => <circle key={i} className="pg-gold-dot" cx={6 + i * 12} cy="87" r="1.2" />)}
    <g transform="translate(14 8)"><Cow /></g>
    <g transform="translate(206 82)">
      <path className="pg-stem" d="M0 0C-2 -14 2 -26 0 -38M0 -10C8 -16 14 -16 20 -12M0 -18C-8 -24 -14 -24 -20 -20" />
      <g transform="translate(20 -12) scale(1 .6) rotate(30)"><LeafG r={9} /></g>
      <g transform="translate(-20 -20) scale(1 .6) rotate(-30)"><LeafG r={9} /></g>
      <g transform="translate(0 -38) scale(.55)"><Petals /></g>
    </g>
  </svg>
}

export function CowFrieze({ className }: { className?: string }) {
  return <div className={'pg-frieze ' + (className ?? '')} aria-hidden="true">
    <div className="pg-frieze-track">{Array.from({ length: 12 }, (_, i) => <FriezeTile key={i} />)}</div>
  </div>
}

// A garden pavilion for the venue panel.
export function Pavilion({ className }: { className?: string }) {
  return <svg className={'pg-pavilion ' + (className ?? '')} viewBox="0 0 160 124" aria-hidden="true" focusable="false">
    <path className="pg-pav-fill" d="M80 6V14M58 42C58 26 68 16 80 16C92 16 102 26 102 42Z" />
    <circle className="pg-gold-fill" cx="80" cy="6" r="3" />
    <path className="pg-pav-eave" d="M38 42H122L130 52H30Z" />
    <path className="pg-pav-line" d="M46 52V98M66 52V98M94 52V98M114 52V98M46 62Q56 54 66 62M94 62Q104 54 114 62M66 62Q80 50 94 62" />
    <path className="pg-pav-eave" d="M34 98H126V106H34ZM24 106H136V114H24Z" />
    {[52, 64, 76, 88, 100, 112].map(x => <circle key={x} className="pg-gold-dot" cx={x} cy="47" r="1.3" />)}
    <g transform="translate(80 92) scale(.5)"><Petals /></g>
    <path className="pg-pav-line" d="M10 120H150" />
  </svg>
}

// The raised curtain hangs on as a valance of scallops and tassels.
function Swag() {
  return <svg className="pg-swag" viewBox="0 0 80 64" aria-hidden="true" focusable="false">
    <path className="pg-swag-cloth" d="M0 0H80V16Q40 48 0 16Z" />
    <path className="pg-swag-edge" d="M0 16Q40 48 80 16" />
    <path className="pg-swag-edge" d="M0 9Q40 38 80 9" />
    {[.2, .35, .5, .65, .8].map(t => {
      const x = 80 * t, y = 16 + 2 * t * (1 - t) * 32
      return <circle key={t} className="pg-gold-dot" cx={r2(x)} cy={r2(y - 4)} r="1.3" />
    })}
    <path className="pg-tassel-cord" d="M0 16V34" />
    <circle className="pg-gold-fill" cx="0" cy="36" r="3" />
    <path className="pg-gold-fill" d="M-3 38H3L5 58H-5Z" />
  </svg>
}

export function Valance({ className, count = 24 }: { className?: string; count?: number }) {
  return <div className={'pg-valance ' + (className ?? '')} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <Swag key={i} />)}
  </div>
}

export function Fringe({ className, count = 48 }: { className?: string; count?: number }) {
  return <div className={'pg-fringe ' + (className ?? '')} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <svg key={i} className="pg-fringe-tassel" viewBox="0 0 30 44" aria-hidden="true" focusable="false">
      <path className="pg-tassel-cord" d="M15 0V12" />
      <circle className="pg-gold-fill" cx="15" cy="14" r="3.4" />
      <path className="pg-gold-fill" d="M11.5 17H18.5L22 40H8Z" />
      <path className="pg-tassel-strands" d="M11 22L9.5 40M15 22V40M19 22L20.5 40" />
    </svg>)}
  </div>
}

// Shared patterns: the lotus-vine border (one per side, so its flowers always
// face outwards) and the embroidered buti on the curtain.
export function Patterns() {
  const vine = <>
    <rect className="pg-vine-ground" width="56" height="28" />
    <path className="pg-vine-edge" d="M0 1.6H56M0 26.4H56" />
    <path className="pg-vine-stem" d="M0 14C7 7 21 7 28 14S49 21 56 14" />
    <path className="pg-vine-leaf" d="M14 10.5C11 15 12 20 16.5 23C18 18 17.5 14 14 10.5Z" />
    <path className="pg-vine-leaf" d="M0 14C-2 18 0 22 3 23C4 19 3 16 0 14ZM56 14C54 18 56 22 59 23C60 19 59 16 56 14Z" opacity=".7" />
    <g transform="translate(42 19)">
      <path className="pg-vine-petal is-back" d="M0 0C-5 -2 -9 -6 -9 -10C-5 -9 -2 -5 0 0ZM0 0C5 -2 9 -6 9 -10C5 -9 2 -5 0 0Z" />
      <path className="pg-vine-petal" d="M0 0C-3.4 -3 -3.6 -9 0 -14C3.6 -9 3.4 -3 0 0Z" />
      <path className="pg-vine-heart" d="M0 -1C-1.4 -3 -1.4 -6 0 -8C1.4 -6 1.4 -3 0 -1Z" />
    </g>
    <circle className="pg-vine-dot" cx="28" cy="5.5" r="1.1" /><circle className="pg-vine-dot" cx="4" cy="6" r="1.1" />
    <circle className="pg-vine-dot" cx="30" cy="22.5" r="1.1" /><circle className="pg-vine-dot" cx="50" cy="5.5" r="1.1" />
  </>
  const side = (id: string, t: string) => <pattern id={id} width="56" height="28" patternUnits="userSpaceOnUse" patternTransform={t}>{vine}</pattern>
  return <svg className="pg-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      {side('pg-vine-t', 'rotate(0)')}
      {side('pg-vine-b', 'rotate(180)')}
      {side('pg-vine-l', 'rotate(-90)')}
      {side('pg-vine-r', 'rotate(90)')}
      <pattern id="pg-buti" width="64" height="64" patternUnits="userSpaceOnUse">
        {[[16, 16], [48, 48]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`} className="pg-buti">
          {[0, 90, 180, 270].map(a => <path key={a} d="M0 -1.5C-2.6 -4 -2.6 -7 0 -9.5C2.6 -7 2.6 -4 0 -1.5Z" transform={`rotate(${a})`} />)}
          <circle r="1.4" />
        </g>)}
        <circle className="pg-buti-dot" cx="48" cy="16" r="1.1" /><circle className="pg-buti-dot" cx="16" cy="48" r="1.1" />
      </pattern>
    </defs>
  </svg>
}
