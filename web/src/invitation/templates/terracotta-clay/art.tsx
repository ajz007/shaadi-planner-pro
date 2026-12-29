// Terracotta Horses artwork. Every piece is drawn here from simple geometry
// and coloured through this template's custom properties, so the same clay
// reads as burnt red in one palette and buff sand in the other.
import { useId } from 'react'
import type { ReactNode } from 'react'
import type { EventIcon, InvitationSymbol } from '../../model'

const ring = (count: number, draw: (angle: number, index: number) => ReactNode) =>
  Array.from({ length: count }, (_, index) => draw((360 / count) * index, index))

// The beaded collar and saddle edge, worked out once.
const collar = Array.from({ length: 7 }, (_, i) => {
  const t = i / 6
  return [124 + t * 38, 128 - Math.sin(t * Math.PI) * 6 - t * 4]
})
const saddleBeads = Array.from({ length: 9 }, (_, i) => {
  const t = i / 8
  return [76 + t * 50, 160 + Math.sin(t * Math.PI) * 6]
})

// A village terracotta horse: a tall straight neck, long pricked ears, a
// small head and short sturdy legs, with incised rings and pressed beads.
// It faces right; pass flip to face left.
export function Horse({ flip, className }: { flip?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '')
  const body = `url(#${id}b)`, far = `url(#${id}f)`
  const incised = (d: string) => <><path d={d} className="tc-hl" transform="translate(.9 .9)" /><path d={d} className="tc-cut" /></>
  return <svg className={'tc-horse' + (className ? ' ' + className : '')} viewBox="0 0 200 244" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + 'b'} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--c-horse-hi)" /><stop offset=".55" stopColor="var(--c-horse)" /><stop offset="1" stopColor="var(--c-horse-lo)" />
      </linearGradient>
      <linearGradient id={id + 'f'} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--c-horse)" /><stop offset="1" stopColor="var(--c-horse-lo)" />
      </linearGradient>
    </defs>
    <g transform={flip ? 'translate(200 0) scale(-1 1)' : undefined}>
      <ellipse cx="100" cy="238" rx="78" ry="5" className="tc-shadow" />
      {/* the far legs sit a shade darker, behind the body */}
      <rect x="60" y="164" width="15" height="70" rx="7" fill={far} />
      <rect x="134" y="164" width="15" height="70" rx="7" fill={far} />
      <path d="M46 140C26 134 16 114 24 94C28 84 38 82 42 90" className="tc-tail" />
      <path d="M38 152C38 132 56 124 82 124H132C150 124 162 136 162 152C162 170 150 178 130 178H76C52 178 38 170 38 152Z" fill={body} />
      <rect x="44" y="166" width="16" height="70" rx="8" fill={body} />
      <rect x="116" y="166" width="16" height="70" rx="8" fill={body} />
      <path d="M124 136C120 108 122 80 130 54L162 48C168 78 168 112 160 144Z" fill={body} />
      <path d="M130 58C128 38 140 24 157 24C172 24 181 36 187 54L195 80C197 88 189 94 181 90L163 73C150 73 136 70 130 58Z" fill={body} />
      <path d="M142 32L139 3L155 26Z" fill={body} />
      <path d="M157 26L163 1L170 30Z" fill={body} />
      {/* incised work: neck rings, saddle cloth, hooves */}
      {incised('M128 84Q146 89 165 82M127 98Q146 103 166 96M127 112Q146 117 166 110')}
      {incised('M72 126H130L126 158Q100 166 76 158Z')}
      {incised('M44 224H60M116 224H132M142 34L145 22M162 30L164 14')}
      {incised('M131 58Q148 64 166 56')}
      {saddleBeads.map(([x, y], i) => <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r="2.4" className="tc-bead" />)}
      {collar.map(([x, y], i) => <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r="3.2" className="tc-bead" />)}
      <circle cx="101" cy="141" r="7" className="tc-boss" />
      <circle cx="101" cy="141" r="2.6" className="tc-cut-dot" />
      <circle cx="166" cy="46" r="5.2" className="tc-eye-ring" />
      <circle cx="166" cy="46" r="2.2" className="tc-cut-dot" />
      <circle cx="187" cy="80" r="2" className="tc-cut-dot" />
      <path d="M134 58C148 50 156 38 156 28" className="tc-mane" />
    </g>
  </svg>
}

// A round-bellied clay pot with incised bands, used for the countdown.
export function Pot({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'tc-pot' + (className ? ' ' + className : '')} viewBox="0 0 120 132" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={id} cx="36%" cy="40%" r="70%">
        <stop offset="0" stopColor="var(--c-horse-hi)" /><stop offset=".6" stopColor="var(--c-horse)" /><stop offset="1" stopColor="var(--c-horse-lo)" />
      </radialGradient>
    </defs>
    <ellipse cx="60" cy="127" rx="40" ry="4" className="tc-shadow" />
    <path d="M40 6H80V14C80 19 75 21 74 26C104 33 116 60 112 86C108 110 88 124 60 124C32 124 12 110 8 86C4 60 16 33 46 26C45 21 40 19 40 14Z" fill={`url(#${id})`} />
    <path d="M40 14H80" className="tc-cut" />
    <path d="M22 44Q60 34 98 44M14 98Q60 112 106 98" className="tc-hl" transform="translate(.8 .8)" />
    <path d="M22 44Q60 34 98 44M14 98Q60 112 106 98" className="tc-cut" />
    {ring(10, (_, i) => <circle key={i} cx={(26 + i * 7.6).toFixed(1)} cy={(47 - Math.sin((i / 9) * Math.PI) * 5).toFixed(1)} r="1.8" className="tc-cut-dot" />)}
  </svg>
}

// A pressed relief rosette: eight petals around a raised boss.
export function Rosette({ className }: { className?: string }) {
  return <svg className={'tc-rosette' + (className ? ' ' + className : '')} viewBox="-30 -30 60 60" aria-hidden="true" focusable="false">
    {ring(8, angle => <g key={angle} transform={`rotate(${angle})`}>
      <path d="M0 -6C7 -12 7 -22 0 -27C-7 -22 -7 -12 0 -6Z" className="tc-petal" />
      <path d="M0 -10V-22" className="tc-cut" />
    </g>)}
    <circle r="7" className="tc-boss" />
    <circle r="2.6" className="tc-cut-dot" />
  </svg>
}

// A strip of pressed relief that runs along tile edges: niches and beads.
export function Cornice({ kind = 'niche', className }: { kind?: 'niche' | 'bead' | 'chevron'; className?: string }) {
  const id = useId().replace(/:/g, '')
  const tile = kind === 'niche'
    ? <><path d="M2 22V11C2 5 6 2 12 2C18 2 22 5 22 11V22" className="tc-cut" /><path d="M7 22V13C7 9.5 9 7.5 12 7.5C15 7.5 17 9.5 17 13V22" className="tc-hl" /><circle cx="12" cy="15" r="1.6" className="tc-cut-dot" /></>
    : kind === 'bead'
      ? <><circle cx="6" cy="11" r="3.6" className="tc-bead" /><circle cx="18" cy="11" r="1.6" className="tc-cut-dot" /></>
      : <><path d="M0 18L12 5L24 18" className="tc-cut" /><path d="M0 22L12 9L24 22" className="tc-hl" /></>
  return <svg className={'tc-cornice is-' + kind + (className ? ' ' + className : '')} aria-hidden="true" focusable="false" preserveAspectRatio="none">
    <defs><pattern id={id} width="24" height="22" patternUnits="userSpaceOnUse">{tile}</pattern></defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// The potter's wheel of the opening, side on, with the lump of clay on top.
export function Wheel() {
  const id = useId().replace(/:/g, '')
  return <svg className="tc-wheel" viewBox="0 0 240 210" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + 'c'} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--c-horse-hi)" /><stop offset=".6" stopColor="var(--c-horse)" /><stop offset="1" stopColor="var(--c-horse-lo)" />
      </linearGradient>
      <clipPath id={id + 'r'}><path d="M22 140V152A98 17 0 0 0 218 152V140Z" /></clipPath>
    </defs>
    <path d="M78 156H162L180 204H60Z" className="tc-wheel-base" />
    <path d="M70 204H170" className="tc-cut" />
    <path d="M22 140V152A98 17 0 0 0 218 152V140Z" className="tc-wheel-rim" />
    <g clipPath={`url(#${id}r)`}>
      <g className="tc-spin">{Array.from({ length: 16 }, (_, i) => <path key={i} d={`M${i * 30 - 200} 142V170`} className="tc-spin-mark" />)}</g>
    </g>
    <ellipse cx="120" cy="140" rx="98" ry="17" className="tc-wheel-top" />
    <ellipse cx="120" cy="140" rx="66" ry="10" className="tc-wheel-groove" />
    <g className="tc-lump">
      <path d="M86 142C82 118 96 98 120 98C144 98 158 118 154 142Z" fill={`url(#${id}c)`} />
      <path d="M92 128Q120 122 148 128M96 114Q120 108 144 114" className="tc-throw" />
    </g>
  </svg>
}

// The family's chosen symbols, stamped into round clay seals.
export function Seal({ symbol }: { symbol: InvitationSymbol }) {
  const mark = symbol === 'om' ? <text x="50" y="66" textAnchor="middle" className="tc-glyph">ॐ</text>
    : symbol === 'shri' ? <text x="50" y="62" textAnchor="middle" className="tc-glyph is-shri">श्री</text>
      : symbol === 'swastik' ? <g transform="translate(31 31)" className="tc-seal-line"><path d="M19 19V2H33M19 19H36V33M19 19V36H5M19 19H2V5" /></g>
        : <g className="tc-seal-line is-thin"><circle cx="50" cy="32" r="6" /><path d="M44 41Q34 32 26 37Q35 45 44 42M56 41Q66 32 74 37Q65 45 56 42M39 42H61M44 42V46C29 50 30 76 50 77C70 76 71 50 56 46V42M37 59Q50 64 63 59" /></g>
  return <svg className="tc-seal" viewBox="0 0 100 100" role="img" aria-label={symbol}>
    <circle cx="50" cy="50" r="47" className="tc-seal-rim" />
    <circle cx="50" cy="50" r="38" className="tc-seal-face" />
    {ring(24, angle => <circle key={angle} cx="50" cy="7.5" r="1.7" className="tc-cut-dot" transform={`rotate(${angle} 50 50)`} />)}
    {mark}
  </svg>
}

// Function marks pressed into each frieze tile, one 64 × 64 grid.
function Mark({ icon }: { icon: Exclude<EventIcon, ''> }) {
  switch (icon) {
    case 'diya': return <><path d="M32 10C38 18 38 24 32 30C26 24 26 18 32 10Z" className="tc-fill" /><path d="M10 34H54Q50 48 32 48Q14 48 10 34ZM24 48L22 54H42L40 48" /></>
    case 'kalash': return <><path d="M24 22C26 14 38 14 40 22" /><path d="M22 22H42V28H22Z" className="tc-fill" /><path d="M22 28C10 38 14 56 32 56C50 56 54 38 42 28" /><path d="M17 42Q32 48 47 42" /></>
    case 'haldi': return <><path d="M8 32H56Q52 52 32 52Q12 52 8 32Z" /><path d="M15 32Q32 18 49 32Z" className="tc-fill" /><path d="M42 22L54 10" /></>
    case 'mehendi': return <><path d="M24 56V36L18 24C16 20 21 18 23 22L28 32V12C28 8 33 8 33 12V30V8C33 4 38 4 38 8V30V12C38 8 43 8 43 12V34V20C43 16 48 16 48 20V40C48 50 44 56 38 56Z" /><circle cx="36" cy="44" r="4" className="tc-fill" /></>
    case 'sangeet': return <><path d="M12 24Q32 18 52 24V44Q32 50 12 44Z" /><ellipse cx="12" cy="34" rx="4" ry="10" className="tc-fill" /><ellipse cx="52" cy="34" rx="4" ry="10" className="tc-fill" /><path d="M18 25L24 46L30 24L36 47L42 24L48 45" /></>
    case 'baraat': return <><path d="M22 58V34C20 22 26 14 34 12L32 4L40 10C48 12 52 20 54 30L56 40C56 44 52 46 48 44L42 36C38 38 36 44 38 58" /><circle cx="42" cy="20" r="2.4" className="tc-fill" /><path d="M24 32Q30 36 36 32M24 42Q30 46 36 42" /></>
    case 'varmala': return <><path d="M14 8Q32 74 50 8" /><circle cx="32" cy="44" r="5" className="tc-fill" />{[[19, 22], [23, 32], [41, 32], [45, 22]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.6" className="tc-fill" />)}<path d="M32 50L28 58H36Z" /></>
    case 'pheras': return <><path d="M32 8C40 16 40 24 32 30C24 24 24 16 32 8Z" className="tc-fill" /><path d="M22 18C18 24 20 28 24 30M42 18C46 24 44 28 40 30" /><path d="M20 32H44V38H20ZM14 38H50V44H14ZM8 44H56V52H8Z" /></>
    case 'vidaai': return <><path d="M16 24Q32 8 48 24Z" className="tc-fill" /><path d="M18 24H46V46H18ZM4 30H60M26 24V46M38 24V46M14 46H50L46 52H18Z" /></>
    case 'reception': return <><path d="M16 12H28Q28 30 22 30Q16 30 16 12ZM22 30V46M16 46H28M36 12H48Q48 30 42 30Q36 30 36 12ZM42 30V46M36 46H48" /><path d="M32 2L34 8L40 10L34 12L32 18L30 12L24 10L30 8Z" className="tc-fill" /></>
    case 'rings': return <><circle cx="25" cy="38" r="13" /><circle cx="39" cy="38" r="13" /><path d="M39 16L44 21L39 26L34 21Z" className="tc-fill" /></>
    case 'dinner': return <><circle cx="32" cy="36" r="22" /><circle cx="32" cy="36" r="15" />{[[26, 31], [38, 31], [32, 42]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="4" className="tc-fill" />)}</>
  }
}

export function FunctionMark({ icon }: { icon: Exclude<EventIcon, ''> }) {
  return <svg className="tc-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <g className="tc-mark-hl" transform="translate(1 1)"><Mark icon={icon} /></g>
    <g className="tc-mark-cut"><Mark icon={icon} /></g>
  </svg>
}

// A thumbprint pressed into soft clay: a few nested, slightly open ovals.
export function Thumbprint({ x, y, turn }: { x: number; y: number; turn: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${turn})`}><g className="tc-print">
    <ellipse rx="13" ry="17" className="tc-print-dip" />
    {[4, 7.5, 11, 14.5].map((r, i) => <path key={r} d={`M${-r * .75} ${r * .2}C${-r * .8} ${-r * 1.15} ${r * .8} ${-r * 1.15} ${r * .75} ${r * .3}` + (i % 2 ? `C${r * .7} ${r * .9} ${-r * .2} ${r * 1.1} ${-r * .45} ${r * .9}` : '')} className="tc-print-line" />)}
  </g></g>
}
