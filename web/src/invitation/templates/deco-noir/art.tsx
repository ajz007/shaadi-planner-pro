// Deco Noir artwork: sunbursts, fans, stepped corners, brass door inlay and a
// set of geometric function marks. Everything is drawn in fine single-weight
// lines and takes its colour from currentColor or the template's tokens.
import type { ReactNode } from 'react'
import type { EventIcon, InvitationSymbol } from '../../model'

const f = (n: number) => +n.toFixed(2)
const polar = (r: number, deg: number): [number, number] => [f(r * Math.cos(deg * Math.PI / 180)), f(r * Math.sin(deg * Math.PI / 180))]
const line = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'square', strokeLinejoin: 'miter' } as const

// Thin wedges radiating from the centre, alternating long and short.
const rays = (() => {
  const parts: string[] = []
  for (let i = 0; i < 64; i++) {
    const angle = i * 360 / 64, half = i % 2 ? .9 : 1.6, outer = i % 2 ? 78 : 100, inner = i % 2 ? 22 : 14
    const [x1, y1] = polar(inner, angle - half * .4), [x2, y2] = polar(outer, angle - half), [x3, y3] = polar(outer, angle + half), [x4, y4] = polar(inner, angle + half * .4)
    parts.push(`M${x1} ${y1}L${x2} ${y2}L${x3} ${y3}L${x4} ${y4}Z`)
  }
  return parts.join('')
})()

export function Sunburst({ className }: { className?: string }) {
  return <svg className={'dn-sunburst ' + (className ?? '')} viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
    <path d={rays} fill="currentColor" />
    <circle r="11" fill="none" stroke="currentColor" strokeWidth=".6" />
    <circle r="8" fill="none" stroke="currentColor" strokeWidth=".4" />
  </svg>
}

// A half-circle fan with ribs and concentric arcs, opening upward.
const fanRibs = Array.from({ length: 13 }, (_, i) => {
  const [x1, y1] = polar(14, 180 + i * 15), [x2, y2] = polar(58, 180 + i * 15)
  return `M${f(60 + x1)} ${f(62 + y1)}L${f(60 + x2)} ${f(62 + y2)}`
}).join('')
export function Fan({ className }: { className?: string }) {
  return <svg className={'dn-fan ' + (className ?? '')} viewBox="0 0 120 64" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth="1">
      <path d="M2 62A58 58 0 0 1 118 62M16 62A44 44 0 0 1 104 62M30 62A30 30 0 0 1 90 62M46 62A14 14 0 0 1 74 62M0 62.5H120" />
      <path d={fanRibs} strokeWidth=".7" />
    </g>
  </svg>
}

export function Corner({ className }: { className?: string }) {
  return <svg className={'dn-corner ' + (className ?? '')} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth="1"><path d="M1 34V9H5V5H9V1H34" /><path d="M7 24V13H10V10H13V7H24" /></g>
    <path d="M17 13l4 4-4 4-4-4Z" fill="currentColor" />
  </svg>
}

// A gold rule: stepped ends and a lozenge in the middle.
export function Rule({ className }: { className?: string }) {
  return <svg className={'dn-rule ' + (className ?? '')} viewBox="0 0 240 16" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth="1">
      <path d="M0 8H96M2 11H90M0 5H84M144 8H240M150 11H238M156 5H240" />
      <path d="M120 1l7 7-7 7-7-7Z" />
    </g>
    <path d="M120 4.5l3.5 3.5-3.5 3.5-3.5-3.5Z M104 8l3-3 3 3-3 3Z M130 8l3-3 3 3-3 3Z" fill="currentColor" />
  </svg>
}

// A stepped skyline used as the foot of the hero and the closing.
export function Ziggurat({ className }: { className?: string }) {
  return <svg className={'dn-zig ' + (className ?? '')} viewBox="0 0 300 40" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth="1">
      <path d="M0 39H96V33H112V27H128V21H172V27H188V33H204V39H300" />
      <path d="M150 21V4M138 21A12 12 0 0 1 162 21" />
      <path d="M140 14L150 4L160 14" strokeWidth=".7" />
    </g>
  </svg>
}

// Brass door inlay for the left door; the right door is the same art mirrored
// in CSS. The inner edge carries half of the central sunburst.
const doorRays = Array.from({ length: 19 }, (_, i) => {
  const angle = 90 + i * 10, [x1, y1] = polar(44, angle), [x2, y2] = polar(i % 2 ? 120 : 150, angle)
  return `M${f(200 + x1)} ${f(300 + y1)}L${f(200 + x2)} ${f(300 + y2)}`
}).join('')
const chevrons = Array.from({ length: 6 }, (_, i) => `M34 ${52 + i * 20}L188 ${92 + i * 20}`).join('')
const flutes = Array.from({ length: 12 }, (_, i) => `M${40 + i * 13} 470V556`).join('')
export function DoorInlay() {
  return <svg className="dn-door-art" viewBox="0 0 200 600" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
    <g {...line} stroke="var(--dn-inlay)" strokeWidth="2">
      <rect x="10" y="10" width="200" height="580" />
      <path d="M22 590V22H210" />
      <path d="M22 208H210M22 214H210M22 386H210M22 392H210" strokeWidth="1.4" />
      <path d={chevrons} strokeWidth="1.6" />
      <path d={doorRays} strokeWidth="1.5" />
      <path d="M200 264A36 36 0 0 0 200 336M200 236A64 64 0 0 0 200 364" strokeWidth="1.4" />
      <path d="M34 456H90V446H130V436H210" strokeWidth="1.6" />
      <path d={flutes} strokeWidth="1.4" />
      <path d="M34 566H210" strokeWidth="1.4" />
    </g>
  </svg>
}

// A deco facade with a stepped tower, drawn above the venue.
export function Facade({ className }: { className?: string }) {
  return <svg className={'dn-facade ' + (className ?? '')} viewBox="0 0 220 120" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth="1">
      <path d="M2 119H218" />
      <path d="M78 119V44H86V34H94V22H126V34H134V44H142V119" />
      <path d="M110 22V4M104 10H116" />
      <path d="M96 119V54M110 119V50M124 119V54" strokeWidth=".7" />
      <path d="M24 119V72H78M196 119V72H142" />
      <path d="M32 119V82M44 119V82M56 119V82M68 119V82M152 119V82M164 119V82M176 119V82M188 119V82" strokeWidth=".6" />
      <path d="M94 34A16 16 0 0 1 126 34" strokeWidth=".7" />
      <path d="M102 104H118V119H102Z" />
    </g>
  </svg>
}

const octagon = 'M15 1H33L47 15V33L33 47H15L1 33V15Z'
function Badge({ className, label, children }: { className?: string; label?: string; children: ReactNode }) {
  return <span className={'dn-badge ' + (className ?? '')} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d={octagon} {...line} strokeWidth="1" />
      <path d="M16 4H32L44 16V32L32 44H16L4 32V16Z" {...line} strokeWidth=".5" />
    </svg>
    {children}
  </span>
}

export function SymbolBadge({ symbol, large }: { symbol: InvitationSymbol; large?: boolean }) {
  const label = { om: 'Om', shri: 'Shri', swastik: 'Swastik', kalash: 'Kalash' }[symbol]
  return <Badge className={'dn-symbol' + (large ? ' is-large' : '')} label={label}>
    {symbol === 'om' && <span className="dn-glyph" lang="sa" aria-hidden="true">ॐ</span>}
    {symbol === 'shri' && <span className="dn-glyph is-shri" lang="sa" aria-hidden="true">श्री</span>}
    {symbol === 'swastik' && <svg className="dn-glyph-svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path {...line} strokeWidth="2" d="M16 16V7h7M16 16h9v7M16 16v9H9M16 16H7V9" />
      <g fill="currentColor"><circle cx="11" cy="11" r="1.2" /><circle cx="21" cy="11" r="1.2" /><circle cx="21" cy="21" r="1.2" /><circle cx="11" cy="21" r="1.2" /></g>
    </svg>}
    {symbol === 'kalash' && <svg className="dn-glyph-svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g {...line} strokeWidth="1.5"><Kalash /></g></svg>}
  </Badge>
}

function Kalash() {
  return <><circle cx="16" cy="7" r="3" /><path d="M13 10L8 8M19 10L24 8M11 12H21M12 12V14H20V12M12 14C6 17 7 26 11 28H21C25 26 26 17 20 14M8.5 20H23.5" /></>
}

function Glyph({ icon }: { icon: Exclude<EventIcon, ''> }) {
  switch (icon) {
    case 'diya': return <><path d="M16 5C19 9 19 12 16 15C13 12 13 9 16 5Z" /><path d="M4 17H28L24 23H8Z" /><path d="M12 23L11 27H21L20 23" /></>
    case 'kalash': return <Kalash />
    case 'haldi': return <><path d="M4 16H28C27 23 22 27 16 27S5 23 4 16Z" /><path d="M9 16C11 11 21 11 23 16" /><path d="M22 9L27 4M24 4H27V7" /><path d="M10 21H22" /></>
    case 'mehendi': return <><path d="M21 4L28 11L14 25L7 27L9 20Z" /><path d="M9 20L14 25M23 6L26 9" /><path d="M5 9L7 7L9 9L7 11Z M5 15L6.5 13.5L8 15L6.5 16.5Z" /></>
    case 'sangeet': return <><path d="M5 10H27V24H5Z" /><path d="M5 10L10 24L16 10L22 24L27 10" /><path d="M3 12V22M29 12V22" /></>
    case 'baraat': return <><path d="M4 14L16 5L28 14Z" /><path d="M4 14L8 17L12 14L16 17L20 14L24 17L28 14" /><path d="M16 14V28M11 28H21M16 5V2" /></>
    case 'varmala': return <><path d="M7 4L16 26L25 4" /><path d="M16 22L19 26L16 30L13 26Z" /><path d="M9 9L11 9M23 9L21 9M11.5 15H13.5M20.5 15H18.5" /></>
    case 'pheras': return <><path d="M16 4C20 9 20 13 16 16C12 13 12 9 16 4Z" /><path d="M10 16H22V20H10ZM7 20H25V24H7ZM4 24H28V28H4Z" /></>
    case 'vidaai': return <><path d="M6 12L16 5L26 12Z" /><path d="M8 12H24V24H8Z" /><path d="M2 16H30M12 12V24M20 12V24M10 24L9 28M22 24L23 28" /></>
    case 'reception': return <><path d="M4 7H15C15 12 12.5 14 9.5 14S4 12 4 7ZM9.5 14V24M6 24H13" /><path d="M17 7H28C28 12 25.5 14 22.5 14S17 12 17 7ZM22.5 14V24M19 24H26" /><path d="M16 2V5M14.5 3.5H17.5" /></>
    case 'rings': return <><circle cx="12" cy="19" r="7" /><circle cx="20" cy="19" r="7" /><path d="M16 4L19 7L16 10L13 7Z" /></>
    case 'dinner': return <><path d="M4 24H28M6 24C6 17 10 12 16 12S26 17 26 24M16 12V9M13 9H19M11 18L14 15" /><path d="M8 28H24" /></>
  }
}

export function EventBadge({ icon }: { icon: Exclude<EventIcon, ''> }) {
  return <Badge className="dn-event-badge">
    <svg className="dn-glyph-svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g {...line} strokeWidth="1.4">{<Glyph icon={icon} />}</g></svg>
  </Badge>
}

// Two coupe glasses for the toast button.
export const Coupes = <svg className="dn-coupes" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
  <g {...line} strokeWidth="1.6"><path d="M3 9H14C14 13 11.5 15 8.5 15S3 13 3 9ZM8.5 15V25M5 25H12" transform="rotate(-12 8.5 17)" />
    <path d="M18 9H29C29 13 26.5 15 23.5 15S18 13 18 9ZM23.5 15V25M20 25H27" transform="rotate(12 23.5 17)" /><path d="M16 2V6M14 4H18" /></g>
</svg>
