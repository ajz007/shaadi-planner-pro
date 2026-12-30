import { useId } from 'react'
import type { CSSProperties } from 'react'
import { EventArt } from '../../art'
import type { InvitationSymbol } from '../../model'

// Neon Sangeet artwork. Every neon shape is drawn three times: the unlit glass
// tube, the coloured glow and a pale hot core, so CSS can light it, flicker it
// or leave it dark with opacity alone.

const shapes: Record<string, string[]> = {
  heart: ['M32 53C15 41 8 31 8 22a11.5 11.5 0 0 1 24-6 11.5 11.5 0 0 1 24 6c0 9-7 19-24 31Z'],
  glasses: [
    'M9.5 12.5l11.6-3.1 2.2 17.2a5.2 5.2 0 0 1-9.9 2.6Z', 'M17.4 30.6l4.2 15.4', 'M15.6 47.8l11.6-3.1',
    'M54.5 12.5l-11.6-3.1-2.2 17.2a5.2 5.2 0 0 0 9.9 2.6Z', 'M46.6 30.6l-4.2 15.4', 'M48.4 47.8l-11.6-3.1',
    'M32 3v6M25.5 6l3 4M38.5 6l-3 4',
  ],
  notes: ['M23 46V17l26-7v29', 'M23 25l26-7', 'M23 46a5.5 4.2 0 1 1-11 0a5.5 4.2 0 1 1 11 0Z', 'M49 39a5.5 4.2 0 1 1-11 0a5.5 4.2 0 1 1 11 0Z'],
  disco: ['M32 3v9', 'M52 33a20 20 0 1 1-40 0a20 20 0 1 1 40 0Z', 'M14 26q18 5 36 0M12 33.5q20 5 40 0M14 41q18 5 36 0', 'M32 13v40M24.5 14.5q-6 18.5 0 37M39.5 14.5q6 18.5 0 37', 'M55 6l1.6 4.4L61 12l-4.4 1.6L55 18l-1.6-4.4L49 12l4.4-1.6Z'],
  mic: ['M24 11a8 8 0 0 1 16 0v14a8 8 0 0 1-16 0Z', 'M17 23a15 15 0 0 0 30 0', 'M32 38v11', 'M23 53h18'],
  star: ['M32 7l5 20 20 5-20 5-5 20-5-20-20-5 20-5Z', 'M52 8v8M48 12h8'],
  arrow: ['M6 32h44', 'M36 17l15 15-15 15'],
  phone: ['M19 9h8l4 10-5.5 3.5a25 25 0 0 0 16 16L45 33l10 4v8a4.5 4.5 0 0 1-4.5 4.5C29 49.5 14.5 35 14.5 13.5A4.5 4.5 0 0 1 19 9Z'],
  ring: ['M46 41a14 14 0 1 1-28 0a14 14 0 1 1 28 0Z', 'M25 19l7-9 7 9-7 8Z', 'M25 19h14'],
  bolt: ['M36 5L15 35h15l-4 24 22-31H33Z'],
}
export type NeonShape = keyof typeof shapes

export function Neon({ shape, className, style }: { shape: NeonShape; className?: string; style?: CSSProperties }) {
  const paths = shapes[shape]
  return <svg className={'ns-neon ' + (className ?? '')} style={style} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <g className="ns-neon-off">{paths.map(d => <path key={d} d={d} />)}</g>
    <g className="ns-neon-glow">{paths.map(d => <path key={d} d={d} />)}</g>
    <g className="ns-neon-core">{paths.map(d => <path key={d} d={d} />)}</g>
  </svg>
}

// The blessing symbols as neon roundels. The glyphs come from content.
export function NeonSymbol({ symbol, large }: { symbol: InvitationSymbol; large?: boolean }) {
  const glyph = symbol === 'om' ? 'ॐ' : symbol === 'shri' ? 'श्री' : ''
  return <span className={'ns-symbol' + (large ? ' is-large' : '')} role="img" aria-label={symbol}>
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle className="ns-symbol-glow" cx="50" cy="50" r="44" /><circle className="ns-symbol-core" cx="50" cy="50" r="44" />
      <circle className="ns-symbol-dash" cx="50" cy="50" r="37" />
      {glyph && <text x="50" y={symbol === 'om' ? 66 : 63} textAnchor="middle" className={'ns-symbol-text' + (symbol === 'shri' ? ' is-shri' : '')}>{glyph}</text>}
      {symbol === 'swastik' && <g className="ns-symbol-mark" transform="translate(30 30)">
        <path d="M20 20V2H34M20 20H38V34M20 20V38H6M20 20H2V6" />
        <circle cx="10" cy="10" r="1.6" /><circle cx="30" cy="10" r="1.6" /><circle cx="30" cy="30" r="1.6" /><circle cx="10" cy="30" r="1.6" />
      </g>}
    </svg>
    {symbol === 'kalash' && <span className="ns-symbol-icon"><EventArt icon="kalash" /></span>}
  </span>
}

// A brick wall, drawn once as a large repeating tile: five tones scattered by
// a small hash so no column lines up, and a thin highlight on each top edge.
const tone = (r: number, c: number) => ((r * 73 + c * 151 + ((r * c) % 7) * 37) % 101) % 5
export function BrickWall() {
  const id = useId()
  const bricks: [number, number, number][] = []
  for (let r = 0; r < 8; r++) for (let c = -1; c < 8; c++) bricks.push([c * 60 + (r % 2 ? 30 : 0), r * 32, tone(r, (c + 8) % 8)])
  return <svg className="ns-bricks" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="480" height="256" patternUnits="userSpaceOnUse">
        <rect width="480" height="256" className="ns-mortar" />
        {bricks.map(([x, y, t]) => <g key={x + '-' + y}>
          <rect x={x + 1} y={y + 1.5} width="58" height="29" rx="2.2" className={'ns-brick is-' + t} />
          <path d={`M${x + 3} ${y + 2.6}H${x + 57}`} className="ns-brick-edge" />
        </g>)}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// A mirror ball on a chain. The facets slide sideways inside the round clip,
// which reads as the ball turning.
export function DiscoBall({ className }: { className?: string }) {
  const id = useId()
  const facets: [number, number, number][] = []
  for (let row = 0; row < 11; row++) for (let col = 0; col < 24; col++) facets.push([col, row, (col * 7 + row * 5) % 4])
  return <svg className={'ns-disco ' + (className ?? '')} viewBox="0 0 120 170" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={id + 'c'}><circle cx="60" cy="112" r="44" /></clipPath>
      <radialGradient id={id + 's'} cx="38%" cy="32%" r="72%">
        <stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset=".45" stopColor="#fff" stopOpacity="0" />
        <stop offset=".85" stopColor="#000" stopOpacity=".45" /><stop offset="1" stopColor="#000" stopOpacity=".75" />
      </radialGradient>
    </defs>
    <path className="ns-disco-chain" d="M60 0V68" />
    <rect className="ns-disco-cap" x="53" y="64" width="14" height="8" rx="2" />
    <g clipPath={`url(#${id}c)`}>
      <rect className="ns-disco-base" x="14" y="66" width="92" height="92" />
      <g className="ns-disco-facets">
        {facets.map(([col, row, tone]) => <rect key={col + '-' + row} x={col * 8 - 16} y={row * 8 + 68} width="7" height="7"
          className={'ns-facet is-' + tone} />)}
      </g>
      <circle cx="60" cy="112" r="44" fill={`url(#${id}s)`} />
    </g>
    <circle className="ns-disco-rim" cx="60" cy="112" r="44" />
  </svg>
}

// Little flecks of light the mirror ball throws on the wall.
export function Specks({ count, className }: { count: number; className?: string }) {
  return <span className={'ns-specks ' + (className ?? '')} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <i key={i} className={'is-' + (i % 3)} style={{
      left: ((i * 37 + 11) % 97) + '%', top: ((i * 53 + 7) % 89) + '%', '--d': ((i * 0.37) % 2.6).toFixed(2) + 's', '--s': (3 + (i % 4) * 1.5) + 'px',
    } as CSSProperties} />)}
  </span>
}

// Dot-matrix digits for the LED countdown board, 5 × 7 dots each.
const glyphs: Record<string, string[]> = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
}
export function Led({ text }: { text: string }) {
  const chars = text.split('')
  const width = chars.length * 6 - 1
  const off: [number, number][] = [], on: [number, number][] = []
  chars.forEach((char, c) => (glyphs[char] ?? glyphs[0]).forEach((row, y) => row.split('').forEach((bit, x) =>
    (bit === '1' ? on : off).push([c * 6 + x + .5, y + .5]))))
  return <svg className="ns-led" viewBox={`0 0 ${width} 7`} style={{ '--cols': width } as CSSProperties} aria-hidden="true" focusable="false">
    <g className="ns-led-off">{off.map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r=".36" />)}</g>
    <g className="ns-led-on">{on.map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r=".38" />)}</g>
  </svg>
}

// Two brass posts and a velvet rope, for the guest list.
export function VelvetRope({ className }: { className?: string }) {
  const post = (x: number) => <g className="ns-post">
    <ellipse cx={x} cy="96" rx="15" ry="4.5" className="ns-post-base" />
    <path d={`M${x - 3} 30H${x + 3}V94H${x - 3}Z`} />
    <circle cx={x} cy="26" r="6.5" />
    <path d={`M${x - 6} 92H${x + 6}`} className="ns-post-ring" />
  </g>
  return <svg className={'ns-rope ' + (className ?? '')} viewBox="0 0 260 104" aria-hidden="true" focusable="false">
    <path className="ns-rope-cord" d="M36 36C80 82 180 82 224 36" />
    <path className="ns-rope-sheen" d="M48 46C92 78 168 78 212 46" />
    {post(30)}{post(230)}
  </svg>
}

// The sign's transformer, its cord and the plug the guest pushes into the wall.
export function PlugAndSocket() {
  return <svg className="ns-plug-art" viewBox="0 0 90 160" aria-hidden="true" focusable="false">
    <g className="ns-plug">
      <path className="ns-cord" d="M45 -6C30 18 62 34 45 64" />
      <rect className="ns-plug-body" x="31" y="62" width="28" height="34" rx="6" />
      <path className="ns-plug-grip" d="M36 72H54M36 78H54M36 84H54" />
      <rect className="ns-prong" x="37" y="96" width="3.4" height="15" rx="1" />
      <rect className="ns-prong" x="49.6" y="96" width="3.4" height="15" rx="1" />
    </g>
    <rect className="ns-box" x="23" y="0" width="44" height="20" rx="3" />
    <circle className="ns-box-led" cx="58" cy="10" r="2.2" />
    <path className="ns-box-vent" d="M29 7H45M29 11H45M29 15H45" />
    <rect className="ns-socket" x="15" y="112" width="60" height="46" rx="8" />
    <rect className="ns-slot" x="37.2" y="124" width="3" height="11" rx="1" />
    <rect className="ns-slot" x="49.8" y="124" width="3" height="11" rx="1" />
    <circle className="ns-socket-screw" cx="45" cy="148" r="2" />
    <g className="ns-spark"><path d="M45 104l3 6 7-2-4 6 6 4-7 1 1 7-6-4-4 6-1-7-7 1 5-5-5-5 7 0Z" /></g>
  </svg>
}

// A wall light switch. The lever flips with transform only.
export function SwitchPlate() {
  return <svg className="ns-switch-art" viewBox="0 0 36 54" aria-hidden="true" focusable="false">
    <rect className="ns-plate" x="1.5" y="1.5" width="33" height="51" rx="6" />
    <circle className="ns-plate-screw" cx="18" cy="7.5" r="1.6" /><circle className="ns-plate-screw" cx="18" cy="46.5" r="1.6" />
    <rect className="ns-plate-slot" x="12" y="15" width="12" height="24" rx="3" />
    <rect className="ns-lever" x="13.5" y="16.5" width="9" height="11" rx="2.4" />
  </svg>
}

// The light-up floor at the foot of the page, drawn in perspective: tiles
// shrink toward the wall and each one pulses on its own beat.
const depths = [3.4, 2.5, 1.9, 1.45, 1.12, .88]
const floorY = (z: number) => +(200 * (1 / z - 1 / depths[0]) / (1 / depths[depths.length - 1] - 1 / depths[0])).toFixed(1)
const floorX = (u: number, z: number) => +(600 + u * 120 / z).toFixed(1)
export function DanceFloor() {
  const tiles: { points: string; tone: number; delay: string }[] = []
  for (let j = 0; j < depths.length - 1; j++) for (let u = -20; u < 20; u++) {
    const [a, b] = [depths[j], depths[j + 1]]
    tiles.push({
      points: `${floorX(u, a)},${floorY(a)} ${floorX(u + 1, a)},${floorY(a)} ${floorX(u + 1, b)},${floorY(b)} ${floorX(u, b)},${floorY(b)}`,
      tone: (u + 20 + j * 2) % 3, delay: ((((u + 20) * 7 + j * 5) % 13) * .23).toFixed(2) + 's',
    })
  }
  return <div className="ns-floor" aria-hidden="true">
    <svg viewBox="0 0 1200 200" preserveAspectRatio="xMidYMin slice" focusable="false">
      <rect width="1200" height="200" className="ns-floor-ground" />
      {tiles.map(tile => <polygon key={tile.points} points={tile.points} className={'ns-tile is-' + tile.tone} style={{ '--d': tile.delay } as CSSProperties} />)}
    </svg>
  </div>
}
