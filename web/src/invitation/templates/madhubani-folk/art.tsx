// Folk Lines artwork. Everything is drawn here in the manner of Indian folk
// line painting: a double black outline (a thick ink stroke with a fine paper
// line inside it), flat colour fills and kachni-style hatching. Each part is
// painted in order: its colour, its hatching, then its outline, so a later
// part covers the lines of an earlier one, as a brush would.
//
// Parts carry an index (--i) so the opening can sketch them one after
// another and the page can colour them in as they scroll into view.
import type { CSSProperties, ReactNode } from 'react'
import type { EventIcon, InvitationSymbol } from '../../model'

type Tone = 'red' | 'yellow' | 'green' | 'blue' | 'pink' | 'paper' | 'ink'
type Hatch = 'hatch' | 'rule' | 'cross' | 'dot'
export type Seq = () => number

const zero: Seq = () => 0
const n2 = (v: number) => Math.round(v * 100) / 100
const at = (i: number) => ({ '--i': i } as CSSProperties)
const circle = (cx: number, cy: number, r: number) => `M${n2(cx - r)} ${cy}a${r} ${r} 0 1 0 ${n2(2 * r)} 0a${r} ${r} 0 1 0 ${n2(-2 * r)} 0Z`

// One painted part: fill, optional hatching, then the double outline.
// `line` replaces the outline path when the outline should stay open.
function Part({ d, tone, hatch, line, seq }: { d: string; tone?: Tone; hatch?: Hatch; line?: string | false; seq: Seq }) {
  const i = seq()
  return <>
    {tone && <path d={d} className={'mf-f is-' + tone} style={at(i)} />}
    {hatch && <path d={d} className="mf-h" fill={`url(#mf-${hatch})`} style={at(i)} />}
    {line !== false && <g className="mf-d" style={at(i)}>
      <path d={line ?? d} className="mf-o" />
      <path d={line ?? d} className="mf-n" />
    </g>}
  </>
}

// Fine single ink lines: veins, quills, ticks.
function Fine({ d, seq, thick }: { d: string; seq: Seq; thick?: boolean }) {
  return <path d={d} className={'mf-l' + (thick ? ' is-thick' : '')} style={at(seq())} />
}

// Patterns shared by every piece of art on the page. Rendered once.
export function Defs() {
  return <svg className="mf-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="mf-hatch" width="3.6" height="3.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V3.6" className="mf-pl" /></pattern>
      <pattern id="mf-rule" width="4" height="3.4" patternUnits="userSpaceOnUse"><path d="M0 1.2H4" className="mf-pl" /></pattern>
      <pattern id="mf-cross" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5M0 0H5" className="mf-pl" /></pattern>
      <pattern id="mf-dot" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1" className="mf-pd" /></pattern>
    </defs>
  </svg>
}

/* ---------------- Motifs, each in its own coordinate box ---------------- */

// A fish facing left, in a 120 × 64 box.
export function FishShape({ seq = zero }: { seq?: Seq }) {
  return <g>
    <Part seq={seq} d="M88 32L114 11Q103 32 114 53Z" tone="yellow" />
    <Fine seq={seq} d="M93 32L109 19M93 32H108M93 32L109 45" />
    <Part seq={seq} d="M42 13C46 2 60 -1 70 15Z" line="M42 13C46 2 60 -1 70 15" tone="green" hatch="rule" />
    <Part seq={seq} d="M42 51C46 62 60 65 70 49Z" line="M42 51C46 62 60 65 70 49" tone="green" hatch="rule" />
    <Part seq={seq} d="M6 32C20 11 52 6 78 20Q86 25 90 32Q86 39 78 44C52 58 20 53 6 32Z" tone="red" />
    <Part seq={seq} d="M37 16C52 12 66 15 77 21Q85 26 87 32Q85 38 77 43C66 49 52 52 37 48Q29 32 37 16Z" hatch="cross" line={false} />
    <Part seq={seq} d="M6 32C11 23 19 17 32 14Q22 32 32 50C19 47 11 41 6 32Z" tone="yellow" line="M32 14Q22 32 32 50" />
    <Part seq={seq} d={circle(19, 29, 5.5)} tone="paper" />
    <Part seq={seq} d={circle(19, 29, 2.3)} tone="ink" line={false} />
    <Fine seq={seq} d="M7 33L14 35" />
  </g>
}


// A sun with petal rays, centred on 0,0 and about 62 units in radius.
export function SunShape({ seq = zero }: { seq?: Seq }) {
  const rays = Array.from({ length: 16 }, (_, k) => k)
  const ticks = Array.from({ length: 28 }, (_, k) => {
    const a = (k / 28) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
    return `M${n2(s * 23.5)} ${n2(-c * 23.5)}L${n2(s * 29)} ${n2(-c * 29)}`
  }).join('')
  const dots = Array.from({ length: 8 }, (_, k) => {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8
    return circle(n2(Math.sin(a) * 17.5), n2(-Math.cos(a) * 17.5), 2.2)
  }).join('')
  return <g>
    {rays.map(k => <g key={k} transform={`rotate(${k * 22.5})`}>
      {k % 2 === 0
        ? <Part seq={seq} d="M-8 -28C-7 -44 -1 -56 0 -61C1 -56 7 -44 8 -28Z" tone="red" />
        : <Part seq={seq} d="M-6 -28C-5 -38 -1 -45 0 -48C1 -45 5 -38 6 -28Z" tone="green" />}
    </g>)}
    <Fine seq={seq} d={rays.filter(k => k % 2 === 0).map(k => {
      const a = (k / 16) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
      return `M${n2(s * 34)} ${n2(-c * 34)}L${n2(s * 52)} ${n2(-c * 52)}`
    }).join('')} />
    <Part seq={seq} d={circle(0, 0, 30)} tone="yellow" />
    <Fine seq={seq} d={ticks} />
    <Part seq={seq} d={circle(0, 0, 22)} tone="red" />
    <Part seq={seq} d={dots} tone="paper" line={false} />
    <Part seq={seq} d={circle(0, 0, 12)} tone="yellow" hatch="dot" />
    <Part seq={seq} d={circle(0, 0, 4.5)} tone="ink" line={false} />
  </g>
}

// A peacock facing right, in a 120 × 104 box.
function PeacockShape({ seq = zero }: { seq?: Seq }) {
  const eyes: [number, number][] = [[28, 20], [17, 32], [32, 44], [14, 53], [28, 67]]
  return <g>
    <Part seq={seq} d="M52 78C26 86 4 66 4 42C4 22 16 8 30 8C44 8 50 22 44 34C38 46 40 62 52 78Z" tone="green" />
    <Fine seq={seq} d={eyes.map(([x, y]) => `M50 76L${x} ${y}`).join('')} />
    {eyes.map(([x, y]) => <g key={x + '-' + y}>
      <Part seq={seq} d={circle(x, y, 6)} tone="yellow" />
      <Part seq={seq} d={circle(x, y, 2.8)} tone="blue" line={false} />
    </g>)}
    <Part seq={seq} d="M68 47C66 34 68 20 78 14C86 10 94 14 94 22C92 28 86 34 83 42C82 47 80 52 78 56Z" tone="blue" line="M68 47C66 34 68 20 78 14C86 10 94 14 94 22C92 28 86 34 83 42C82 47 80 52 78 56" />
    <Part seq={seq} d="M93 20L104 24L93 28Z" tone="yellow" />
    <Fine seq={seq} d="M84 13L80 4M87 12L87 2M90 13L95 5" />
    <Part seq={seq} d={circle(80, 3.5, 2.2) + circle(87, 1.8, 2.2) + circle(95, 4.5, 2.2)} tone="red" line={false} />
    <Part seq={seq} d={circle(87.5, 19.5, 2.2)} tone="ink" line={false} />
    <Part seq={seq} d="M50 80C44 62 50 46 66 44C76 43 81 50 79 58C77 70 66 80 50 80Z" tone="blue" />
    <Part seq={seq} d="M56 66C61 56 72 55 77 60C73 69 63 71 56 66Z" tone="yellow" hatch="hatch" />
    <Fine seq={seq} thick d="M60 80L58 97M70 79L72 97M53 98H63M67 98H77" />
  </g>
}

// A tree with a fan of leaves, in a 100 × 108 box.
function TreeShape({ seq = zero }: { seq?: Seq }) {
  const big = [-72, -48, -24, 0, 24, 48, 72], small = [-60, -36, -12, 12, 36, 60]
  return <g>
    <Fine seq={seq} thick d="M10 104H90" />
    <Fine seq={seq} d="M45 104C38 99 31 101 26 104M55 104C62 99 69 101 74 104" />
    <Part seq={seq} d="M44 104C47 86 47 72 43 57H57C53 72 53 86 56 104Z" tone="red" hatch="rule" />
    {small.map((a, k) => <g key={'s' + a} transform={`translate(50 56) rotate(${a}) translate(0 -30)`}>
      <Part seq={seq} d="M0 0C-5 -7 -5 -16 0 -22C5 -16 5 -7 0 0Z" tone={k % 2 ? 'red' : 'pink'} />
    </g>)}
    {big.map((a, k) => <g key={'b' + a} transform={`translate(50 56) rotate(${a})`}>
      <Part seq={seq} d="M0 -3C-8 -12 -8 -27 0 -36C8 -27 8 -12 0 -3Z" tone={k % 2 ? 'yellow' : 'green'} />
      <Fine seq={seq} d="M0 -7V-32" />
    </g>)}
  </g>
}

// A parrot on a branch facing left, in a 110 × 100 box.
function ParrotShape({ seq = zero }: { seq?: Seq }) {
  return <g>
    <Part seq={seq} d="M60 70L92 98L85 100L56 74Z" tone="red" />
    <Part seq={seq} d="M64 66L104 92L98 97L60 72Z" tone="yellow" />
    <Fine seq={seq} thick d="M18 79H92" />
    <Part seq={seq} d="M84 79C88 71 96 70 101 74C97 81 89 83 84 79Z" tone="green" />
    <Part seq={seq} d="M42 30C32 40 32 60 44 70C54 77 66 74 72 66C66 52 58 38 50 30Z" tone="green" />
    <Part seq={seq} d="M50 40C61 44 68 55 70 66C60 64 51 55 50 40Z" tone="yellow" hatch="hatch" />
    <Part seq={seq} d={circle(43, 24, 12)} tone="green" />
    <Part seq={seq} d="M33 19C23 18 20 30 26 36C27 31 30 28 34 29Z" tone="red" />
    <Part seq={seq} d={circle(45.5, 21, 2.3)} tone="ink" line={false} />
    <Fine seq={seq} thick d="M33 33Q43 39 53 31" />
    <Fine seq={seq} d="M47 72L45 79M55 74L55 79" />
  </g>
}

// An elephant with a saddle cloth facing right, in a 124 × 92 box.
function ElephantShape({ seq = zero }: { seq?: Seq }) {
  return <g>
    <Fine seq={seq} d="M15 52C8 56 6 64 8 71" />
    <Part seq={seq} d="M14 58C12 38 28 26 52 26C70 26 84 32 88 44L90 86H79L77 70H38L36 86H25L23 70C17 67 14 63 14 58Z" tone="blue" />
    <Part seq={seq} d="M80 34C88 22 106 22 112 36C116 46 112 56 110 66C108 76 110 82 116 85C112 92 102 90 100 82C98 72 100 60 94 54C88 52 82 46 80 34Z" tone="blue" />
    <Part seq={seq} d="M86 38C78 40 76 54 84 60C93 59 96 44 86 38Z" tone="pink" hatch="hatch" />
    <Part seq={seq} d="M103 56C106 64 113 67 119 63C113 62 108 60 106 54Z" tone="paper" />
    <Part seq={seq} d={circle(102, 38, 2.3)} tone="ink" line={false} />
    <Part seq={seq} d="M38 27H72V55C62 63 48 63 38 55Z" tone="red" />
    <Part seq={seq} d="M43 31H67V52C60 57 50 57 43 52Z" tone="yellow" hatch="dot" />
    <Fine seq={seq} d="M27 84H34M81 84H88M54 26V18M50 18H58" />
  </g>
}

// A lotus over water, in a 120 × 92 box.
function LotusShape({ seq = zero }: { seq?: Seq }) {
  return <g>
    <Fine seq={seq} d="M10 88Q20 82 30 88T50 88T70 88T90 88T110 88" />
    <Part seq={seq} d="M58 72C34 74 14 62 6 46C26 44 46 56 58 72Z" tone="pink" />
    <Part seq={seq} d="M62 72C86 74 106 62 114 46C94 44 74 56 62 72Z" tone="pink" />
    <Part seq={seq} d="M60 70C40 64 28 44 30 22C46 30 58 48 60 70Z" tone="yellow" />
    <Part seq={seq} d="M60 70C80 64 92 44 90 22C74 30 62 48 60 70Z" tone="yellow" />
    <Part seq={seq} d="M60 70C48 52 50 24 60 8C70 24 72 52 60 70Z" tone="red" />
    <Fine seq={seq} d="M60 62V20M51 60Q41 46 38 33M69 60Q79 46 82 33M48 70Q30 64 18 52M72 70Q90 64 102 52" />
    <Part seq={seq} d="M36 72H84C78 84 42 84 36 72Z" tone="green" hatch="rule" />
  </g>
}

// A village house for the venue, in a 120 × 104 box.
function HutShape({ seq = zero }: { seq?: Seq }) {
  return <g>
    <Fine seq={seq} thick d="M4 100H116" />
    <Part seq={seq} d="M24 58H96V100H24Z" tone="yellow" />
    <Fine seq={seq} d="M24 92H96M24 88H96" />
    <Part seq={seq} d="M12 61L60 22L108 61Z" tone="red" hatch="hatch" />
    <Fine seq={seq} thick d="M60 22V9" />
    <Part seq={seq} d="M60 9L74 13L60 17Z" tone="green" />
    <Part seq={seq} d="M49 100V79Q60 68 71 79V100Z" tone="blue" hatch="rule" />
    <Part seq={seq} d={circle(37, 74, 5.5)} tone="paper" />
    <Part seq={seq} d={circle(83, 74, 5.5)} tone="paper" />
  </g>
}

export type Motif = 'fish' | 'onefish' | 'sun' | 'peacock' | 'tree' | 'parrot' | 'elephant' | 'lotus' | 'hut'
const motifBox: Record<Motif, string> = {
  fish: '0 0 132 132', onefish: '0 -2 120 66', sun: '-66 -66 132 132', peacock: '0 -2 110 104', tree: '-2 -4 104 114',
  parrot: '14 0 96 102', elephant: '2 6 122 88', lotus: '0 2 120 90', hut: '0 4 120 100',
}
export function MotifArt({ motif, className }: { motif: Motif; className?: string }) {
  let n = 0
  const seq = () => n++
  const shape: Record<Motif, () => ReactNode> = {
    fish: () => <><g transform="translate(124 6) scale(-.95 .95) rotate(-8 60 32)"><FishShape seq={seq} /></g>
      <g transform="translate(8 66) scale(.95) rotate(-8 60 32)"><FishShape seq={seq} /></g></>,
    onefish: () => <FishShape seq={seq} />,
    sun: () => <SunShape seq={seq} />, peacock: () => <PeacockShape seq={seq} />, tree: () => <TreeShape seq={seq} />,
    parrot: () => <ParrotShape seq={seq} />, elephant: () => <ElephantShape seq={seq} />, lotus: () => <LotusShape seq={seq} />,
    hut: () => <HutShape seq={seq} />,
  }
  return <svg className={'mf-art ' + (className ?? '')} viewBox={motifBox[motif]} aria-hidden="true" focusable="false">{shape[motif]()}</svg>
}

// Each kind of function gets its own small folk picture.
export const motifFor: Record<Exclude<EventIcon, ''>, Motif> = {
  haldi: 'sun', diya: 'sun', kalash: 'lotus', mehendi: 'tree', sangeet: 'peacock', reception: 'peacock',
  baraat: 'elephant', varmala: 'lotus', pheras: 'fish', vidaai: 'parrot', rings: 'parrot', dinner: 'tree',
}

// The opening picture: a framed sun over two fish and the river.
export function OpeningPainting() {
  let n = 0
  const seq = () => n++
  const wave = (y: number) => `M24 ${y}` + Array.from({ length: 12 }, (_, k) => `q10.5 ${k % 2 ? 6 : -6} 21 0`).join('')
  // Reeds grow out of the river on both sides of the fish.
  const reed = (x: number, flip: number) => <g key={x} transform={`translate(${x} 0) scale(${flip} 1)`}>
    <Fine seq={seq} thick d="M0 322Q-5 272 3 214" />
    {([[0, 296, -48, 'green'], [-1, 268, 42, 'yellow'], [1, 242, -40, 'green'], [3, 216, 8, 'red']] as const).map(([dx, y, a, tone]) =>
      <g key={y} transform={`translate(${dx} ${y}) rotate(${a})`}>
        <Part seq={seq} d="M0 0C-6 -8 -6 -20 0 -27C6 -20 6 -8 0 0Z" tone={tone} />
      </g>)}
  </g>
  return <svg className="mf-art mf-painting-art" viewBox="0 0 300 380" aria-hidden="true" focusable="false">
    <Part seq={seq} d="M8 8H292V372H8Z" tone="paper" />
    <Part seq={seq} d="M8 8H292V372H8ZM24 24V356H276V24Z" tone="yellow" hatch="hatch" line={false} />
    <Part seq={seq} d="M24 24H276V356H24Z" />
    {[[8, 8], [276, 8], [8, 356], [276, 356]].map(([x, y]) => <Part key={x + '-' + y} seq={seq} d={`M${x} ${y}h16v16h-16Z`} tone="red" />)}
    {[[52, 54], [248, 54]].map(([x, y]) => <g key={x}>
      <Part seq={seq} d={circle(x, y, 9)} tone="red" />
      <Part seq={seq} d={circle(x, y, 3.6)} tone="yellow" line={false} />
    </g>)}
    <g transform="translate(150 106) scale(1.1)"><SunShape seq={seq} /></g>
    {reed(50, 1)}{reed(250, -1)}
    <g transform="translate(214 184) scale(-1 1) rotate(-7 60 32)"><FishShape seq={seq} /></g>
    <g transform="translate(86 246) rotate(-7 60 32)"><FishShape seq={seq} /></g>
    <Part seq={seq} d={wave(322) + 'V356H24Z'} tone="blue" line={wave(322)} />
    <Part seq={seq} d={wave(338)} line={wave(338)} />
  </svg>
}

// A small leaf pair beside a heading.
export function Sprig({ className }: { className?: string }) {
  return <svg className={'mf-art mf-sprig ' + (className ?? '')} viewBox="0 0 44 22" aria-hidden="true" focusable="false">
    <path d="M4 11H40" className="mf-l is-thick" />
    <path d="M22 11C16 3 8 2 3 5C7 11 15 13 22 11Z" className="mf-f is-green" />
    <path d="M22 11C16 3 8 2 3 5C7 11 15 13 22 11Z" className="mf-o is-thin" />
    <path d="M22 11C28 19 36 20 41 17C37 11 29 9 22 11Z" className="mf-f is-red" />
    <path d="M22 11C28 19 36 20 41 17C37 11 29 9 22 11Z" className="mf-o is-thin" />
  </svg>
}

// A folk roundel for the blessing symbols: petals around a painted disc.
export function Roundel({ children, large }: { children: ReactNode; large?: boolean }) {
  return <span className={'mf-roundel' + (large ? ' is-large' : '')}>
    <svg className="mf-art" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      {Array.from({ length: 12 }, (_, k) => <g key={k} transform={`rotate(${k * 30})`}>
        <Part seq={zero} d="M-7 -33C-6 -41 -1 -47 0 -48C1 -47 6 -41 7 -33Z" tone={k % 2 ? 'green' : 'red'} />
      </g>)}
      <Part seq={zero} d={circle(0, 0, 34)} tone="yellow" />
      <Part seq={zero} d={circle(0, 0, 27)} tone="paper" />
    </svg>
    <span className="mf-roundel-mark">{children}</span>
  </span>
}

export function SymbolMark({ symbol }: { symbol: InvitationSymbol }) {
  if (symbol === 'om') return <span className="mf-glyph" lang="sa">ॐ</span>
  if (symbol === 'shri') return <span className="mf-glyph is-shri" lang="sa">श्री</span>
  if (symbol === 'swastik') return <svg className="mf-glyph-art" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M20 20V5H33M20 20H35V33M20 20V35H7M20 20H5V7" className="mf-glyph-line" />
    <path d={circle(12, 12, 2.4) + circle(28, 12, 2.4) + circle(28, 28, 2.4) + circle(12, 28, 2.4)} className="mf-glyph-dot" />
  </svg>
  return <svg className="mf-glyph-art" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M13 12C8 8 4 9 2 12C6 13 10 13 13 12ZM27 12C32 8 36 9 38 12C34 13 30 13 27 12Z" className="mf-glyph-leaf" />
    <path d={circle(20, 6.5, 4.2)} className="mf-glyph-dot" />
    <path d="M13 11H27V15H13ZM13 15C5 22 8 35 20 35C32 35 35 22 27 15Z" className="mf-glyph-dot" />
    <path d="M10 23Q20 27 30 23" className="mf-glyph-line is-light" />
  </svg>
}

// The wavy river band along the closing panel.
export function River({ className }: { className?: string }) {
  const wave = (y: number, amp: number) => `M0 ${y}` + Array.from({ length: 20 }, (_, k) => `q10 ${k % 2 ? amp : -amp} 20 0`).join('')
  return <svg className={'mf-river ' + (className ?? '')} viewBox="0 0 400 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d={wave(10, 7)} className="mf-o" />
    <path d={wave(10, 7)} className="mf-n" />
    <path d={wave(22, 5)} className="mf-l is-thick" />
  </svg>
}
