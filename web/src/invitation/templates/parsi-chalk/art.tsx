import { useId } from 'react'
import type { CSSProperties } from 'react'

// Artwork for Chalk & Toran, all drawn here: dotted chalk-stencil motifs
// (fish, flowers, birds), satin-stitched gara sprays, a beaded toran, the tin
// stencil roller and the doorway's fanlight. Colours come from CSS classes so
// every palette repaints them.

const f = (n: number) => Math.round(n * 10) / 10

// Inline styles, not classes: shapes reused through <use> live in a shadow
// tree that page selectors cannot reach, but custom properties inherit into it.
const st = {
  dots: { fill: 'none', stroke: 'var(--pc-dust, var(--pc-chalk))', strokeWidth: 2.8, strokeLinecap: 'round', strokeLinejoin: 'round', strokeDasharray: '0 5.4' },
  dot: { fill: 'var(--pc-dust, var(--pc-chalk))', stroke: 'none' },
  silk1: { fill: 'var(--pc-silk-1)' },
  silk2: { fill: 'var(--pc-silk-2)' },
  thread: { fill: 'none', stroke: '#fff', strokeOpacity: .6, strokeWidth: .7, strokeLinecap: 'round' },
  leaf: { fill: 'var(--pc-leaf)' },
  stem: { fill: 'none', stroke: 'var(--pc-stem)', strokeWidth: 2, strokeLinecap: 'round' },
  knot: { fill: 'var(--pc-knot)' },
  knot2: { fill: 'var(--pc-knot)', opacity: .85 },
} satisfies Record<string, CSSProperties>

// ---------------------------------------------------------------- chalk
// Stencil chalk falls through pin-holes, so every line is a row of dots:
// a dash of zero length with a round cap.

export type Motif = 'fish' | 'flower' | 'bird' | 'fish-r' | 'bird-r'
const petals = [0, 60, 120, 180, 240, 300]

function Fish() {
  return <>
    <path d="M16 36C30 18 64 16 82 36C64 56 30 54 16 36Z" />
    <path d="M82 36L98 23C93 31 93 41 98 49Z" />
    <path d="M36 26C31 32 31 40 36 46M47 29Q52 36 47 43M57 27Q63 36 57 45M67 30Q71 36 67 42" />
    <path d="M44 21C52 12 63 14 66 22M46 51C53 59 62 57 64 50" />
    <circle style={st.dot} cx="27" cy="33" r="2.6" />
  </>
}

function Flower() {
  return <>
    {petals.map(a => <path key={a} transform={`rotate(${a} 56 36)`} d="M56 31C47 25 48 13 56 7C64 13 65 25 56 31Z" />)}
    <circle cx="56" cy="36" r="4.6" />
    <circle style={st.dot} cx="56" cy="36" r="1.8" />
    {petals.map(a => <circle key={a} style={st.dot} cx={f(56 + Math.sin((a + 30) * Math.PI / 180) * 25)} cy={f(36 - Math.cos((a + 30) * Math.PI / 180) * 25)} r="2" />)}
  </>
}

function Bird() {
  return <>
    <circle cx="38" cy="25" r="8" />
    <path d="M45 30C55 28 66 32 72 40L94 27L89 41L97 48L72 46C66 54 50 56 41 50C34 46 32 40 34 33" />
    <path d="M31 23L22 26L31 29" />
    <path d="M49 36C57 34 64 38 68 44C60 46 53 43 49 36Z" />
    <path d="M51 54L49 61M59 54L58 61M18 63C40 61 70 63 98 65" />
    <circle style={st.dot} cx="36" cy="23.5" r="2" />
  </>
}

// Each motif lives once in hidden defs and is reused by every stamp.
export function ChalkDefs() {
  return <svg className="pc-defs" aria-hidden="true" focusable="false" width="0" height="0">
    <defs>
      <symbol id="pc-fish" viewBox="0 0 112 72"><g style={st.dots}><Fish /></g></symbol>
      <symbol id="pc-flower" viewBox="0 0 112 72"><g style={st.dots}><Flower /></g></symbol>
      <symbol id="pc-bird" viewBox="0 0 112 72"><g style={st.dots}><Bird /></g></symbol>
      <symbol id="pc-spray" viewBox="0 0 140 140"><Spray /></symbol>
    </defs>
  </svg>
}

export const motifs: Motif[] = ['flower', 'fish', 'flower', 'bird', 'flower', 'fish-r', 'flower', 'bird-r']

export function Stamp({ motif }: { motif: Motif }) {
  const flip = motif.endsWith('-r')
  return <svg className="pc-stamp" viewBox="0 0 112 72" aria-hidden="true" focusable="false">
    <use href={'#pc-' + motif.replace('-r', '')} transform={flip ? 'matrix(-1 0 0 1 112 0)' : undefined} />
  </svg>
}

// A row of stamps, each with its own puff of chalk dust. --d is the moment a
// stamp lands, so callers can match the roller or a scroll reveal.
export function ChalkRow({ count, shift = 0, delay }: { count: number; shift?: number; delay: (i: number) => number }) {
  return <span className="pc-row" aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <span className="pc-tile" key={i} style={{ '--d': delay(i).toFixed(2) + 's' } as CSSProperties}>
      <Stamp motif={motifs[(i + shift) % motifs.length]} />
      <span className="pc-puff"><i /><i /><i /><i /></span>
    </span>)}
  </span>
}

// ---------------------------------------------------------------- gara
// Gara embroidery: satin-stitched peonies on silk. Each petal is filled, then
// crossed with fine thread lines that follow its length.

function petal(len: number, w: number) {
  return `M0 0C${f(-w)} ${f(-len * .3)} ${f(-w)} ${f(-len * .85)} ${f(-w * .45)} ${f(-len)}Q0 ${f(-len * .86)} ${f(w * .45)} ${f(-len)}C${f(w)} ${f(-len * .85)} ${f(w)} ${f(-len * .3)} 0 0Z`
}
function threads(len: number, w: number) {
  return `M0 ${f(-len * .2)}L${f(-w * .4)} ${f(-len * .86)}M0 ${f(-len * .2)}L0 ${f(-len * .9)}M0 ${f(-len * .2)}L${f(w * .4)} ${f(-len * .86)}`
}
function Bloom({ x, y, r, turn = 0 }: { x: number; y: number; r: number; turn?: number }) {
  const outer = Array.from({ length: 7 }, (_, i) => turn + i * (360 / 7))
  const inner = Array.from({ length: 5 }, (_, i) => turn + 18 + i * 72)
  return <g transform={`translate(${x} ${y})`}>
    {outer.map(a => <g key={'o' + a} transform={`rotate(${f(a)})`}><path style={st.silk1} d={petal(r, r * .5)} /><path style={st.thread} d={threads(r, r * .5)} /></g>)}
    {inner.map(a => <g key={'i' + a} transform={`rotate(${f(a)})`}><path style={st.silk2} d={petal(r * .62, r * .36)} /><path style={st.thread} d={threads(r * .62, r * .36)} /></g>)}
    <circle style={st.knot} r={f(r * .2)} />
    {[0, 72, 144, 216, 288].map(a => <circle key={a} style={st.knot2} cx={f(Math.cos(a * Math.PI / 180) * r * .1)} cy={f(Math.sin(a * Math.PI / 180) * r * .1)} r={f(r * .045)} />)}
  </g>
}
function Leaf({ x, y, a, l }: { x: number; y: number; a: number; l: number }) {
  const w = l * .32
  return <g transform={`translate(${x} ${y}) rotate(${a})`}>
    <path style={st.leaf} d={`M0 0C${f(w)} ${f(-l * .3)} ${f(w * .6)} ${f(-l * .8)} 0 ${f(-l)}C${f(-w * .6)} ${f(-l * .8)} ${f(-w)} ${f(-l * .3)} 0 0Z`} />
    <path style={st.thread} d={`M0 0L0 ${f(-l * .92)}M0 ${f(-l * .3)}L${f(w * .55)} ${f(-l * .55)}M0 ${f(-l * .5)}L${f(-w * .5)} ${f(-l * .72)}`} />
  </g>
}
// Half a corner spray, along the top edge; mirrored across the diagonal.
function Arm() {
  return <g>
    <path style={st.stem} d="M4 4C40 9 78 5 124 12M60 8C66 16 76 18 86 16" />
    <Leaf x={36} y={8} a={64} l={20} /><Leaf x={70} y={8} a={116} l={18} />
    <Leaf x={92} y={10} a={70} l={16} /><Leaf x={84} y={16} a={150} l={14} />
    <Bloom x={118} y={12} r={10} turn={10} />
    {[[104, 22], [52, 20], [130, 26]].map(([x, y]) => <circle key={x} style={st.knot2} cx={x} cy={y} r="1.8" />)}
  </g>
}
function Spray() {
  return <>
    <Arm /><g transform="matrix(0 1 1 0 0 0)"><Arm /></g>
    <path style={st.stem} d="M4 4C22 18 34 30 44 44" />
    <Leaf x={30} y={30} a={-90} l={18} /><Leaf x={30} y={30} a={180} l={18} />
    <Bloom x={50} y={50} r={24} turn={-8} />
  </>
}

// Sprays sit in the corners of a card; is-tl, is-tr, is-br, is-bl.
export function Corners({ all }: { all?: boolean }) {
  const at = all ? ['tl', 'tr', 'br', 'bl'] : ['tl', 'br']
  return <span className="pc-corners" aria-hidden="true">
    {at.map(c => <svg key={c} className={'pc-spray is-' + c} viewBox="0 0 140 140" focusable="false"><use href="#pc-spray" /></svg>)}
  </span>
}

// A band of gara embroidery on dark silk: a running vine of small blooms.
export function GaraBand({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'pc-band ' + (className ?? '')} width="100%" height="34" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} x="50%" width="76" height="34" patternUnits="userSpaceOnUse">
        <path style={st.stem} d="M0 17C19 5 19 5 38 17S57 29 76 17" />
        <Leaf x={28} y={11} a={70} l={10} /><Leaf x={50} y={22} a={-110} l={10} />
        <Leaf x={66} y={21} a={60} l={9} /><Leaf x={10} y={12} a={-70} l={9} />
        <Bloom x={19} y={9} r={7} /><Bloom x={57} y={25} r={7} turn={20} />
      </pattern>
    </defs>
    <rect className="pc-silk-ground" width="100%" height="34" />
    <rect width="100%" height="34" fill={`url(#${id})`} />
    <rect className="pc-zari" width="100%" height="1.6" y="2" /><rect className="pc-zari" width="100%" height="1.6" y="30.4" />
  </svg>
}

// ---------------------------------------------------------------- toran
// Glass beads strung in a diamond band, with a strand under each scallop
// ending in a fish or a leaf.
const bandBeads = Array.from({ length: 30 }, (_, i) => {
  const col = i % 10, row = Math.floor(i / 10)
  return { x: 4 + col * 8, y: 11 + row * 7.5, c: (Math.abs((col % 5) - 2) + Math.abs(row - 1)) % 3 }
})
const vee = [[-8, 34], [0, 34], [8, 34], [-4, 40.5], [4, 40.5], [0, 47]]
export function Toran({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'pc-toran ' + (className ?? '')} width="100%" height="128" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} x="50%" width="80" height="128" patternUnits="userSpaceOnUse">
        <rect className="pc-cord" width="80" height="5" />
        {bandBeads.map((b, i) => <circle key={i} className={'pc-bead is-' + b.c} cx={b.x} cy={b.y} r="3.4" />)}
        {[20, 60].map((x, k) => <g key={x}>
          {vee.map(([dx, y], i) => <circle key={i} className={'pc-bead is-' + ((i + k) % 3)} cx={x + dx} cy={y} r="3" />)}
          <path className="pc-cord is-thread" d={`M${x} 50V${k ? 86 : 104}`} />
          {Array.from({ length: k ? 5 : 7 }, (_, i) => <circle key={i} className={'pc-bead is-' + (i % 2 ? 1 : 2 - k)} cx={x} cy={55 + i * 7} r={i % 2 ? 1.9 : 2.6} />)}
          {k
            ? <path className="pc-drop is-leaf" d={`M${x} 88C${x + 6} 94 ${x + 6} 102 ${x} 108C${x - 6} 102 ${x - 6} 94 ${x} 88Z`} />
            : <g className="pc-drop">
                <path d={`M${x} 104C${x + 6} 108 ${x + 6} 116 ${x} 122C${x - 6} 116 ${x - 6} 108 ${x} 104Z`} />
                <path d={`M${x} 121L${x + 5} 127L${x - 5} 127Z`} />
              </g>}
        </g>)}
      </pattern>
    </defs>
    <rect width="100%" height="128" fill={`url(#${id})`} />
  </svg>
}

// ---------------------------------------------------------------- doorway
const spokes = Array.from({ length: 7 }, (_, i) => Math.PI - ((i + 1) / 8) * Math.PI)
export function Fanlight({ className }: { className?: string }) {
  return <svg className={'pc-fan ' + (className ?? '')} viewBox="0 0 200 74" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path className="pc-glass" d="M4 74A96 62 0 0 1 196 74Z" />
    {spokes.map((a, i) => <path key={i} className="pc-muntin" d={`M100 74L${f(100 + Math.cos(a) * 96)} ${f(74 - Math.sin(a) * 62)}`} />)}
    <path className="pc-glass is-inner" d="M72 74A28 18 0 0 1 128 74Z" />
    <path className="pc-muntin is-arc" d="M4 74A96 62 0 0 1 196 74M72 74A28 18 0 0 1 128 74M44 74A56 36 0 0 1 156 74" />
  </svg>
}

// A gara panel hung on the wall beside the door: embroidered silk in a frame.
export function Hanging({ className }: { className?: string }) {
  return <span className={'pc-hanging ' + (className ?? '')} aria-hidden="true">
    <Corners all />
    <svg className="pc-hanging-bloom" viewBox="-40 -40 80 80" focusable="false">
      <Leaf x={0} y={0} a={-130} l={30} /><Leaf x={0} y={0} a={130} l={30} /><Leaf x={0} y={0} a={0} l={34} /><Leaf x={0} y={0} a={180} l={34} />
      <Bloom x={0} y={0} r={22} />
    </svg>
  </span>
}

// A small doorway, for the venue cards.
export function DoorIcon() {
  return <svg className="pc-door-icon" viewBox="0 0 64 76" aria-hidden="true" focusable="false">
    <path className="pc-glass" d="M14 30A18 14 0 0 1 50 30Z" />
    <path className="pc-door-leaf" d="M15 32H31V66H15ZM33 32H49V66H33Z" />
    <path className="pc-muntin" d="M10 68V30A22 18 0 0 1 54 30V68M14 30H50M32 30L32 16M24 30L19 21M40 30L45 21M18 38H28V48H18ZM36 38H46V48H36ZM18 52H28V62H18ZM36 52H46V62H36Z" />
    <path className="pc-step-art" d="M4 68H60V74H4Z" />
  </svg>
}

// ---------------------------------------------------------------- roller
// A tin stencil roller: the drum's pin-holes scroll as it rolls.
const holes = Array.from({ length: 6 }, (_, k) => [
  [18 + k * 36, 79], ...Array.from({ length: 8 }, (_, i) => [f(18 + k * 36 + Math.cos(i * Math.PI / 4) * 8), f(79 + Math.sin(i * Math.PI / 4) * 8)]),
]).flat()
export function Roller() {
  const id = useId().replace(/:/g, '')
  return <svg className="pc-roller-art" viewBox="0 0 150 104" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + 'm'} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f4f1ec" /><stop offset=".35" stopColor="#cfcac2" /><stop offset=".75" stopColor="#9c968d" /><stop offset="1" stopColor="#7d776e" />
      </linearGradient>
      <clipPath id={id + 'c'}><rect x="22" y="62" width="106" height="34" rx="5" /></clipPath>
    </defs>
    <path className="pc-wire" d="M18 79V60L75 32M132 79V60L75 32" />
    <rect className="pc-grip" x="68" y="2" width="14" height="34" rx="7" />
    <rect x="22" y="62" width="106" height="34" rx="5" fill={`url(#${id}m)`} />
    <g clipPath={`url(#${id}c)`}><g className="pc-holes">{holes.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 9 ? 1.5 : 2.1} />)}</g></g>
    <ellipse className="pc-cap" cx="22" cy="79" rx="4.5" ry="17" /><ellipse className="pc-cap" cx="128" cy="79" rx="4.5" ry="17" />
    <circle className="pc-axle" cx="18" cy="79" r="3.4" /><circle className="pc-axle" cx="132" cy="79" r="3.4" />
    <ellipse className="pc-dust" cx="75" cy="98" rx="50" ry="4" />
  </svg>
}
