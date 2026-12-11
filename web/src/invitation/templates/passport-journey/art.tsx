// Wedding Passport artwork: guilloche rosettes, a foil crest for the cover,
// stamp pictograms, a little plane and a barcode. All drawn from geometry and
// coloured with currentColor, so every palette shares one set of art.
import type { ReactNode } from 'react'
import type { EventIcon, InvitationSymbol } from '../../model'

const f = (n: number) => +n.toFixed(1)
const line = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const

// Interlaced wave-rings, the fine security pattern printed on passport pages.
function rosettePath(radius: number, depth: number, lobes: number, strands: number) {
  const parts: string[] = []
  const steps = lobes * 12
  for (let s = 0; s < strands; s++) {
    const phase = (s / strands) * Math.PI * 2
    let d = ''
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2
      const r = radius + depth * Math.sin(lobes * t + phase)
      d += (i ? 'L' : 'M') + f(r * Math.cos(t)) + ' ' + f(r * Math.sin(t))
    }
    parts.push(d + 'Z')
  }
  return parts.join('')
}
const rosettes = {
  outer: rosettePath(82, 9, 16, 7),
  inner: rosettePath(52, 7, 12, 6),
  core: rosettePath(25, 5, 8, 5),
}

export function Rosette({ className }: { className?: string }) {
  return <svg className={'pp-rosette ' + (className ?? '')} viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth=".55"><path d={rosettes.outer} /><path d={rosettes.inner} /><path d={rosettes.core} /></g>
    <circle cx="0" cy="0" r="97" {...line} strokeWidth=".5" strokeDasharray="1 2.4" />
  </svg>
}

// The foil crest on the cover: a laurel wreath around a medallion, a plane
// over the top and three small stars.
const leaves = (() => {
  const items: string[] = []
  for (let i = 0; i < 9; i++) {
    const deg = 122 + i * 14, a = deg * Math.PI / 180
    const x = f(46 * Math.cos(a)), y = f(6 + 46 * Math.sin(a)), r = deg + 18, size = 8.6 - i * .35
    items.push(`<ellipse cx="${x}" cy="${y}" rx="${f(size * .42)}" ry="${f(size)}" transform="rotate(${f(r)} ${x} ${y})"/>`)
    items.push(`<ellipse cx="${-x}" cy="${y}" rx="${f(size * .42)}" ry="${f(size)}" transform="rotate(${f(-r)} ${-x} ${y})"/>`)
  }
  return items.join('')
})()

export function Crest({ className }: { className?: string }) {
  return <svg className={'pp-crest ' + (className ?? '')} viewBox="-60 -66 120 124" aria-hidden="true" focusable="false">
    <g fill="currentColor" dangerouslySetInnerHTML={{ __html: leaves }} />
    <g {...line} strokeWidth="1.4">
      <circle cx="0" cy="6" r="33" />
      <circle cx="0" cy="6" r="29" strokeWidth=".7" strokeDasharray="1.5 2.2" />
      <path d="M-14 50Q0 42 14 50" />
    </g>
    <g fill="currentColor">
      <path d="M-22 -48l1.4 3 3.2.4-2.3 2.2.6 3.2-2.9-1.5-2.9 1.5.6-3.2-2.3-2.2 3.2-.4z" />
      <path d="M22 -48l1.4 3 3.2.4-2.3 2.2.6 3.2-2.9-1.5-2.9 1.5.6-3.2-2.3-2.2 3.2-.4z" />
      <g transform="translate(-9 -60) scale(.75)"><path d={plane} /></g>
    </g>
  </svg>
}

const plane = 'M12 1.5c.9 0 1.4 1 1.4 2.2v5.4l8.1 4.8v2.2l-8.1-2.5v4.6l2.4 1.8v1.7L12 20.8l-3.8.9V20l2.4-1.8v-4.6l-8.1 2.5v-2.2l8.1-4.8V3.7c0-1.2.5-2.2 1.4-2.2z'

export function Plane({ className }: { className?: string }) {
  return <svg className={'pp-plane ' + (className ?? '')} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d={plane} /></svg>
}

// A dotted arc between two pages, with the plane flying along it.
export function FlightArc({ flip }: { flip?: boolean }) {
  return <svg className={'pp-flight' + (flip ? ' is-flip' : '')} viewBox="0 0 320 70" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <path d="M20 62C90 62 110 10 170 10S260 40 300 20" {...line} strokeWidth="1.6" strokeDasharray="1 7" />
    <circle cx="20" cy="62" r="3.4" fill="currentColor" />
    <circle cx="20" cy="62" r="7" {...line} strokeWidth="1" />
    <g transform="translate(300 20) rotate(118) translate(-12 -12)"><path fill="currentColor" d={plane} /></g>
  </svg>
}

// Pictograms carved into the rubber stamps, one per kind of function.
function Glyph({ icon }: { icon: Exclude<EventIcon, ''> }) {
  switch (icon) {
    case 'diya': return <><path d="M16 4c3 3.6 3 7 0 9.5-3-2.5-3-5.9 0-9.5Z" /><path d="M5 17c2 5 6 7 11 7s9-2 11-7Z" /><path d="M27 17l2.5-2M12 27h8" /></>
    case 'kalash': return <><path d="M10 12h12M11 12c-4 3-5 6-4 9 1.5 4 5 6 9 6s7.5-2 9-6c1-3 0-6-4-9" /><path d="M13 12V9h6v3" /><path d="M16 9c0-3-3-5-6-5 1 3 3 5 6 5Zm0 0c0-3 3-5 6-5-1 3-3 5-6 5Z" /><path d="M10 19h12" /></>
    case 'haldi': return <><path d="M4 15h24c-1 7-6 11-12 11S5 22 4 15Z" /><path d="M8 15c1-3 4-4 8-4s7 1 8 4" /><path d="M23 4c2 2 2 4 0 6-2-2-2-4 0-6Z" /><path d="M11 20h10" /></>
    case 'mehendi': return <><path d="M11 28v-5l-4-6c-1-2 1-3 2-2l3 3V6c0-1.5 2.5-1.5 2.5 0v8V4.5c0-1.5 2.5-1.5 2.5 0V14V6c0-1.5 2.5-1.5 2.5 0v9-5c0-1.5 2.5-1.5 2.5 0v9c0 4-2 6-3 9" /><circle cx="17" cy="20" r="2" /><path d="M17 16v1.2M17 22.8V24M13.3 20h1.2M19.5 20h1.2" /></>
    case 'sangeet': return <><path d="M5 12c0-2 4.5-3.5 11-3.5S27 10 27 12v9c0 2-4.5 3.5-11 3.5S5 23 5 21Z" /><path d="M5 12c0 2 4.5 3.5 11 3.5S27 14 27 12M9 15l3 9M16 15.5v9M23 15l-3 9" /><path d="M25 3v4" /><circle cx="23.6" cy="7.4" r="1.4" /></>
    case 'baraat': return <><path d="M4 13C6 7 10.5 4 16 4s10 3 12 9Z" /><path d="M4 13l3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3" /><path d="M16 4V2M16 13v16M12 29h8" /></>
    case 'varmala': return <><path d="M5 5c0 9 3 15 7 18M27 5c0 9-3 15-7 18" /><circle cx="16" cy="25" r="3.5" /><circle cx="6" cy="10" r="1.4" /><circle cx="7.6" cy="16" r="1.4" /><circle cx="26" cy="10" r="1.4" /><circle cx="24.4" cy="16" r="1.4" /></>
    case 'pheras': return <><path d="M16 4c3.5 4 3.5 8 0 11-3.5-3-3.5-7 0-11Z" /><path d="M12.5 9c-2 2-2 4 0 6M19.5 9c2 2 2 4 0 6" /><path d="M8 17h16l-2 5H10ZM6 22h20v4H6Z" /></>
    case 'vidaai': return <><path d="M7 13c2-5 5.5-7 9-7s7 2 9 7Z" /><path d="M9 13h14v10H9Z" /><path d="M3 17h26M14 13v10M18 13v10M16 6V3" /><path d="M10 23l-1 4M22 23l1 4" /></>
    case 'reception': return <><path d="M5 6h9c0 5-2 7.5-4.5 7.5S5 11 5 6ZM9.5 13.5V25M6 25h7" /><path d="M18 6h9c0 5-2 7.5-4.5 7.5S18 11 18 6ZM22.5 13.5V25M19 25h7" /><path d="M14 2.5l2 2 2-2" /></>
    case 'rings': return <><circle cx="12" cy="19" r="7" /><circle cx="20" cy="19" r="7" /><path d="M14 6l2-3 2 3-2 2.4Z" /></>
    case 'dinner': return <><path d="M5 22a11 11 0 0 1 22 0Z" /><path d="M3 22h26M16 11V9M14 9h4M9 26h14" /></>
  }
}

export function StampGlyph({ icon, className }: { icon: Exclude<EventIcon, ''>; className?: string }) {
  return <svg className={'pp-glyph ' + (className ?? '')} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <g {...line} strokeWidth="1.7"><Glyph icon={icon} /></g>
  </svg>
}

// The family's chosen symbols, pressed like round embossed seals.
export function SymbolSeal({ symbol, large }: { symbol: InvitationSymbol; large?: boolean }) {
  const label = { om: 'Om', shri: 'Shri', swastik: 'Swastik', kalash: 'Kalash' }[symbol]
  let face: ReactNode
  if (symbol === 'om') face = <span className="pp-seal-glyph" lang="sa" aria-hidden="true">ॐ</span>
  else if (symbol === 'shri') face = <span className="pp-seal-glyph is-shri" lang="sa" aria-hidden="true">श्री</span>
  else if (symbol === 'swastik') face = <svg className="pp-seal-svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <path {...line} strokeWidth="2.2" strokeLinecap="square" d="M16 16V7h7M16 16h9v7M16 16v9H9M16 16H7V9" />
    <g fill="currentColor"><circle cx="11" cy="11" r="1.3" /><circle cx="21" cy="11" r="1.3" /><circle cx="21" cy="21" r="1.3" /><circle cx="11" cy="21" r="1.3" /></g>
  </svg>
  else face = <svg className="pp-seal-svg" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g {...line} strokeWidth="1.7"><Glyph icon="kalash" /></g></svg>
  return <span className={'pp-seal' + (large ? ' is-large' : '')} role="img" aria-label={label}>
    <svg className="pp-seal-ring" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">
      <circle r="47" {...line} strokeWidth="2.2" />
      <circle r="41" {...line} strokeWidth=".9" strokeDasharray="2 3" />
    </svg>
    {face}
  </span>
}

// Bars generated from a string, so each wedding gets its own pattern.
export function Barcode({ seed, className }: { seed: string; className?: string }) {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619)
  const bars: ReactNode[] = []
  let x = 0
  for (let i = 0; x < 150; i++) {
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
    const width = 1 + ((hash >>> 3) & 3) * .8, gap = 1 + ((hash >>> 7) & 1) * 1.4
    bars.push(<rect key={i} x={f(x)} y="0" width={f(width)} height="40" />)
    x += width + gap
  }
  return <svg className={'pp-barcode ' + (className ?? '')} viewBox="0 0 152 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <g fill="currentColor">{bars}</g>
  </svg>
}
