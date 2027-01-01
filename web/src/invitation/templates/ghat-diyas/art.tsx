// Original artwork for Diyas on the Ghat: clay diyas on leaf boats, stone
// river steps, the far bank at dusk, a lantern boat and marigold petals.
// Everything is drawn in code and coloured by the palette's custom properties.
import { useId } from 'react'
import type { CSSProperties } from 'react'

type Art = { className?: string; style?: CSSProperties }

// A clay diya with its flame, optionally riding a leaf boat with petals.
function Glow({ id }: { id: string }) {
  return <radialGradient id={id}><stop offset="0" stopColor="var(--gd-glow)" stopOpacity=".75" /><stop offset="1" stopColor="var(--gd-glow)" stopOpacity="0" /></radialGradient>
}

export function Diya({ className, style, boat }: Art & { boat?: boolean }) {
  const id = useId()
  return <svg className={'gd-diya ' + (className ?? '')} style={style} viewBox="0 0 80 80" aria-hidden="true" focusable="false">
    <defs><Glow id={id} /></defs>
    <ellipse className="gd-diya-halo" cx="40" cy="34" rx="34" ry="32" fill={`url(#${id})`} />
    {boat && <>
      <path className="gd-leaf" d="M4 52C18 66 62 66 76 52C64 57 16 57 4 52Z" />
      <path className="gd-leaf-vein" d="M10 54.5C28 60 52 60 70 54.5" />
      <circle className="gd-petal-dot" cx="17" cy="55" r="3.2" /><circle className="gd-petal-dot is-b" cx="62" cy="55.5" r="3" />
      <circle className="gd-petal-dot is-b" cx="23" cy="58" r="2.4" /><circle className="gd-petal-dot" cx="56" cy="58.5" r="2.5" />
    </>}
    <path className="gd-clay" d="M20 44H60C58 53 50 57 40 57C30 57 22 53 20 44Z" />
    <path className="gd-clay-lip" d="M18 44C26 41 54 41 62 44C54 46.5 26 46.5 18 44Z" />
    <path className="gd-clay-spout" d="M56 43.5C60 42 64 40.5 67 41C64 43.5 61 45 57 46Z" />
    <g className="gd-flame">
      <path className="gd-flame-outer" d="M40 18C46 27 48 33 44 38.5C42.5 40.5 37.5 40.5 36 38.5C32 33 34 27 40 18Z" />
      <path className="gd-flame-inner" d="M40 28C43 32.5 43.5 35.5 41.6 38C40.8 39 39.2 39 38.4 38C36.5 35.5 37 32.5 40 28Z" />
    </g>
    <path className="gd-wick" d="M40 39.5V43" />
  </svg>
}

export function Petal({ className, style }: Art) {
  return <svg className={className} style={style} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <path d="M10 1C15 5 16 12 10 19C4 12 5 5 10 1Z" /><path d="M10 4V16" className="gd-petal-vein" />
  </svg>
}

// Stone steps stepping down into the water, used as the section divider: a
// flight that widens as it nears the river, with small pavilions on the top
// landing and diyas left burning on the treads.
const tiers = [0, 1, 2, 3, 4]
export function Steps({ flip }: { flip?: boolean }) {
  const lamps = flip ? [[236, 0], [330, 1], [176, 2], [452, 3], [92, 4], [300, 4]] : [[362, 0], [262, 1], [420, 2], [150, 3], [508, 4], [296, 4]]
  return <svg className={'gd-steps' + (flip ? ' is-flip' : '')} viewBox="0 0 600 136" aria-hidden="true" focusable="false">
    <rect className="gd-water-edge" x="0" y="112" width="600" height="24" />
    <path className="gd-ripple" d="M30 120h80M150 126h110M310 119h70M420 127h130M80 132h70M280 133h100" />
    {tiers.map(i => {
      const x = 150 - i * 36, w = 300 + i * 72, y = 22 + i * 18
      return <g key={i}>
        <rect className="gd-riser" x={x} y={y} width={w} height="18" />
        <rect className="gd-tread" x={x} y={y} width={w} height="3.5" />
        {Array.from({ length: 4 + i }, (_, j) => <path key={j} className="gd-joint" d={`M${Math.round(x + (w / (4 + i)) * (j + (i % 2 ? .5 : 1)))} ${y + 4}v14`} />)}
      </g>
    })}
    <g transform={flip ? 'translate(600 0) scale(-1 1)' : undefined}>
      {[160, 404].map(x => <g key={x} className="gd-chhatri">
        <path d={`M${x + 4} 22V9h3v13zM${x + 29} 22V9h3v13zM${x} 10h36V7H${x}zM${x + 3} 7c2-11 28-11 30 0z`} />
        <path d={`M${x + 16.5} -1h3v-3h-3z`} />
      </g>)}
    </g>
    {lamps.map(([x, row], i) => <g key={i} className="gd-step-lamp" style={{ '--i': i } as CSSProperties}>
      <ellipse className="gd-step-glow" cx={x} cy={18 + row * 18} rx="12" ry="10" />
      <path className="gd-step-flame" d={`M${x} ${10 + row * 18}c2.8 3.6 2.8 6.4 0 8.2c-2.8-1.8-2.8-4.6 0-8.2z`} />
      <path className="gd-step-clay" d={`M${x - 5.5} ${19.5 + row * 18}h11c-1 2.6-10 2.6-11 0z`} />
    </g>)}
  </svg>
}

// A leaf boat, crescent-shaped with upturned tips, that carries a function.
export function LeafHull({ className }: Art) {
  return <svg className={className} viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path className="gd-hull-leaf" d="M2 6C36 70 264 70 298 6C252 34 48 34 2 6Z" />
    <path className="gd-hull-vein" d="M14 14C70 52 230 52 286 14" />
  </svg>
}

// The far bank at dusk: tall riverside houses with small domed pavilions,
// lit windows, trees and steps running down to the water.
const houses: [number, number, number, boolean][] = [
  [0, 70, 96, false], [70, 48, 128, true], [118, 80, 84, false], [198, 56, 146, true], [254, 90, 104, false], [344, 40, 160, true],
  [384, 76, 92, false], [460, 62, 136, false], [522, 52, 118, true], [574, 96, 88, false], [670, 44, 150, true], [714, 84, 100, false],
  [798, 58, 130, true], [856, 72, 94, false], [928, 46, 142, true], [974, 88, 108, false], [1062, 60, 124, true], [1122, 78, 90, false],
]
export function FarBank({ className }: Art) {
  return <svg className={'gd-bank ' + (className ?? '')} viewBox="0 0 2400 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <g className="gd-bank-trees">
      <circle cx="40" cy="128" r="30" /><circle cx="300" cy="120" r="34" /><circle cx="330" cy="134" r="26" />
      <circle cx="640" cy="126" r="32" /><circle cx="1040" cy="122" r="30" /><circle cx="1180" cy="130" r="32" />
      <circle cx="1420" cy="124" r="30" /><circle cx="1760" cy="130" r="34" /><circle cx="2110" cy="122" r="32" /><circle cx="2380" cy="128" r="28" />
    </g>
    {[...houses, ...houses.map(([x, w, h, dome]): [number, number, number, boolean] => [x + 1200, w, h, !dome])].map(([x, w, h, dome], i) => <g key={i} className="gd-house">
      <rect x={x} y={200 - h} width={w} height={h} />
      {dome && <path d={`M${x + w / 2 - 14} ${200 - h}v-6h28v6zM${x + w / 2 - 12} ${194 - h}c2-14 22-14 24 0z`} />}
      {Array.from({ length: Math.floor(h / 34) }, (_, r) => Array.from({ length: Math.max(1, Math.floor(w / 26)) }, (_, c) =>
        (r * 3 + c + i) % 4 !== 0 && <rect key={r + '-' + c} className="gd-window" x={x + 8 + c * 24} y={200 - h + 14 + r * 32} width="7" height="11" rx="3.5" />))}
    </g>)}
    <path className="gd-bank-steps" d="M0 200h2400v20H0zM0 196h2400v4H0z" />
  </svg>
}

// A small dome on four pillars that crowns the couple's stone panels.
export function Pavilion({ className }: Art) {
  return <svg className={className} viewBox="0 0 120 64" aria-hidden="true" focusable="false">
    <path className="gd-pav-dome" d="M24 34C26 10 94 10 96 34Z" />
    <path className="gd-pav-finial" d="M58 12V3h4v9zM55 4a5 5 0 0 1 10 0z" />
    <path className="gd-pav-cornice" d="M14 34h92v5H14z" />
    <path className="gd-pav-pillar" d="M22 39h5v25h-5zM45 39h5v25h-5zM70 39h5v25h-5zM93 39h5v25h-5z" />
    <path className="gd-pav-arch" d="M27 64V50a9 9 0 0 1 18 0v14zM50 64V50a10 10 0 0 1 20 0v14zM75 64V50a9 9 0 0 1 18 0v14z" />
  </svg>
}

// A wooden boat with a canopy and a glowing lantern, for the venue.
export function LanternBoat({ className }: Art) {
  const id = useId()
  return <svg className={className} viewBox="0 0 240 140" aria-hidden="true" focusable="false">
    <defs><Glow id={id} /></defs>
    <ellipse className="gd-lb-glow" cx="150" cy="80" rx="56" ry="48" fill={`url(#${id})`} />
    <path className="gd-lb-reflect" d="M40 118h160M62 126h116M86 133h68" />
    <path className="gd-lb-canopy" d="M70 98V60h4v38zM166 98V60h4v38zM60 62C90 44 150 44 180 62Z" />
    <path className="gd-lb-rope" d="M150 56v14" />
    <path className="gd-lb-lantern" d="M144 70h12l3 6-2 14h-14l-2-14z" />
    <path className="gd-lb-light" d="M146 76h8l-1 11h-6z" />
    <path className="gd-lb-hull" d="M14 96C40 100 200 100 228 92C220 108 196 116 120 116C52 116 26 110 14 96Z" />
    <path className="gd-lb-trim" d="M22 100C60 106 184 106 222 98" />
    <path className="gd-lb-oar" d="M44 86L20 124" />
  </svg>
}
