// Warli Circle artwork. Everything is drawn in code as white rice-paste
// line painting on a mud wall: people are two triangles meeting at the waist,
// with a round head and stick limbs; the sun is a ringed disc, huts are a
// triangle on a square, trees are a trunk with fanned leaves. All colour
// comes from CSS (.wc-fill and .wc-line), so the palettes repaint it.
import type { CSSProperties, ReactNode } from 'react'
import type { EventIcon, InvitationSymbol } from '../../model'

type Pt = [number, number]
type Arm = 'link' | 'up' | 'down' | 'hip' | 'reach' | 'carry' | 'drum' | 'hold'
type Legs = 'stand' | 'dance' | 'walk' | 'sit'
export type Pose = { arms?: [Arm, Arm]; legs?: Legs; bun?: boolean; turban?: boolean }

const n = (v: number) => Math.round(v * 100) / 100
const poly = (points: Pt[]) => 'M' + points.map(([x, y]) => n(x) + ' ' + n(y)).join('L')
const circle = (cx: number, cy: number, r: number) => `M${n(cx - r)} ${n(cy)}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0Z`

// Arm and leg shapes, drawn for the right side (d = 1) and mirrored for the left.
const arms: Record<Arm, (d: number) => Pt[]> = {
  link: d => [[d * 5.4, -11.4], [d * 9.4, -14.6], [d * 12.2, -10.6]],
  up: d => [[d * 5.4, -11.4], [d * 9.2, -15.4], [d * 10.4, -21.8]],
  down: d => [[d * 5.4, -11.4], [d * 8.2, -6], [d * 9.6, -1]],
  hip: d => [[d * 5.4, -11.4], [d * 10, -6.6], [d * 3.4, -3]],
  reach: d => [[d * 5.4, -11.4], [d * 10.4, -10], [d * 15.4, -11.6]],
  carry: d => [[d * 5.4, -11.4], [d * 8.4, -17.6], [d * 3, -22.4]],
  drum: d => [[d * 5.4, -11.4], [d * 8.6, -6.4], [d * 9.2, -3.2]],
  hold: d => [[d * 5.4, -11.4], [d * 9.6, -8.2], [d * 13.4, -6.4]],
}
const legs: Record<Legs, (d: number) => Pt[]> = {
  stand: d => [[d * 4.6, 9], [d * 5.6, 15], [d * 6.4, 20.4], [d * 9, 20.4]],
  dance: d => [[d * 4.6, 9], [d * 10, 13.4], [d * 8, 20.4], [d * 10.6, 20.4]],
  walk: d => d > 0 ? [[4.6, 9], [9.4, 14], [12.2, 19.6], [14.6, 19.2]] : [[-4.6, 9], [-4.4, 14.6], [-6.4, 20.4], [-3.8, 20.4]],
  sit: d => [[d * 4.6, 9], [d * 11, 9.6], [d * 4.4, 11.4]],
}

// One person at the origin (the waist), 40 units from head to toe.
export function Person({ pose = {}, children }: { pose?: Pose; children?: ReactNode }) {
  const [left, right] = pose.arms ?? ['link', 'link']
  const legShape = legs[pose.legs ?? 'stand']
  const line = [poly(arms[left](-1)), poly(arms[right](1)), poly(legShape(-1)), poly(legShape(1)), 'M0 -11.4V-13.4',
    pose.turban ? 'M-3.6 -18.4Q0 -22.6 3.6 -18.4M2.6 -20.6l2.2 -3' : ''].join('')
  return <>
    <path d={'M-5.6 -11.6H5.6L0 0ZM0 0L4.8 9H-4.8Z' + circle(0, -16.6, 3.3) + (pose.bun ? circle(-3.9, -18.6, 1.7) : '')} className="wc-fill" />
    <path d={line} className="wc-line" />
    {children}
  </>
}

// A person placed in a scene.
function P({ x, y, s = 1, flip, pose, children }: { x: number; y: number; s?: number; flip?: boolean; pose?: Pose; children?: ReactNode }) {
  return <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}><Person pose={pose}>{children}</Person></g>
}

// ---------------- Spiral dance ----------------

export type Dancer = { x: number; y: number; angle: number; i: number; bun: boolean; step: boolean }

// People placed along an inward spiral, heads facing out, each hand meeting
// the neighbour's hand. `spacing` is the distance between waists.
export function spiral(r0: number, r1: number, turns: number, scale: number): Dancer[] {
  const spacing = 24.4 * scale
  const total = Math.PI * 2 * turns
  const out: Dancer[] = []
  for (let t = 0, i = 0; t <= total; i++) {
    const r = r0 - (r0 - r1) * (t / total)
    const angle = t - Math.PI / 2
    out.push({ x: n(200 + r * Math.cos(angle)), y: n(200 + r * Math.sin(angle)), angle: n(angle * 180 / Math.PI + 90), i, bun: i % 2 === 1, step: i % 3 === 0 })
    t += spacing / r
  }
  return out
}

// `waiting` dancers are already in place before the rest join.
export function DanceRing({ dancers, scale, className, center, waiting = 0 }: { dancers: Dancer[]; scale: number; className?: string; center?: ReactNode; waiting?: number }) {
  return <svg className={'wc-ring ' + (className ?? '')} viewBox="0 0 400 400" aria-hidden="true" focusable="false">
    <path d={circle(200, 200, 196)} className="wc-dots is-ring" />
    <g className="wc-spin">
      {dancers.map(dancer => <g key={dancer.i} transform={`translate(${dancer.x} ${dancer.y}) rotate(${dancer.angle}) scale(${scale})`}>
        <g className={'wc-pop' + (dancer.i < waiting ? ' is-here' : '')} style={{ '--i': dancer.i - waiting } as CSSProperties}>
          <g className="wc-hop" style={{ '--j': dancer.i % 6 } as CSSProperties}>
            <Person pose={{ arms: ['link', 'link'], legs: dancer.step ? 'walk' : 'dance', bun: dancer.bun }} />
          </g>
        </g>
      </g>)}
    </g>
    {center}
  </svg>
}

// The musician at the centre of the circle, playing a long gourd horn.
export function Musician() {
  return <g className="wc-musician" transform="translate(200 214) scale(2.35)">
    <Person pose={{ arms: ['reach', 'hold'], legs: 'dance', turban: true }} />
    <path d="M2.6 -15.6L15 -8.6L21.4 -6" className="wc-line" />
    <path d="M21 -10.2L27.8 -4.2L23.4 -.4Z" className="wc-fill" />
    <path d={circle(13.6, -7.2, 2.2)} className="wc-fill" />
  </g>
}

// ---------------- Small motifs ----------------

export function Sun({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  const rays = Array.from({ length: 12 }, (_, k) => {
    const a = (k / 12) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    return `M${n(x + c * (r + 2.6))} ${n(y + s * (r + 2.6))}L${n(x + c * (r + 6))} ${n(y + s * (r + 6))}`
  }).join('')
  return <g><path d={circle(x, y, r)} className="wc-line" /><path d={circle(x, y, r * .55)} className="wc-fill" /><path d={rays} className="wc-line" /></g>
}
export function Moon({ x, y, r = 8 }: { x: number; y: number; r?: number }) {
  return <path d={`M${x} ${y - r}a${r} ${r} 0 1 0 ${n(r * .1)} ${2 * r}a${n(r * .75)} ${n(r * .9)} 0 1 1 ${n(-r * .1)} ${-2 * r}Z`} className="wc-fill" />
}
function Hut({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-15 -14L0 -30L15 -14ZM-11 -14V0H11V-14M-3 0V-8H3V0" className="wc-line" />
    <path d="M-10 -17L-4 -23M-6 -15L2 -24M0 -15L6 -21M5 -15L9 -19" className="wc-line is-fine" />
  </g>
}
function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const leaves = [[-8, -26], [8, -26], [-12, -18], [12, -18], [-6, -34], [6, -34], [0, -40], [-13, -30], [13, -30]]
  return <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 0V-38M0 -12L-11 -19M0 -12L11 -19M0 -22L-12 -30M0 -22L12 -30M0 -30L-6 -35M0 -30L6 -35" className="wc-line" />
    <path d={leaves.map(([lx, ly]) => `M${lx} ${ly}l-2.4 -3.2l2.4 -3.2l2.4 3.2Z`).join('')} className="wc-fill" />
  </g>
}
function Pot({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-2.6 -8H2.6V-6.2C6.4 -5 7.4 -1.6 5.6 1C4 3 -4 3 -5.6 1C-7.4 -1.6 -6.4 -5 -2.6 -6.2Z" className="wc-fill" />
  </g>
}
function Fire({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-10 0H10L7 4H-7Z" className="wc-fill" />
    <path d="M-7 0L-4 -9L-1 0ZM-2 0L1 -14L4 0ZM3 0L6 -8L8 0Z" className="wc-fill" />
    <path d="M-12 7l3 -3M12 7l-3 -3M0 7V4" className="wc-line is-fine" />
  </g>
}
function Ground({ y = 92 }: { y?: number }) {
  return <path d={`M6 ${y}Q40 ${y - 3} 80 ${y}T154 ${y}`} className="wc-line is-fine" />
}
function Dots({ points }: { points: Pt[] }) {
  return <path d={points.map(([x, y]) => circle(x, y, 1.2)).join('')} className="wc-fill" />
}

// ---------------- One little scene per kind of function ----------------

type Scene = Exclude<EventIcon, ''>
const scenes: Record<Scene, () => ReactNode> = {
  haldi: () => <>
    <P x={80} y={70} pose={{ arms: ['hip', 'hip'], legs: 'sit', bun: true }} />
    <P x={50} y={68} pose={{ arms: ['carry', 'down'], legs: 'walk' }}><Pot x={3} y={-25} s={.9} /></P>
    <P x={110} y={68} flip pose={{ arms: ['carry', 'down'], legs: 'walk', bun: true }}><Pot x={3} y={-25} s={.9} /></P>
    <Dots points={[[66, 50], [94, 50], [70, 44], [90, 44], [80, 40]]} />
    <Tree x={140} y={90} s={.8} />
  </>,
  mehendi: () => <>
    <P x={62} y={70} pose={{ arms: ['down', 'reach'], legs: 'sit', bun: true }} />
    <P x={98} y={70} flip pose={{ arms: ['down', 'reach'], legs: 'sit', bun: true }} />
    <path d="M80 84V44M80 76l-7 -6M80 68l7 -6M80 60l-6 -6M80 52l5 -5" className="wc-line" />
    <path d="M73 70l-4 -1l1 -4ZM87 62l4 -1l-1 -4ZM74 54l-4 -1l1 -4ZM85 47l4 -1l-1 -4ZM80 44l-2 -4l2 -3l2 3Z" className="wc-fill" />
    <Tree x={24} y={90} s={.75} /><Tree x={138} y={90} s={.75} />
  </>,
  sangeet: () => <>
    <P x={80} y={68} pose={{ arms: ['drum', 'drum'], legs: 'dance' }}>
      <path d="M-9 -6H9V2H-9ZM-9 -2H9" className="wc-line" /><path d="M-11 -7V3M11 -7V3" className="wc-line" />
    </P>
    <P x={42} y={68} pose={{ arms: ['up', 'link'], legs: 'dance', bun: true }} />
    <P x={118} y={68} flip pose={{ arms: ['up', 'link'], legs: 'dance', bun: true }} />
    <P x={18} y={70} s={.8} pose={{ arms: ['link', 'up'], legs: 'walk' }} />
    <P x={142} y={70} s={.8} flip pose={{ arms: ['link', 'up'], legs: 'walk' }} />
  </>,
  baraat: () => <>
    <g transform="translate(86 70)">
      <path d="M-17 -6Q0 -10 14 -7L12 4Q0 7 -15 4Z" className="wc-fill" />
      <path d="M11 -6L19 -19L23 -21M-16 -4Q-25 -3 -23 9M-12 4L-15 12L-12 20M-7 5L-5 13L-8 20M6 5L9 13L7 20M11 4L15 12L13 20" className="wc-line" />
      <path d="M18 -21L27 -23L31 -15L28 -14L24 -17L19 -17ZM20 -22l1 -4l2 3.4Z" className="wc-fill" />
      <path d={circle(14, -14, .9) + circle(16, -17, .9)} className="wc-fill" />
      <g transform="translate(-1 -18) scale(.8)"><Person pose={{ arms: ['hold', 'down'], legs: 'sit', turban: true }} /></g>
    </g>
    <P x={50} y={70} pose={{ arms: ['up', 'down'], legs: 'walk' }}>
      <path d="M10.4 -21.8V-34M-2 -32Q10.4 -42 22.8 -32Z" className="wc-line" />
      <path d="M-2 -32Q10.4 -42 22.8 -32Z" className="wc-fill" />
    </P>
    <P x={130} y={70} flip pose={{ arms: ['drum', 'drum'], legs: 'walk' }}><path d="M-8 -6H8V2H-8Z" className="wc-line" /></P>
  </>,
  pheras: () => <>
    <Fire x={80} y={78} s={1.2} />
    <P x={46} y={68} pose={{ arms: ['down', 'hold'], legs: 'walk', turban: true }} />
    <P x={114} y={68} flip pose={{ arms: ['down', 'hold'], legs: 'walk', bun: true }} />
    <path d="M59.4 61.6Q80 54 100.6 61.6" className="wc-line" />
    <path d={circle(80, 72, 30)} className="wc-dots" />
  </>,
  varmala: () => <>
    <P x={56} y={68} pose={{ arms: ['down', 'reach'], legs: 'stand', turban: true }} />
    <P x={104} y={68} flip pose={{ arms: ['down', 'reach'], legs: 'stand', bun: true }} />
    <path d={Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (k / 8); return circle(n(80 - Math.cos(a) * 9), n(56 + Math.sin(a) * 8), 1.5) }).join('')} className="wc-fill" />
    <Sun x={80} y={22} r={6} />
  </>,
  vidaai: () => <>
    <path d="M24 46H136" className="wc-line" />
    <path d="M66 48H94V64H66ZM62 48L80 36L98 48" className="wc-line" />
    <path d="M74 64V54H86V64" className="wc-fill" />
    <P x={34} y={68} pose={{ arms: ['carry', 'down'], legs: 'walk' }} />
    <P x={126} y={68} pose={{ arms: ['carry', 'down'], legs: 'walk' }} />
  </>,
  reception: () => <>
    <Tree x={80} y={90} s={1.3} />
    <P x={34} y={68} pose={{ arms: ['up', 'link'], legs: 'dance', bun: true }} />
    <P x={58} y={68} pose={{ arms: ['link', 'link'], legs: 'walk' }} />
    <P x={102} y={68} flip pose={{ arms: ['link', 'link'], legs: 'walk', bun: true }} />
    <P x={126} y={68} flip pose={{ arms: ['up', 'link'], legs: 'dance' }} />
  </>,
  rings: () => <>
    <P x={68} y={68} pose={{ arms: ['down', 'link'], legs: 'stand', turban: true }} />
    <P x={92} y={68} flip pose={{ arms: ['down', 'link'], legs: 'stand', bun: true }} />
    <Tree x={30} y={90} s={.9} /><Hut x={130} y={90} s={.9} />
  </>,
  dinner: () => <>
    <Pot x={80} y={74} s={1.6} />
    <path d="M78 58q-3 -5 0 -9t0 -9M84 58q-3 -5 0 -9" className="wc-line is-fine" />
    <P x={50} y={70} pose={{ arms: ['down', 'reach'], legs: 'sit' }} />
    <P x={110} y={70} flip pose={{ arms: ['down', 'reach'], legs: 'sit', bun: true }} />
    <P x={26} y={70} s={.85} pose={{ arms: ['hip', 'reach'], legs: 'sit', bun: true }} />
    <P x={134} y={70} s={.85} flip pose={{ arms: ['hip', 'reach'], legs: 'sit' }} />
  </>,
  diya: () => <>
    <path d="M70 76H90L86 82H74Z" className="wc-fill" />
    <path d="M80 74C76 70 77 64 80 60C83 64 84 70 80 74Z" className="wc-fill" />
    <path d="M80 54V50M72 58l-3 -3M88 58l3 -3" className="wc-line is-fine" />
    <P x={46} y={70} pose={{ arms: ['up', 'up'], legs: 'sit', bun: true }} />
    <P x={114} y={70} flip pose={{ arms: ['up', 'up'], legs: 'sit' }} />
  </>,
  kalash: () => <>
    <g transform="translate(80 80) scale(1.9)"><Pot x={0} y={0} /></g>
    <path d="M74 64l-8 -6l8 1ZM86 64l8 -6l-8 1ZM80 63l-3 -8l3 2l3 -2Z" className="wc-fill" />
    <P x={44} y={68} pose={{ arms: ['up', 'link'], legs: 'dance' }} />
    <P x={116} y={68} flip pose={{ arms: ['up', 'link'], legs: 'dance', bun: true }} />
  </>,
}

export function SceneArt({ icon, night }: { icon: Scene; night: boolean }) {
  return <svg className="wc-scene" viewBox="0 0 160 100" aria-hidden="true" focusable="false">
    {night ? <Moon x={140} y={18} r={7} /> : <Sun x={22} y={20} r={6} />}
    {(scenes[icon] ?? scenes.kalash)()}
    <Ground />
  </svg>
}

// ---------------- Village pictures for the hero, venue and closing ----------------

export function Village({ className }: { className?: string }) {
  return <svg className={'wc-village ' + (className ?? '')} viewBox="0 0 320 110" aria-hidden="true" focusable="false">
    <Sun x={262} y={24} r={10} />
    <Hut x={52} y={98} s={1.1} /><Hut x={96} y={98} s={.9} /><Tree x={20} y={100} s={1} />
    <Tree x={136} y={100} s={1.2} /><Hut x={226} y={98} s={1.15} /><Tree x={290} y={100} s={.95} />
    <P x={170} y={78} pose={{ arms: ['carry', 'down'], legs: 'walk', bun: true }}><Pot x={3} y={-25} s={.9} /></P>
    <P x={192} y={78} s={.85} pose={{ arms: ['down', 'down'], legs: 'walk' }} />
    <path d="M4 100Q80 96 160 100T316 100" className="wc-line is-fine" />
    <path d="M200 30l5 3l5 -3M214 22l4 2.4l4 -2.4M186 24l4 2.4l4 -2.4" className="wc-line is-fine" />
  </svg>
}

// Section dividers: tiles that repeat across the full width.
export type Frieze = 'chain' | 'teeth' | 'village' | 'birds'
export function Defs() {
  return <svg className="wc-defs" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="wc-chain" width="24.4" height="48" patternUnits="userSpaceOnUse">
        <g transform="translate(12.2 24)"><Person pose={{ arms: ['link', 'link'], legs: 'dance' }} /></g>
      </pattern>
      <pattern id="wc-chain-b" width="48.8" height="48" patternUnits="userSpaceOnUse">
        <g transform="translate(12.2 24)"><Person pose={{ arms: ['link', 'link'], legs: 'walk', bun: true }} /></g>
        <g transform="translate(36.6 24)"><Person pose={{ arms: ['link', 'link'], legs: 'dance' }} /></g>
      </pattern>
      <pattern id="wc-teeth" width="18" height="48" patternUnits="userSpaceOnUse">
        <path d="M0 14L9 4L18 14ZM0 34L9 44L18 34Z" className="wc-fill" />
        <path d="M0 24H18" className="wc-line is-fine" />
        <path d={circle(9, 24, 1.6)} className="wc-fill" />
      </pattern>
      <pattern id="wc-village" width="150" height="48" patternUnits="userSpaceOnUse">
        <Hut x={22} y={46} s={.8} /><Tree x={56} y={46} s={.82} />
        <g transform="translate(86 26) scale(.8)"><Person pose={{ arms: ['carry', 'down'], legs: 'walk', bun: true }} /><Pot x={3} y={-25} s={.9} /></g>
        <Tree x={118} y={46} s={.7} />
        <path d="M0 46.4H150" className="wc-line is-fine" />
      </pattern>
      <pattern id="wc-birds" width="64" height="48" patternUnits="userSpaceOnUse">
        <path d="M6 16l5 3.4l5 -3.4M30 10l4 2.6l4 -2.6M46 22l5 3.4l5 -3.4" className="wc-line" />
        <path d="M10 46V30M10 34l-4 -5M10 38l4 -5M10 42l-4 -5M40 46V32M40 36l4 -5M40 40l-4 -5" className="wc-line is-fine" />
        <path d="M10 30l-1.6 -3l1.6 -3l1.6 3ZM40 32l-1.6 -3l1.6 -3l1.6 3Z" className="wc-fill" />
      </pattern>
    </defs>
  </svg>
}

export function FriezeBand({ kind }: { kind: Frieze }) {
  const id = kind === 'chain' ? 'wc-chain-b' : 'wc-' + kind
  return <div className="wc-frieze" data-kind={kind} data-reveal aria-hidden="true">
    <svg viewBox="0 0 1000 48" preserveAspectRatio="xMinYMid slice" focusable="false">
      <rect className="wc-frieze-fill" x="-48.8" y="0" width="1100" height="48" fill={`url(#${id})`} />
    </svg>
  </div>
}

// ---------------- People for the couple, blessing symbols ----------------

export function Portrait({ bride }: { bride: boolean }) {
  return <svg className="wc-portrait" viewBox="0 0 80 72" aria-hidden="true" focusable="false">
    <path d={circle(40, 40, 30)} className="wc-dots" />
    <g transform="translate(40 42) scale(1.25)">
      <Person pose={bride ? { arms: ['up', 'hip'], legs: 'dance', bun: true } : { arms: ['hip', 'up'], legs: 'dance', turban: true }} />
    </g>
  </svg>
}

export function SymbolMark({ symbol }: { symbol: InvitationSymbol }) {
  if (symbol === 'om') return <span className="wc-glyph" lang="sa">ॐ</span>
  if (symbol === 'shri') return <span className="wc-glyph is-shri" lang="sa">श्री</span>
  if (symbol === 'swastik') return <svg className="wc-glyph-art" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M20 20V6H32M20 20H34V32M20 20V34H8M20 20H6V8" className="wc-line" />
    <path d={circle(13, 13, 2.2) + circle(27, 13, 2.2) + circle(27, 27, 2.2) + circle(13, 27, 2.2)} className="wc-fill" />
  </svg>
  return <svg className="wc-glyph-art" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M14 14L6 8L14 9ZM26 14L34 8L26 9ZM20 13L17 5L20 7L23 5Z" className="wc-fill" />
    <path d="M15 14H25V17H15ZM15 17C7 23 10 35 20 35C30 35 33 23 25 17Z" className="wc-fill" />
  </svg>
}
