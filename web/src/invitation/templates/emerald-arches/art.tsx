// Emerald Arches artwork: pointed arches inside rectangular frames, tessellated
// eight-point stars, and pierced-metal lanterns. Everything is drawn here in
// SVG and coloured from the template's CSS tokens.
import { createContext, useContext } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { InvitationSymbol } from '../../model'

const r1 = (n: number) => Math.round(n * 10) / 10

// Patterns and gradients live once in the template root (so they read that
// root's palette); every drawing finds them through this id prefix.
export const DefsId = createContext('ea')
const useDefs = () => useContext(DefsId)

// Points of an eight-point star made from two overlapping squares.
export function star8(cx: number, cy: number, radius: number) {
  const inner = radius * Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8)
  return Array.from({ length: 16 }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 8, r = i % 2 ? inner : radius
    return r1(cx + Math.cos(angle) * r) + ',' + r1(cy + Math.sin(angle) * r)
  }).join(' ')
}

// One cell of the carved screen: a pointed niche with a pierced star, rows
// offset by half a cell like a woven jali.
const niche = (dx: number, dy: number) =>
  `M${dx + 9} ${dy + 104}V${dy + 50}C${dx + 9} ${dy + 33} ${dx + 20} ${dy + 22} ${dx + 32} ${dy + 9}C${dx + 44} ${dy + 22} ${dx + 55} ${dy + 33} ${dx + 55} ${dy + 50}V${dy + 104}Z`
function LatticeCell({ dx, dy }: { dx: number; dy: number }) {
  return <>
    <path d={niche(dx, dy)} fill="none" stroke="var(--ea-gold)" strokeWidth="1.4" />
    <path d={`M${dx + 14} ${dy + 100}V${dy + 51}C${dx + 14} ${dy + 37} ${dx + 23} ${dy + 28} ${dx + 32} ${dy + 17}C${dx + 41} ${dy + 28} ${dx + 50} ${dy + 37} ${dx + 50} ${dy + 51}V${dy + 100}`}
      fill="none" stroke="var(--ea-gold)" strokeOpacity=".4" strokeWidth=".7" />
    <polygon points={star8(dx + 32, dy + 46, 8)} fill="var(--ea-screen)" stroke="var(--ea-gold)" strokeWidth=".9" />
    <polygon points={star8(dx, dy + 10, 7.5)} fill="var(--ea-screen-star)" stroke="var(--ea-gold)" strokeWidth=".9" />
    <polygon points={star8(dx + 64, dy + 10, 7.5)} fill="var(--ea-screen-star)" stroke="var(--ea-gold)" strokeWidth=".9" />
    <circle cx={dx + 32} cy={dy + 109} r="1.7" fill="var(--ea-gold)" />
  </>
}
function LatticeTile() {
  const cells: [number, number][] = [[0, 0], [-32, 112], [32, 112]]
  return <>
    <path d={'M0 0H64V224H0Z' + cells.map(([dx, dy]) => niche(dx, dy)).join('')} fill="var(--ea-screen)" fillRule="evenodd" />
    {cells.map(([dx, dy]) => <LatticeCell key={dx + ',' + dy} dx={dx} dy={dy} />)}
  </>
}
const lattice = niche(0, 0)
function FriezeTile() {
  return <>
    <path d={'M0 0H64V112H0Z' + lattice} fill="var(--ea-screen)" fillRule="evenodd" />
    <LatticeCell dx={0} dy={0} />
  </>
}

export function Defs({ id }: { id: string }) {
  return <svg className="ea-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id + '-sp'} width="24" height="24" patternUnits="userSpaceOnUse">
        <rect width="24" height="24" fill="var(--ea-spandrel)" />
        <polygon points={star8(12, 12, 8.5)} fill="none" stroke="var(--ea-gold)" strokeOpacity=".55" strokeWidth=".7" />
        <path d="M0 0L5.5 5.5M24 0L18.5 5.5M0 24L5.5 18.5M24 24L18.5 18.5" stroke="var(--ea-gold)" strokeOpacity=".4" strokeWidth=".7" />
        <circle cx="12" cy="12" r="1.5" fill="var(--ea-gold)" fillOpacity=".8" />
      </pattern>
      <pattern id={id + '-bg'} width="72" height="72" patternUnits="userSpaceOnUse">
        <polygon points={star8(36, 36, 22)} fill="none" stroke="var(--ea-pattern)" strokeWidth="1" />
        <polygon points={star8(36, 36, 12)} fill="none" stroke="var(--ea-pattern)" strokeWidth=".8" />
        <path d="M0 0L20.4 20.4M72 0L51.6 20.4M0 72L20.4 51.6M72 72L51.6 51.6M36 0V14M36 72V58M0 36H14M72 36H58" stroke="var(--ea-pattern)" strokeWidth=".8" />
      </pattern>
      <pattern id={id + '-lat'} width="64" height="224" patternUnits="userSpaceOnUse" x="-32"><LatticeTile /></pattern>
      <pattern id={id + '-fr'} width="64" height="112" patternUnits="userSpaceOnUse" patternTransform="scale(.43)"><FriezeTile /></pattern>
      <radialGradient id={id + '-glow'}>
        <stop offset="0" stopColor="var(--ea-glow)" stopOpacity=".95" />
        <stop offset=".45" stopColor="var(--ea-glow-2)" stopOpacity=".35" />
        <stop offset="1" stopColor="var(--ea-glow-2)" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={id + '-brass'} x1="0" x2="1">
        <stop offset="0" stopColor="var(--ea-brass-dark)" /><stop offset=".45" stopColor="var(--ea-brass-light)" />
        <stop offset=".6" stopColor="var(--ea-brass)" /><stop offset="1" stopColor="var(--ea-brass-dark)" />
      </linearGradient>
      <linearGradient id={id + '-gold'} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--ea-gold-light)" /><stop offset=".55" stopColor="var(--ea-gold)" /><stop offset="1" stopColor="var(--ea-gold-deep)" />
      </linearGradient>
      <clipPath id={id + '-clip'} clipPathUnits="objectBoundingBox">
        <path d="M0 1V.4C0 .24 .3 .12 .5 0C.7 .12 1 .24 1 .4V1Z" />
      </clipPath>
    </defs>
  </svg>
}

// Arch shapes share one 400-unit-wide space so the CSS sides line up with
// them at any width: the frame line at 3, the arch at 16 and 24.
export type ArchKind = 'panel' | 'grand' | 'bay'
const shapes: Record<ArchKind, { h: number; spring: number }> = {
  panel: { h: 150, spring: 122 },
  grand: { h: 290, spring: 240 },
  bay: { h: 330, spring: 280 },
}

function curve(x0: number, spring: number, apex: number) {
  const rise = spring - apex, half = 200 - x0
  return [[x0, spring], [x0, spring - rise * .55], [200 - half * .36, apex + rise * .2], [200, apex]] as const
}

function archPath(x0: number, h: number, spring: number, apex: number, close = false) {
  const [, c1, c2] = curve(x0, spring, apex), x1 = 400 - x0
  return `M${x0} ${h}V${spring}C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} 200 ${apex}` +
    `C${r1(400 - c2[0])} ${r1(c2[1])} ${r1(x1)} ${r1(c1[1])} ${x1} ${spring}V${h}` + (close ? 'Z' : '')
}

// A scalloped (cusped) line just inside a grand arch.
function cuspPath(x0: number, spring: number, apex: number, lobes: number) {
  const [p0, p1, p2, p3] = curve(x0, spring, apex)
  const at = (t: number) => {
    const u = 1 - t
    return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k])
  }
  const left = Array.from({ length: lobes + 1 }, (_, i) => at(i / lobes))
  const points = [...left, ...left.slice(0, -1).reverse().map(([x, y]) => [400 - x, y])]
  let d = `M${r1(points[0][0])} ${r1(points[0][1])}`
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i]
    const radius = Math.hypot(bx - ax, by - ay) * .62
    d += `A${r1(radius)} ${r1(radius)} 0 0 1 ${r1(bx)} ${r1(by)}`
  }
  return d
}

function ArchCap({ kind }: { kind: ArchKind }) {
  const id = useDefs()
  const { h, spring } = shapes[kind]
  return <svg className="ea-cap" viewBox={`0 0 400 ${h}`} aria-hidden="true" focusable="false">
    <rect width="400" height={h} fill={`url(#${id}-sp)`} />
    <path d={archPath(16, h, spring, 12, true)} className="ea-cap-fill" />
    <path d={`M3 ${h}V3H397V${h}`} className="ea-line is-frame" />
    <path d={archPath(16, h, spring, 12)} className="ea-line is-arch" />
    <path d={archPath(24, h, spring, 26)} className="ea-line is-inner" />
    {kind === 'grand' && <path d={cuspPath(36, spring - 4, 46, 7)} className="ea-line is-cusp" />}
    <polygon points={star8(200, kind === 'panel' ? 6 : 6, 5)} className="ea-cap-star" />
    {[16, 384].map(x => <circle key={x} cx={x} cy={spring} r="3" className="ea-cap-dot" />)}
  </svg>
}

function Pier({ side }: { side: 'l' | 'r' }) {
  const id = useDefs()
  return <svg className={'ea-pier is-' + side} viewBox="0 0 26 6000" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
    <rect width="16" height="6000" fill={`url(#${id}-sp)`} />
    <path d="M3 0V6000" className="ea-line is-frame" />
    <path d="M16 0V6000" className="ea-line is-arch" />
    <path d="M24 0V6000" className="ea-line is-inner" />
  </svg>
}

function ArchBase() {
  const id = useDefs()
  return <svg className="ea-base" viewBox="0 0 400 18" aria-hidden="true" focusable="false">
    <rect width="400" height="18" fill={`url(#${id}-sp)`} />
    <path d="M3 0V15H397V0" className="ea-line is-frame" />
    <path d="M16 0V4H384V0" className="ea-line is-arch" />
  </svg>
}

// A section framed by a pointed arch in a rectangular frame, with patterned
// spandrels and piers. Children sit inside the arch.
export function Arch({ kind = 'panel', className, children, style, lamp }: { kind?: ArchKind; className?: string; children: ReactNode; style?: CSSProperties; lamp?: 'lit' | 'reveal' }) {
  return <div className={'ea-arch is-' + kind + (className ? ' ' + className : '')} style={style}>
    <ArchCap kind={kind} />
    {lamp && <div className="ea-arch-lamp"><Lanterns count={1} chain={16} lit={lamp === 'lit'} /></div>}
    <div className="ea-arch-body">
      <Pier side="l" /><Pier side="r" />
      <div className="ea-arch-in">{children}</div>
    </div>
    <ArchBase />
  </div>
}

// The opening's carved screen: rows of arched niches, see-through, so the
// lantern's light shows between them.
export function Lattice() {
  const id = useDefs()
  return <svg className="ea-lattice" aria-hidden="true" focusable="false"><rect width="100%" height="100%" fill={`url(#${id}-lat)`} /></svg>
}

export function Backdrop() {
  const id = useDefs()
  return <svg className="ea-backdrop-pattern" aria-hidden="true" focusable="false"><rect width="100%" height="100%" fill={`url(#${id}-bg)`} /></svg>
}

function LampHoles() {
  return <>
    <path d="M25 79V59C25 53 28.5 49.5 32 46C35.5 49.5 39 53 39 59V79Z" />
    <rect x="15" y="50" width="2.6" height="24" rx="1.3" /><rect x="46.4" y="50" width="2.6" height="24" rx="1.3" />
    <circle cx="24" cy="31" r="1.5" /><circle cx="32" cy="27" r="1.7" /><circle cx="40" cy="31" r="1.5" />
    <circle cx="28" cy="35" r="1.2" /><circle cx="36" cy="35" r="1.2" />
    <circle cx="26" cy="90" r="1.1" /><circle cx="32" cy="91" r="1.1" /><circle cx="38" cy="90" r="1.1" />
  </>
}

// A pierced brass lantern, 64 × 108. Lit by the parent's class.
export function LanternArt() {
  const id = useDefs()
  return <svg className="ea-lamp-art" viewBox="0 0 64 108" aria-hidden="true" focusable="false">
    <circle className="ea-lamp-glow" cx="32" cy="62" r="34" fill={`url(#${id}-glow)`} />
    <g fill={`url(#${id}-brass)`} stroke="var(--ea-brass-dark)" strokeWidth=".8" strokeLinejoin="round">
      <circle cx="32" cy="4" r="3" fill="none" stroke="var(--ea-brass)" strokeWidth="1.4" />
      <path d="M32 7V12" fill="none" />
      <circle cx="32" cy="14" r="2.4" />
      <path d="M13 40C13 28 23 21 32 17C41 21 51 28 51 40Z" />
      <rect x="11" y="40" width="42" height="5" rx="1.5" />
      <path d="M13 45H51V82H13Z" />
      <path d="M13 45H20V82H13ZM44 45H51V82H44Z" fill="var(--ea-brass-dark)" fillOpacity=".55" />
      <rect x="11" y="82" width="42" height="5" rx="1.5" />
      <path d="M14 87H50L38 99H26Z" />
      <circle cx="32" cy="101.5" r="2.6" />
    </g>
    <path d="M32 104V108" stroke="var(--ea-brass)" strokeWidth="1.4" />
    <g className="ea-lamp-holes"><LampHoles /></g>
    <g className="ea-lamp-lit"><LampHoles /></g>
    <polygon points={star8(32, 66, 6.5)} fill="none" stroke="var(--ea-brass-dark)" strokeWidth="1.1" />
    <path d="M32 46V79M25 66H39" stroke="var(--ea-brass-dark)" strokeWidth=".9" />
  </svg>
}

// Three (or one) lanterns hanging on chains of different lengths.
export function Lanterns({ count = 3, className, lit, chain = 46 }: { count?: 1 | 3; className?: string; lit?: boolean; chain?: number }) {
  const chains = count === 1 ? [chain] : [28, 56, 28]
  return <div className={'ea-lanterns' + (className ? ' ' + className : '') + (lit ? ' is-in' : '')} data-reveal={lit ? undefined : ''} aria-hidden="true">
    <span className="ea-lanterns-rail" />
    {chains.map((chain, i) => <span key={i} className={'ea-lamp' + (count === 3 && i === 1 ? ' is-main' : '')}
      style={{ '--chain': chain + 'px', '--n': i } as CSSProperties}>
      <span className="ea-chain" /><LanternArt />
    </span>)}
  </div>
}

// An eight-point star tile for icons, numbers and symbols.
export function Star({ className, children }: { className?: string; children?: ReactNode }) {
  return <span className={'ea-star' + (className ? ' ' + className : '')}>
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <polygon points={star8(50, 50, 48)} className="ea-star-outer" />
      <polygon points={star8(50, 50, 41)} className="ea-star-inner" />
      <circle cx="50" cy="50" r="31" className="ea-star-ring" />
    </svg>
    {children && <span className="ea-star-face">{children}</span>}
  </span>
}

// Line, star, line.
export function Rule({ className }: { className?: string }) {
  return <svg className={'ea-rule' + (className ? ' ' + className : '')} viewBox="0 0 220 20" aria-hidden="true" focusable="false">
    <path d="M4 10H86M134 10H216" className="ea-rule-line" />
    <path d="M60 10L70 6L80 10L70 14Z M140 10L150 6L160 10L150 14Z" className="ea-rule-dia" />
    <polygon points={star8(110, 10, 9)} className="ea-rule-star" />
    <polygon points={star8(110, 10, 4)} className="ea-rule-core" />
  </svg>
}

// A row of small arches, used as a frieze at the top and bottom of the page.
export function Frieze({ className }: { className?: string }) {
  const id = useDefs()
  return <svg className={'ea-frieze' + (className ? ' ' + className : '')} aria-hidden="true" focusable="false">
    <rect width="100%" height="100%" fill={`url(#${id}-fr)`} />
  </svg>
}

export function SymbolMark({ symbol }: { symbol: InvitationSymbol }) {
  if (symbol === 'om') return <span className="ea-glyph" lang="sa">ॐ</span>
  if (symbol === 'shri') return <span className="ea-glyph is-shri" lang="sa">श्री</span>
  if (symbol === 'swastik') return <svg className="ea-glyph-art" viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 20V4H33M20 20H36V33M20 20V36H7M20 20H4V7" className="ea-glyph-line" />
    <g className="ea-glyph-fill"><circle cx="11" cy="11" r="2.6" /><circle cx="29" cy="11" r="2.6" /><circle cx="29" cy="29" r="2.6" /><circle cx="11" cy="29" r="2.6" /></g>
  </svg>
  return <svg className="ea-glyph-art" viewBox="0 0 40 40" aria-hidden="true">
    <path d="M13 12C8 8 4 9 2 12C6 13 10 13 13 12ZM27 12C32 8 36 9 38 12C34 13 30 13 27 12Z" className="ea-glyph-leaf" />
    <circle cx="20" cy="6.5" r="4.5" className="ea-glyph-fill" />
    <path d="M13 11H27V15H13Z" className="ea-glyph-fill" />
    <path d="M13 15C5 22 8 35 20 35C32 35 35 22 27 15Z" className="ea-glyph-fill" />
    <path d="M10 23Q20 27 30 23" className="ea-glyph-line" />
  </svg>
}
