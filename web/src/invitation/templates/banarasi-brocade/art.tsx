// Banarasi Brocade artwork: kalga (paisley), konia corners, woven pallu bands,
// a loom shuttle, thread spools and cusped roundels. Drawn fresh in SVG; the
// colours come from the template's tokens so every palette reads as one weave.
import { useId } from 'react'
import type { ReactNode } from 'react'
import type { InvitationSymbol } from '../../model'

const f = (n: number) => +n.toFixed(2)

// One kalga in a 100 × 140 box: a round belly that tapers to a curled tip.
export const KALGA = 'M48 136C21 136 6 116 8 91C10 64 31 52 47 38C59 27 64 16 60 3C76 9 86 27 84 47C82 66 93 80 91 101C89 123 73 136 48 136Z'
const KALGA_CURL = 'M60 3C70 7 74 17 68 21C63 24 59 18 63 15'

// A small kalga for pattern tiles, placed at x, y with a width of w.
function smallKalga(x: number, y: number, w: number, flip = false) {
  const s = w / 100
  return flip
    ? `translate(${f(x + w)} ${f(y + 140 * s)}) rotate(180) scale(${f(s)})`
    : `translate(${f(x)} ${f(y)}) scale(${f(s)})`
}

export function Kalga({ className, children }: { className?: string; children?: ReactNode }) {
  return <span className={'bb-kalga ' + (className ?? '')} aria-hidden="true">
    <svg viewBox="-6 -6 112 152" focusable="false">
      <path d={KALGA} className="bb-k-body" />
      <path d={KALGA} className="bb-k-pearls" transform="translate(50 76) scale(1.04) translate(-50 -76)" />
      <path d={KALGA} className="bb-k-inner" transform="translate(50 86) scale(.78) translate(-50 -86)" />
      <path d={KALGA_CURL} className="bb-k-line" />
      <path d="M47 38C40 52 40 62 48 70M48 70C56 62 58 52 54 44" className="bb-k-line is-thin" />
      <circle cx="48" cy="98" r="27" className="bb-k-belly" />
    </svg>
    {children}
  </span>
}

// Two kalgas turned about one centre, the classic paired boteh.
export function KalgaPair({ className, children }: { className?: string; children?: ReactNode }) {
  return <span className={'bb-pairmark ' + (className ?? '')} aria-hidden="true">
    <svg viewBox="0 0 200 200" focusable="false">
      <circle cx="100" cy="100" r="96" className="bb-k-ring" />
      <circle cx="100" cy="100" r="90" className="bb-k-ring is-dotted" />
      <g transform="translate(100 100) rotate(-8) translate(-80 -52) scale(.52)">
        <path d={KALGA} className="bb-k-body" /><path d={KALGA_CURL} className="bb-k-line" />
        <path d={KALGA} className="bb-k-inner" transform="translate(50 86) scale(.74) translate(-50 -86)" />
      </g>
      <g transform="translate(100 100) rotate(172) translate(-80 -52) scale(.52)">
        <path d={KALGA} className="bb-k-body" /><path d={KALGA_CURL} className="bb-k-line" />
        <path d={KALGA} className="bb-k-inner" transform="translate(50 86) scale(.74) translate(-50 -86)" />
      </g>
    </svg>
    {children}
  </span>
}

// A konia: the corner motif of a brocade field, a kalga leaning in from the
// corner on a flowering vine. Mirrored in CSS for the other corners.
export function Konia({ className }: { className?: string }) {
  return <svg className={'bb-konia ' + (className ?? '')} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    <path d="M2 118V2H118M9 118V9H118" className="bb-k-line" />
    <g transform="translate(14 14) rotate(-45 30 42) scale(.46)"><path d={KALGA} className="bb-k-body" /><path d={KALGA_CURL} className="bb-k-line" />
      <path d={KALGA} className="bb-k-inner" transform="translate(50 86) scale(.72) translate(-50 -86)" /></g>
    <path d="M58 22C74 20 86 26 92 36M22 58C20 74 26 86 36 92" className="bb-k-line is-thin" />
    {[[94, 40], [40, 94], [104, 30], [30, 104], [68, 66]].map(([x, y], i) =>
      <path key={i} className="bb-k-dot" d={`M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z`} />)}
  </svg>
}

// The broad pallu border: stripes, a row of kalgas facing in turn, small
// flowers between them, and stripes again. Tiles across any width.
export function Pallu({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'bb-pallu ' + (className ?? '')} aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="56" height="76" patternUnits="userSpaceOnUse">
        <rect width="56" height="76" className="bb-p-ground" />
        <rect y="2" width="56" height="3" className="bb-p-zari" />
        <rect y="9" width="56" height="1" className="bb-p-zari" />
        <rect y="66" width="56" height="1" className="bb-p-zari" />
        <rect y="71" width="56" height="3" className="bb-p-zari" />
        {[0, 6, 12, 18, 24, 30, 36, 42, 48, 54].map(x => <path key={x} d={`M${x} 13L${x + 3} 16L${x} 19M${x} 57L${x + 3} 60L${x} 63`} className="bb-p-thread" />)}
        <path d={KALGA} transform={smallKalga(5, 22, 18)} className="bb-p-motif" />
        <path d={KALGA} transform={smallKalga(33, 22, 18, true)} className="bb-p-motif" />
        <circle cx="13.6" cy="39.6" r="2.4" className="bb-p-ground" /><circle cx="42.4" cy="29.6" r="2.4" className="bb-p-ground" />
        <circle cx="28" cy="40" r="2.2" className="bb-p-zari" />
        <path d="M28 31L30 35L28 37L26 35ZM28 43L30 45L28 49L26 45Z" className="bb-p-zari" />
        <circle cx="0" cy="40" r="2.2" className="bb-p-zari" /><circle cx="56" cy="40" r="2.2" className="bb-p-zari" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

// A narrow woven band that separates the silk panels.
export function Band({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={'bb-band ' + (className ?? '')} aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="28" height="26" patternUnits="userSpaceOnUse">
        <rect y="1" width="28" height="1.4" className="bb-p-zari" />
        <rect y="23.6" width="28" height="1.4" className="bb-p-zari" />
        <path d="M14 6L21 13L14 20L7 13Z" className="bb-p-motif" />
        <circle cx="14" cy="13" r="1.8" className="bb-p-ground" />
        <circle cx="0" cy="13" r="1.6" className="bb-p-zari" /><circle cx="28" cy="13" r="1.6" className="bb-p-zari" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
}

export function Shuttle({ className }: { className?: string }) {
  const threads = Array.from({ length: 7 }, (_, i) => `M${46 + i * 4.6} 11V19`).join('')
  return <svg className={'bb-shuttle ' + (className ?? '')} viewBox="0 0 120 30" aria-hidden="true" focusable="false">
    <path d="M2 15C20 4 40 3 60 3S100 4 118 15C100 26 80 27 60 27S20 26 2 15Z" className="bb-s-wood" />
    <path d="M14 15C28 8 44 7 60 7S92 8 106 15C92 22 76 23 60 23S28 22 14 15Z" className="bb-s-edge" />
    <rect x="40" y="9.5" width="40" height="11" rx="5.5" className="bb-s-slot" />
    <path d={threads} className="bb-s-thread" />
    <circle cx="5" cy="15" r="1.6" className="bb-s-tip" /><circle cx="115" cy="15" r="1.6" className="bb-s-tip" />
  </svg>
}

// A spool of zari thread for the countdown.
const winding = Array.from({ length: 21 }, (_, i) => `M12 ${f(15 + i * 3.8)}H68`).join('')
export function Spool() {
  return <svg className="bb-spool-art" viewBox="0 0 80 110" aria-hidden="true" focusable="false">
    <rect x="12" y="12" width="56" height="86" className="bb-sp-core" />
    <path d={winding} className="bb-sp-wind" />
    <rect x="0" y="2" width="80" height="11" rx="4" className="bb-sp-flange" />
    <rect x="0" y="97" width="80" height="11" rx="4" className="bb-sp-flange" />
  </svg>
}

// A cusped roundel holding one invocation symbol.
const cusps = (() => {
  const points = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2
    return [f(50 + 40 * Math.cos(a)), f(50 + 40 * Math.sin(a))]
  })
  return 'M' + points[0].join(' ') + points.slice(1).concat([points[0]]).map(([x, y]) => `A12 12 0 0 1 ${x} ${y}`).join('') + 'Z'
})()
export function SymbolBadge({ symbol, large }: { symbol: InvitationSymbol; large?: boolean }) {
  const label = { om: 'Om', shri: 'Shri', swastik: 'Swastik', kalash: 'Kalash' }[symbol]
  return <span className={'bb-symbol' + (large ? ' is-large' : '')} role="img" aria-label={label}>
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path d={cusps} className="bb-sym-face" />
      <circle cx="50" cy="50" r="33" className="bb-k-ring is-dotted" />
      {symbol === 'swastik' && <g transform="translate(30 30)" className="bb-sym-line">
        <path d="M20 20V4H32M20 20H36V32M20 20V36H8M20 20H4V8" />
        <g className="bb-sym-dot"><circle cx="11" cy="11" r="2" /><circle cx="29" cy="11" r="2" /><circle cx="29" cy="29" r="2" /><circle cx="11" cy="29" r="2" /></g>
      </g>}
      {symbol === 'kalash' && <g transform="translate(30 26)" className="bb-sym-line">
        <circle cx="20" cy="8" r="5" /><path d="M15 12L7 8M25 12L33 8M11 16H29M12 16V19H28V16M12 19C2 24 4 40 12 44H28C36 40 38 24 28 19M6 30H34" />
      </g>}
    </svg>
    {symbol === 'om' && <span className="bb-glyph" lang="sa" aria-hidden="true">ॐ</span>}
    {symbol === 'shri' && <span className="bb-glyph is-shri" lang="sa" aria-hidden="true">श्री</span>}
  </span>
}

// A round sequin, scattered by the closing button.
export const Sitara = <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
  <circle cx="10" cy="10" r="9" className="bb-sitara-face" /><circle cx="10" cy="10" r="2.4" className="bb-sitara-hole" />
  <path d="M5 7A6 6 0 0 1 9 4" className="bb-sitara-shine" />
</svg>
