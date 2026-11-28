// Artwork for Bandhani & Mirrors, drawn fresh in code: tie-dye dot fields,
// wavy leheriya stripes, mirror-work (abhla) roundels, dandiya sticks and
// garba-night bunting. Colours come from CSS classes so palettes can swap them.
import { useId } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { InvitationSymbol } from '../../model'

const f = (n: number) => Math.round(n * 100) / 100
const at = (r: number, deg: number): [number, number] => {
  const a = (deg - 90) * Math.PI / 180
  return [f(Math.cos(a) * r), f(Math.sin(a) * r)]
}
const useUid = () => useId().replace(/:/g, '')

// Four tied dots in a diamond and one on its own: a chaubandi tile.
const tile: [number, number][] = [[4, 1.6], [6.4, 4], [4, 6.4], [1.6, 4], [12, 12]]
function DotPattern({ id, kind }: { id: string; kind: 'f' | 'b' }) {
  return <pattern id={id} width="16" height="16" patternUnits="userSpaceOnUse">
    <rect width="16" height="16" className={'bm-' + kind + '-ground'} />
    {tile.map(([x, y], i) => <g key={i}>
      <circle cx={x} cy={y} r="1.5" className={'bm-' + kind + '-dot'} />
      <circle cx={x} cy={y} r=".55" className={'bm-' + kind + '-core'} />
    </g>)}
  </pattern>
}

function Silver({ id }: { id: string }) {
  return <radialGradient id={id} cx=".36" cy=".3" r=".85">
    <stop offset="0" stopColor="#ffffff" /><stop offset=".3" stopColor="#e6eaf1" />
    <stop offset=".7" stopColor="#9ea7b6" /><stop offset="1" stopColor="#d9dee6" />
  </radialGradient>
}

// A small mirror sewn on with a buttonhole stitch, for SVG artwork.
function SvgMirror({ x, y, r, fill, k }: { x: number; y: number; r: number; fill: string; k: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <circle r={f(r * 1.42)} className="bm-svg-stitch" style={{ strokeWidth: f(r * .55) }} />
    <circle r={r} fill={fill} className="bm-svg-mirror" />
    <ellipse cx={f(-r * .3)} cy={f(-r * .34)} rx={f(r * .42)} ry={f(r * .2)} transform={`rotate(-35 ${f(-r * .3)} ${f(-r * .34)})`}
      className="bm-svg-glint" style={{ '--k': k } as CSSProperties} />
  </g>
}

// A dotted almond petal pointing outward from the centre.
const petal = (r0: number, r1: number, w: number) => `M0 ${-r0}Q${w} ${-(r0 + r1) / 2} 0 ${-r1}Q${-w} ${-(r0 + r1) / 2} 0 ${-r0}Z`
const diamond = (cx: number, cy: number, h: number) => `M${cx} ${cy - h}L${cx + h} ${cy}L${cx} ${cy + h}L${cx - h} ${cy}Z`

// The square odhni shown in the opening: a dotted field, a bordered edge,
// corner diamonds and a chandrokhani medallion with mirrors around a plain
// face where the names appear. It is four-fold symmetric, so its reverse side
// can be drawn with the same art.
export function ClothArt() {
  const id = useUid()
  const corners: [number, number][] = [[72, 72], [328, 72], [72, 328], [328, 328]]
  return <svg className="bm-cloth-art" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
    <defs><DotPattern id={id + 'f'} kind="f" /><DotPattern id={id + 'b'} kind="b" /><Silver id={id + 's'} /></defs>
    <rect width="400" height="400" fill={`url(#${id}f)`} />
    <path d="M0 0H400V400H0ZM34 34V366H366V34Z" fillRule="evenodd" fill={`url(#${id}b)`} />
    <rect x="34" y="34" width="332" height="332" className="bm-dotline is-gold" />
    <rect x="9" y="9" width="382" height="382" className="bm-dotline is-light" />
    <rect x="44" y="44" width="312" height="312" className="bm-dotline is-light is-fine" />
    {corners.map(([x, y], i) => <g key={i}>
      <path d={diamond(x, y, 24)} className="bm-dotline is-gold" />
      <path d={diamond(x, y, 15)} className="bm-dotline is-light" />
      <SvgMirror x={x} y={y} r={5} fill={`url(#${id}s)`} k={i * 3} />
    </g>)}
    <g transform="translate(200 200)">
      <circle r="156" className="bm-ring-bed" />
      <circle r="152" className="bm-dotline is-gold" />
      <circle r="144" className="bm-dotline is-light is-fine" />
      {Array.from({ length: 8 }, (_, i) => <path key={i} d={petal(110, 140, 13)} transform={`rotate(${i * 45})`} className="bm-dotline is-gold" />)}
      {Array.from({ length: 8 }, (_, i) => <path key={'s' + i} d={petal(116, 132, 5)} transform={`rotate(${i * 45})`} className="bm-dotline is-light is-fine" />)}
      {Array.from({ length: 8 }, (_, i) => { const [x, y] = at(127, i * 45 + 22.5); return <SvgMirror key={'m' + i} x={x} y={y} r={7.5} fill={`url(#${id}s)`} k={i} /> })}
      <circle r="104" className="bm-cloth-face" />
      <circle r="97" className="bm-dotline is-ink" />
      <circle r="91" className="bm-dotline is-ink is-fine" />
    </g>
  </svg>
}

// The hero and closing medallion: rings of tied dots and dotted petals. The
// mirrors that catch the light are HTML, placed by the template on top.
export function MedallionRing({ className }: { className?: string }) {
  return <svg className={'bm-ring ' + (className ?? '')} viewBox="-200 -200 400 400" aria-hidden="true" focusable="false">
    <circle r="199" className="bm-ring-bed" />
    <circle r="194" className="bm-dotline is-light is-fine" />
    <circle r="186" className="bm-dotline is-gold" />
    {Array.from({ length: 12 }, (_, i) => <path key={i} d={petal(126, 176, 17)} transform={`rotate(${i * 30})`} className="bm-dotline is-gold" />)}
    {Array.from({ length: 12 }, (_, i) => <path key={'s' + i} d={petal(136, 164, 7)} transform={`rotate(${i * 30})`} className="bm-dotline is-light is-fine" />)}
    {Array.from({ length: 24 }, (_, i) => { const [x, y] = at(180, i * 15 + 7.5); return <circle key={'d' + i} cx={x} cy={y} r="2.6" className="bm-ring-dot" /> })}
    <circle r="120" className="bm-ring-rim" />
    <circle r="116" className="bm-cloth-face" />
    <circle r="108" className="bm-dotline is-ink" />
    <circle r="102" className="bm-dotline is-ink is-fine" />
  </svg>
}
export const ringMirrors = Array.from({ length: 12 }, (_, i) => at(37.5, i * 30 + 15))

// One mirror that catches a glint as it passes the middle of the screen.
export function Mirror({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={'bm-mirror ' + (className ?? '')} style={style} data-glint aria-hidden="true"><i /></span>
}

// A mirror-work medallion used as a section marker.
export function Abhla({ className }: { className?: string }) {
  return <span className={'bm-abhla ' + (className ?? '')} aria-hidden="true">
    <svg viewBox="-50 -50 100 100" focusable="false">
      {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="0" cy="-38" rx="4.2" ry="8.4" transform={`rotate(${i * 30})`}
        className={i % 2 ? 'bm-thread-b' : 'bm-thread-a'} />)}
      {Array.from({ length: 12 }, (_, i) => { const [x, y] = at(47, i * 30 + 15); return <circle key={'d' + i} cx={x} cy={y} r="2" className="bm-thread-c" /> })}
      <circle r="28.5" className="bm-buttonhole" />
      <circle r="25" className="bm-abhla-bed" />
    </svg>
    <Mirror />
  </span>
}

// A roundel for a function or a blessing symbol: a plain face ringed with
// stitched petals and eight tiny mirrors.
export function Roundel({ children, className }: { children: ReactNode; className?: string }) {
  const id = useUid()
  return <span className={'bm-roundel ' + (className ?? '')}>
    <svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      <defs><Silver id={id} /></defs>
      {Array.from({ length: 8 }, (_, i) => <ellipse key={i} cx="0" cy="-42.5" rx="4.4" ry="6.6" transform={`rotate(${i * 45})`} className="bm-thread-b" />)}
      {Array.from({ length: 8 }, (_, i) => { const [x, y] = at(42.5, i * 45 + 22.5); return <g key={'m' + i}>
        <circle cx={x} cy={y} r="4.6" className="bm-thread-a" /><circle cx={x} cy={y} r="3.1" fill={`url(#${id})`} />
      </g> })}
      <circle r="34.5" className="bm-buttonhole" />
      <circle r="31" className="bm-roundel-face" />
      <circle r="27.5" className="bm-dotline is-ink is-tiny" />
    </svg>
    <span className="bm-roundel-inner">{children}</span>
  </span>
}

// Wavy leheriya stripes, used as ribbons between sections.
export function Leheriya({ className }: { className?: string }) {
  const id = useUid()
  const wave = (y: number) => `M-2 ${y}Q7 ${y - 3.2} 14 ${y}T30 ${y}`
  return <svg className={'bm-leheriya ' + (className ?? '')} aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="28" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(-36)">
        <rect width="28" height="24" className="bm-l-gap" />
        <path d={wave(3)} className="bm-l-1" /><path d={wave(9)} className="bm-l-2" />
        <path d={wave(15)} className="bm-l-3" /><path d={wave(21)} className="bm-l-4" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// A pair of dandiya sticks, crossed.
function Stick({ angle }: { angle: number }) {
  return <g transform={`rotate(${angle})`}>
    <rect x="-50" y="-3.4" width="100" height="6.8" rx="3.4" className="bm-stick" />
    {[-38, -26, -14, 14, 26, 38].map((x, i) => <rect key={x} x={x - 1.8} y="-3.4" width="3.6" height="6.8" className={i % 2 ? 'bm-stick-b' : 'bm-stick-a'} />)}
    {[-32, -20, 20, 32].map(x => <circle key={x} cx={x} cy="0" r="1.5" className="bm-stick-mirror" />)}
    {[-1, 1].map(side => <g key={side} transform={`translate(${side * 52} 0)`}>
      <circle r="3.4" className="bm-stick-b" />
      <path d={side < 0 ? 'M-2 0L-12 -6M-2 0L-13 0M-2 0L-12 6' : 'M2 0L12 -6M2 0L13 0M2 0L12 6'} className="bm-tassel" />
    </g>)}
  </g>
}
export function Dandiya({ className }: { className?: string }) {
  return <svg className={'bm-dandiya ' + (className ?? '')} viewBox="-60 -60 120 120" aria-hidden="true" focusable="false">
    <Stick angle={-45} /><Stick angle={45} />
    <circle r="5" className="bm-stick-knot" />
  </svg>
}

// The thread that ties the folded cloth, with a tassel and a mirror bead.
export function Knot() {
  const id = useUid()
  return <svg className="bm-knot" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs><Silver id={id} /></defs>
    <path d="M50 -4V104M-4 50H104" className="bm-knot-thread" />
    <path d="M50 -4V104M-4 50H104" className="bm-knot-twist" />
    <path d="M50 50C38 36 28 40 31 48C33 54 43 53 50 50C57 53 67 54 69 48C72 40 62 36 50 50Z" className="bm-knot-bow" />
    <path d="M50 52C47 62 44 70 41 78M50 52C53 62 56 70 59 78M50 52V80" className="bm-knot-tail" />
    <path d="M44 78H56L60 92H40Z" className="bm-knot-tassel" />
    <circle cx="50" cy="51" r="7.5" className="bm-svg-stitch" style={{ strokeWidth: 3.4 }} />
    <circle cx="50" cy="51" r="5.4" fill={`url(#${id})`} className="bm-svg-mirror" />
  </svg>
}

// A dotted diamond: corner ornament for the dyed blocks.
export function DotDiamond({ className }: { className?: string }) {
  return <svg className={'bm-diamond ' + (className ?? '')} viewBox="-40 -40 80 80" aria-hidden="true" focusable="false">
    <path d={diamond(0, 0, 36)} className="bm-dotline is-gold" />
    <path d={diamond(0, 0, 25)} className="bm-dotline is-light" />
    <path d={diamond(0, 0, 14)} className="bm-dotline is-gold is-fine" />
    <circle r="4" className="bm-ring-dot" />
  </svg>
}

// Blessing symbols, set into roundels.
export function SymbolMark({ symbol }: { symbol: InvitationSymbol }) {
  if (symbol === 'om') return <span className="bm-glyph" lang="sa">ॐ</span>
  if (symbol === 'shri') return <span className="bm-glyph is-shri" lang="sa">श्री</span>
  if (symbol === 'swastik') return <svg className="bm-glyph-art" viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 20V4H33M20 20H36V33M20 20V36H7M20 20H4V7" className="bm-glyph-line" />
    <g className="bm-glyph-fill"><circle cx="11" cy="11" r="2.6" /><circle cx="29" cy="11" r="2.6" /><circle cx="29" cy="29" r="2.6" /><circle cx="11" cy="29" r="2.6" /></g>
  </svg>
  return <svg className="bm-glyph-art" viewBox="0 0 40 40" aria-hidden="true">
    <path d="M13 12C8 8 4 9 2 12C6 13 10 13 13 12ZM27 12C32 8 36 9 38 12C34 13 30 13 27 12Z" className="bm-glyph-leaf" />
    <circle cx="20" cy="6.5" r="4.5" className="bm-glyph-fill" />
    <path d="M13 11H27V15H13Z" className="bm-glyph-fill" />
    <path d="M13 15C5 22 8 35 20 35C32 35 35 22 27 15Z" className="bm-glyph-fill" />
    <path d="M10 23Q20 27 30 23" className="bm-glyph-line" />
  </svg>
}

// Garba-night bunting: dyed pennants on a sagging string.
export function Bunting({ className, count = 15 }: { className?: string; count?: number }) {
  return <div className={'bm-bunting ' + (className ?? '')} aria-hidden="true">
    <svg className="bm-bunting-string" viewBox="0 0 100 30" preserveAspectRatio="none" focusable="false">
      <path d="M0 4Q50 40 100 4" vectorEffect="non-scaling-stroke" />
    </svg>
    {Array.from({ length: count }, (_, i) => {
      const u = (i + .5) / count
      return <span key={i} className="bm-flag bm-dyed" data-fabric={i % 4} style={{
        left: f(u * 100) + '%', top: f(4 + 72 * u * (1 - u)) + 'px', '--k': i,
      } as CSSProperties}><i /></span>
    })}
  </div>
}
