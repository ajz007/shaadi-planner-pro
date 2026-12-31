// Love Letter artwork, drawn freshly in SVG: a portable typewriter, paper
// clips, pressed flowers, coffee rings and pencil marks. Colours come from the
// palette's custom properties in style.css, so every piece follows the palette.

const KEY_ROWS = [10, 9, 8]
export const KEY_COUNT = KEY_ROWS.reduce((sum, n) => sum + n, 0)
const BARS = 15

// A portable typewriter seen from the front. `pressed` is the key that is down
// and `stroke` changes on every keystroke, so the type bar swings again.
export function Typewriter({ pressed, stroke }: { pressed: number; stroke: number }) {
  let index = 0
  return <svg className="tl-machine-art" viewBox="0 -6 400 242" aria-hidden="true" focusable="false">
    {/* carriage: return lever, knobs, platen and paper bail */}
    <path className="tl-chrome-line" d="M24 30C18 20 18 12 26 6L44 2" />
    <rect className="tl-chrome" x="40" y="-2" width="22" height="8" rx="4" transform="rotate(-8 51 2)" />
    <rect className="tl-carriage" x="30" y="44" width="340" height="16" rx="4" />
    <circle className="tl-knob" cx="30" cy="38" r="14" />
    <circle className="tl-knob" cx="370" cy="38" r="14" />
    <circle className="tl-knob-in" cx="30" cy="38" r="6" />
    <circle className="tl-knob-in" cx="370" cy="38" r="6" />
    <rect className="tl-platen" x="44" y="26" width="312" height="24" rx="12" />
    <rect className="tl-platen-shine" x="52" y="31" width="296" height="4" rx="2" />
    <path className="tl-chrome-line is-thin" d="M76 24H324" />
    <circle className="tl-chrome" cx="120" cy="24" r="3.4" />
    <circle className="tl-chrome" cx="280" cy="24" r="3.4" />
    {/* body */}
    <path className="tl-body" d="M36 58H364Q376 58 379 70L396 206Q398 222 382 222H18Q2 222 4 206L21 70Q24 58 36 58Z" />
    <path className="tl-body-shade" d="M8 196H392L394 206Q396 222 382 222H18Q4 222 6 206Z" />
    <path className="tl-trim" d="M28 98H372" />
    {/* ribbon spools, two-colour ribbon */}
    {[96, 304].map(cx => <g key={cx}>
      <circle className="tl-spool" cx={cx} cy="78" r="15" />
      <path className="tl-ribbon-top" d={`M${cx - 9} 78A9 9 0 0 1 ${cx + 9} 78Z`} />
      <path className="tl-ribbon-low" d={`M${cx - 9} 78A9 9 0 0 0 ${cx + 9} 78Z`} />
      <circle className="tl-chrome" cx={cx} cy="78" r="2.6" />
    </g>)}
    {/* type bar basket */}
    <path className="tl-basket" d="M138 60A62 36 0 0 0 262 60Z" />
    {Array.from({ length: BARS }, (_, i) => {
      const a = Math.PI * (i + 1) / (BARS + 1)
      return <path key={i} className="tl-bar" d={`M${200 - Math.cos(a) * 56} ${60 + Math.sin(a) * 30}L${200 - Math.cos(a) * 22} ${60 + Math.sin(a) * 12}`} />
    })}
    <g key={stroke} className={'tl-hammer' + (stroke ? ' is-strike' : '')}><path d="M200 94V64" /><rect x="196" y="58" width="8" height="7" rx="1.5" /></g>
    {/* keyboard */}
    {KEY_ROWS.map((count, row) => {
      const y = 122 + row * 24, step = 31, start = 200 - (count - 1) * step / 2 + (row === 1 ? 4 : 0)
      return <g key={row}>{Array.from({ length: count }, (_, k) => {
        const id = index++
        return <g key={k} className={'tl-key' + (id === pressed ? ' is-down' : '')} style={{ transformOrigin: `${start + k * step}px ${y}px` }}>
          <circle className="tl-key-ring" cx={start + k * step} cy={y} r="10.5" />
          <circle className="tl-key-top" cx={start + k * step} cy={y - .6} r="7.6" />
        </g>
      })}</g>
    })}
    <rect className={'tl-space' + (pressed === -1 ? ' is-down' : '')} x="120" y="190" width="160" height="11" rx="5.5" />
    <rect className="tl-badge" x="174" y="104" width="52" height="6" rx="3" />
  </svg>
}

export function PaperClip({ className }: { className?: string }) {
  return <svg className={'tl-clip ' + (className ?? '')} viewBox="0 0 26 70" aria-hidden="true" focusable="false">
    <path d="M9 20V54a6.5 6.5 0 0 0 13 0V12a9 9 0 0 0-18 0V50a4 4 0 0 0 8 0V20" />
  </svg>
}

// Pressed flowers: flattened, faded, a little translucent.
export type FlowerKind = 'daisy' | 'fern' | 'sprig'
export function PressedFlower({ kind, className }: { kind: FlowerKind; className?: string }) {
  const cls = 'tl-flower ' + (className ?? '')
  if (kind === 'fern') return <svg className={cls} viewBox="0 0 70 150" aria-hidden="true" focusable="false">
    <path className="tl-stem" d="M38 148C36 110 30 60 40 6" />
    {Array.from({ length: 11 }, (_, i) => {
      const y = 134 - i * 12, s = 1 - i * .07, x = 35 + i * .4
      return <g key={i}>
        <ellipse className="tl-leaf" cx={x - 12 * s} cy={y} rx={13 * s} ry={4.2 * s} transform={`rotate(-24 ${x - 12 * s} ${y})`} />
        <ellipse className="tl-leaf is-b" cx={x + 12 * s} cy={y - 5} rx={13 * s} ry={4.2 * s} transform={`rotate(24 ${x + 12 * s} ${y - 5})`} />
      </g>
    })}
  </svg>
  if (kind === 'sprig') return <svg className={cls} viewBox="0 0 60 150" aria-hidden="true" focusable="false">
    <path className="tl-stem" d="M30 148C30 110 26 70 32 30" />
    <ellipse className="tl-leaf" cx="20" cy="118" rx="12" ry="3.6" transform="rotate(-30 20 118)" />
    <ellipse className="tl-leaf is-b" cx="40" cy="100" rx="12" ry="3.6" transform="rotate(30 40 100)" />
    {Array.from({ length: 12 }, (_, i) => {
      const y = 76 - i * 5.2, side = i % 2 ? 1 : -1
      return <ellipse key={i} className={'tl-petal' + (i % 3 ? '' : ' is-b')} cx={31 + side * (5 - i * .25)} cy={y} rx="4.2" ry="2.8"
        transform={`rotate(${side * 34} ${31 + side * (5 - i * .25)} ${y})`} />
    })}
  </svg>
  return <svg className={cls} viewBox="0 0 90 150" aria-hidden="true" focusable="false">
    <path className="tl-stem" d="M44 148C42 112 50 80 45 44" />
    <ellipse className="tl-leaf" cx="30" cy="112" rx="16" ry="5" transform="rotate(-32 30 112)" />
    <ellipse className="tl-leaf is-b" cx="58" cy="94" rx="15" ry="4.6" transform="rotate(28 58 94)" />
    {Array.from({ length: 12 }, (_, i) => <ellipse key={i} className={'tl-petal' + (i % 2 ? ' is-b' : '')} cx="45" cy="22" rx="5.2" ry="15"
      transform={`rotate(${i * 30} 45 37)`} />)}
    <circle className="tl-heart" cx="45" cy="37" r="7.5" />
    <circle className="tl-heart-dot" cx="43" cy="35" r="2.4" />
  </svg>
}

export function CoffeeRing({ className }: { className?: string }) {
  return <svg className={'tl-ring ' + (className ?? '')} viewBox="0 0 140 140" aria-hidden="true" focusable="false">
    <circle cx="70" cy="70" r="54" strokeWidth="7" opacity=".32" />
    <circle cx="71" cy="69" r="51" strokeWidth="2" opacity=".42" strokeDasharray="120 26 60 18" />
    <path d="M18 84A54 54 0 0 0 64 124" strokeWidth="4" opacity=".4" />
    <circle cx="122" cy="44" r="3.2" className="tl-ring-drop" opacity=".35" />
  </svg>
}

// Pencil marks: a loose loop drawn twice round, an arrow, a wavy underline.
export function PencilLoop({ className }: { className?: string }) {
  return <svg className={'tl-pencil ' + (className ?? '')} viewBox="0 0 240 70" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M30 14C80 2 196 4 224 24C246 42 196 62 116 64C48 66 8 54 10 36C12 20 48 10 98 8" />
    <path d="M40 12C100 4 200 10 220 30" opacity=".55" />
  </svg>
}
export function PencilArrow({ className }: { className?: string }) {
  return <svg className={'tl-pencil ' + (className ?? '')} viewBox="0 0 80 56" aria-hidden="true" focusable="false">
    <path d="M74 6C50 4 22 14 10 46" /><path d="M4 34L10 48L22 40" />
  </svg>
}
export function PencilWave({ className }: { className?: string }) {
  return <svg className={'tl-pencil ' + (className ?? '')} viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M2 7C20 2 34 11 54 6S90 3 110 7S150 10 170 5S192 6 198 4" />
  </svg>
}

// A little pencil map: a road bending past trees and houses to an X.
export function PencilMap({ className }: { className?: string }) {
  return <svg className={'tl-pencil tl-map ' + (className ?? '')} viewBox="0 0 240 170" aria-hidden="true" focusable="false">
    <path d="M6 150C60 140 70 96 118 92S176 60 186 20" />
    <path d="M22 160C70 150 82 108 126 104S192 70 202 26" />
    <path className="is-light" d="M14 155C66 145 76 102 122 98S184 65 194 23" strokeDasharray="6 7" />
    <path className="is-light" d="M4 60C30 52 50 66 74 58S110 50 128 56" />
    <path className="is-light" d="M2 70C28 62 48 76 72 68S108 60 126 66" />
    {[[46, 112], [62, 124], [150, 132]].map(([x, y], i) => <g key={i}><path d={`M${x} ${y}v12`} /><circle cx={x} cy={y - 7} r="8" /></g>)}
    {[[160, 98], [212, 70]].map(([x, y], i) => <g key={i}><path d={`M${x} ${y}h18v14h-18zM${x - 2} ${y}l11-9 11 9`} /></g>)}
    <path className="is-mark" d="M206 30l16 16M222 30l-16 16" />
    <circle className="is-light" cx="214" cy="38" r="15" strokeDasharray="3 4" />
  </svg>
}

export function Scissors() {
  return <svg className="tl-scissors" viewBox="0 0 32 20" aria-hidden="true" focusable="false">
    <circle cx="6" cy="5" r="4" /><circle cx="6" cy="15" r="4" /><path d="M9.5 7L30 15M9.5 13L30 5" />
  </svg>
}

export function FountainPen({ className }: { className?: string }) {
  return <svg className={'tl-pen ' + (className ?? '')} viewBox="0 0 220 30" aria-hidden="true" focusable="false">
    <rect className="tl-pen-body" x="44" y="7" width="128" height="16" rx="8" />
    <rect className="tl-pen-cap" x="150" y="6" width="66" height="18" rx="9" />
    <rect className="tl-pen-band" x="148" y="6" width="6" height="18" />
    <path className="tl-pen-band" d="M176 4h28v4h-24z" />
    <path className="tl-pen-grip" d="M44 9L22 12V18L44 21Z" />
    <path className="tl-pen-nib" d="M22 12L2 15L22 18Z" />
    <path className="tl-pen-slit" d="M4 15H18" />
  </svg>
}

// Props on the desk around the letter.
export function Pencil({ className }: { className?: string }) {
  return <svg className={'tl-pencil-prop ' + (className ?? '')} viewBox="0 0 260 22" aria-hidden="true" focusable="false">
    <path className="tl-pp-wood" d="M40 3L4 11L40 19Z" />
    <path className="tl-pp-lead" d="M14 8.8L4 11L14 13.2Z" />
    <rect className="tl-pp-body" x="40" y="3" width="182" height="16" />
    <path className="tl-pp-facet" d="M40 8H222M40 14H222" />
    <rect className="tl-pp-band" x="222" y="2.5" width="16" height="17" />
    <rect className="tl-pp-rubber" x="238" y="3" width="20" height="16" rx="4" />
  </svg>
}
export function Envelope({ className }: { className?: string }) {
  return <svg className={'tl-envelope ' + (className ?? '')} viewBox="0 0 220 150" aria-hidden="true" focusable="false">
    <rect className="tl-env-back" x="4" y="30" width="212" height="116" rx="3" />
    <path className="tl-env-flap" d="M4 32L110 2L216 32Z" />
    <path className="tl-env-front" d="M4 146V34L110 100L216 34V146Z" />
    <path className="tl-env-fold" d="M4 146L92 88M216 146L128 88" />
    <rect className="tl-env-stamp" x="170" y="104" width="30" height="34" rx="1" />
    <path className="tl-env-post" d="M150 112c6-4 12 4 18 0M150 120c6-4 12 4 18 0M150 128c6-4 12 4 18 0" />
  </svg>
}
