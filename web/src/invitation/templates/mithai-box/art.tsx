import { useId } from 'react'
import type { CSSProperties } from 'react'
import type { EventIcon } from '../../model'

// Mithai Box artwork, drawn in code. Every colour comes from the palette's
// custom properties, so one drawing serves every palette.

export type SweetKind = 'laddoo' | 'kaju' | 'jalebi' | 'jamun' | 'barfi' | 'peda' | 'rasgulla' | 'coconut' | 'soan'

export const sweetNames: Record<SweetKind, string> = {
  laddoo: 'Motichoor laddoo', kaju: 'Kaju katli', jalebi: 'Jalebi', jamun: 'Gulab jamun', barfi: 'Pista barfi',
  peda: 'Kesar peda', rasgulla: 'Rasgulla', coconut: 'Coconut barfi', soan: 'Soan papdi',
}

const kinds: SweetKind[] = ['laddoo', 'kaju', 'jalebi', 'barfi', 'peda', 'jamun', 'coconut', 'rasgulla', 'soan']
const byIcon: Partial<Record<Exclude<EventIcon, ''>, SweetKind>> = {
  haldi: 'laddoo', mehendi: 'barfi', sangeet: 'jalebi', baraat: 'kaju', varmala: 'coconut', pheras: 'peda',
  reception: 'jamun', rings: 'kaju', dinner: 'jamun', vidaai: 'rasgulla', diya: 'soan', kalash: 'peda',
}

// One sweet per function: the one that suits it, or the next unused one.
export function sweetsFor(icons: string[]): SweetKind[] {
  const used = new Set<SweetKind>()
  return icons.map((icon, i) => {
    let kind = byIcon[icon as keyof typeof byIcon] ?? kinds[i % kinds.length]
    for (let k = 0; used.has(kind) && k < kinds.length; k++) kind = kinds[(kinds.indexOf(kind) + 1) % kinds.length]
    used.add(kind)
    return kind
  })
}

const f = (n: number) => Math.round(n * 10) / 10

// Pleated paper cup seen from above: a scalloped rim and radial folds.
const rim = (() => {
  const bumps = 22, r = 44, depth = 3.4
  let d = ''
  for (let i = 0; i <= bumps; i++) {
    const a = (i / bumps) * Math.PI * 2, m = ((i - 0.5) / bumps) * Math.PI * 2
    const x = 50 + Math.cos(a) * r, y = 50 + Math.sin(a) * r
    d += i === 0 ? `M${f(x)} ${f(y)}` : `Q${f(50 + Math.cos(m) * (r + depth))} ${f(50 + Math.sin(m) * (r + depth))} ${f(x)} ${f(y)}`
  }
  return d + 'Z'
})()
const folds = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2
  return `M${f(50 + Math.cos(a) * 33)} ${f(50 + Math.sin(a) * 33)}L${f(50 + Math.cos(a) * 44)} ${f(50 + Math.sin(a) * 44)}`
}).join('')

// Motichoor pearls, placed once on a spiral so the laddoo looks the same every time.
const pearls = Array.from({ length: 46 }, (_, i) => {
  const r = Math.sqrt(i / 46) * 26, a = i * 2.4
  return [f(50 + Math.cos(a) * r), f(50 + Math.sin(a) * r), i % 3]
})
const jalebi = (() => {
  let d = ''
  for (let i = 0; i <= 90; i++) {
    const t = i / 90, a = t * Math.PI * 5.2, r = 4 + t * 25
    d += (i ? 'L' : 'M') + f(50 + Math.cos(a) * r) + ' ' + f(50 + Math.sin(a) * r * 0.92)
  }
  return d
})()

// Where bites land: three clusters around the edge, one per tap.
const bites: [number, number][] = [[80, 30], [22, 34], [74, 80]]

export function Sweet({ kind, bitten = 0, className }: { kind: SweetKind; bitten?: number; className?: string }) {
  const id = useId().replace(/:/g, '')
  const shade = `url(#${id}s)`
  return <svg className={'mb-sweet is-' + kind + (className ? ' ' + className : '')} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id={id + 's'} cx="38%" cy="32%" r="75%">
        <stop offset="0" stopColor="#fff" stopOpacity=".45" /><stop offset=".45" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#3a1406" stopOpacity=".38" />
      </radialGradient>
      <linearGradient id={id + 'v'} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--mb-varq-1)" /><stop offset=".45" stopColor="var(--mb-varq-2)" />
        <stop offset=".55" stopColor="var(--mb-varq-1)" /><stop offset="1" stopColor="var(--mb-varq-3)" />
      </linearGradient>
      <mask id={id + 'm'}>
        <rect width="100" height="100" fill="#fff" />
        {bites.slice(0, bitten).map(([x, y], i) => <g key={i} fill="#000">
          <circle cx={x} cy={y} r="10" /><circle cx={x + (x > 50 ? -5 : 5)} cy={y - 8} r="7" /><circle cx={x + (x > 50 ? -4 : 4)} cy={y + 8} r="7" />
        </g>)}
      </mask>
    </defs>
    <path className="mb-cup" d={rim} />
    <circle className="mb-cup-floor" cx="50" cy="50" r="33" />
    <path className="mb-cup-folds" d={folds} />
    <ellipse className="mb-sweet-shadow" cx="53" cy="56" rx="29" ry="27" />
    <g mask={`url(#${id}m)`}>
      {kind === 'laddoo' && <>
        <circle cx="50" cy="50" r="29" fill="var(--mb-laddoo)" />
        {pearls.map(([x, y, k], i) => <circle key={i} cx={x} cy={y} r="2.9" fill={k === 0 ? 'var(--mb-laddoo-2)' : k === 1 ? 'var(--mb-laddoo)' : 'var(--mb-laddoo-3)'} />)}
        <circle cx="50" cy="50" r="29" fill={shade} />
        <path d="M46 30l7-3 3 4-7 3z" fill="var(--mb-pista)" />
      </>}
      {kind === 'kaju' && <>
        <path d="M50 22L86 52L50 82L14 52Z" fill="var(--mb-kaju-side)" />
        <path d="M50 16L86 46L50 76L14 46Z" fill="var(--mb-kaju)" />
        <path d="M50 21L80 46L50 71L20 46Z" fill={`url(#${id}v)`} opacity=".9" />
        <path d="M32 44l8-4 6 5M52 30l7 6M56 56l9-5 4 3M38 54l6 4" className="mb-crinkle" />
      </>}
      {kind === 'jalebi' && <>
        <path d={jalebi} fill="none" stroke="var(--mb-jalebi-2)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        <path d={jalebi} fill="none" stroke="var(--mb-jalebi)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d={jalebi} fill="none" stroke="#fff3c8" strokeOpacity=".7" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="7 9" transform="translate(-1.2 -1.4)" />
      </>}
      {kind === 'jamun' && <>
        <circle cx="50" cy="51" r="28" fill="var(--mb-jamun)" />
        <circle cx="50" cy="51" r="28" fill={shade} />
        <ellipse cx="40" cy="38" rx="9" ry="5" fill="#fff" opacity=".55" transform="rotate(-30 40 38)" />
        <path d="M58 25c4 2 7 6 7 10-5 0-9-4-7-10z" fill="var(--mb-rose)" />
      </>}
      {kind === 'barfi' && <>
        <rect x="21" y="25" width="60" height="60" rx="7" fill="var(--mb-barfi-side)" />
        <rect x="19" y="18" width="60" height="60" rx="7" fill="var(--mb-barfi)" />
        <rect x="24" y="23" width="50" height="50" rx="5" fill={`url(#${id}v)`} opacity=".75" />
        {[[32, 34, 20], [55, 30, -30], [44, 52, 50], [62, 60, 10], [30, 62, -10], [50, 40, 80]].map(([x, y, r], i) =>
          <rect key={i} x={x} y={y} width="6" height="3" rx="1.5" fill={i % 2 ? 'var(--mb-pista)' : 'var(--mb-pista-2)'} transform={`rotate(${r} ${x + 3} ${y + 1.5})`} />)}
      </>}
      {kind === 'peda' && <>
        <circle cx="50" cy="52" r="28" fill="var(--mb-peda-2)" />
        <circle cx="50" cy="49" r="27" fill="var(--mb-peda)" />
        <circle cx="50" cy="49" r="20" fill="none" stroke="var(--mb-peda-2)" strokeWidth="1.6" strokeDasharray="3 3" />
        <ellipse cx="50" cy="49" rx="9" ry="8" fill="var(--mb-peda-2)" />
        <path d="M46 46l5 4M52 44l2 7M48 52l6-1" stroke="var(--mb-kesar)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="50" cy="49" r="27" fill={shade} />
      </>}
      {kind === 'rasgulla' && <>
        <circle cx="50" cy="51" r="27" fill="var(--mb-rasgulla)" />
        <circle cx="50" cy="51" r="27" fill={shade} />
        <ellipse cx="41" cy="40" rx="8" ry="5" fill="#fff" opacity=".8" transform="rotate(-25 41 40)" />
      </>}
      {kind === 'coconut' && <>
        <rect x="19" y="30" width="64" height="48" rx="6" fill="var(--mb-coco-side)" />
        <rect x="17" y="23" width="64" height="48" rx="6" fill="var(--mb-coco)" />
        <path d="M17 29a6 6 0 0 1 6-6h52a6 6 0 0 1 6 6v18H17z" fill="var(--mb-coco-pink)" />
        {[[26, 33], [40, 28], [58, 36], [70, 29], [32, 56], [50, 62], [66, 58], [46, 41]].map(([x, y], i) =>
          <circle key={i} cx={x} cy={y} r="1.5" fill="#fff" opacity=".8" />)}
      </>}
      {kind === 'soan' && <>
        <path d="M24 34L50 22L78 34V66L50 80L24 66Z" fill="var(--mb-soan-side)" />
        <path d="M24 34L50 22L78 34L52 46Z" fill="var(--mb-soan)" />
        <path d="M30 40v22M36 43v22M42 46v22M48 48v23M58 45v22M64 42v22M70 39v22" stroke="var(--mb-soan)" strokeWidth="1.3" opacity=".7" />
        <path d="M34 32l26 10M42 28l24 10M30 36l18 7" stroke="var(--mb-soan-side)" strokeWidth="1.2" opacity=".6" />
        <circle cx="46" cy="32" r="2" fill="var(--mb-pista)" /><circle cx="58" cy="35" r="1.6" fill="var(--mb-pista-2)" />
      </>}
    </g>
    {bitten > 0 && <g className="mb-crumbs">
      {bites.slice(0, bitten).map(([x, y], i) => <g key={i}>
        <circle cx={x + (x > 50 ? 6 : -6)} cy={y + 12} r="1.6" /><circle cx={x + (x > 50 ? 10 : -9)} cy={y + 4} r="1.1" /><circle cx={x} cy={y + 16} r="1.3" />
      </g>)}
    </g>}
  </svg>
}

// A satin bow with trailing tails, tied where the ribbons cross.
export function Bow({ className }: { className?: string }) {
  return <svg className={'mb-bow' + (className ? ' ' + className : '')} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
    <path className="mb-bow-tail" d="M72 58C64 78 52 98 40 114L56 112L62 120C70 100 76 80 78 62Z" />
    <path className="mb-bow-tail" d="M88 58C96 78 108 98 120 114L104 112L98 120C90 100 84 80 82 62Z" />
    <path className="mb-bow-loop" d="M76 54C58 26 18 14 12 34C6 52 30 72 76 62Z" />
    <path className="mb-bow-loop" d="M84 54C102 26 142 14 148 34C154 52 130 72 84 62Z" />
    <path className="mb-bow-fold" d="M70 54C52 36 28 30 24 38M90 54C108 36 132 30 136 38" />
    <rect className="mb-bow-knot" x="69" y="46" width="22" height="22" rx="8" />
  </svg>
}

// A fan of thin silver-leaf flakes, used as a small ornament.
export function Varq({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={'mb-varq' + (className ? ' ' + className : '')} style={style} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M6 22L18 8L30 14L34 28L20 34Z" />
    <path className="mb-varq-line" d="M10 22L20 16L28 20M16 28L24 24" />
  </svg>
}

// A rose petal for the table around the closed box.
export function Petal({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={'mb-petal' + (className ? ' ' + className : '')} style={style} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path d="M20 4C30 8 36 20 30 32C26 38 14 38 10 32C4 20 10 8 20 4Z" />
    <path className="mb-petal-vein" d="M20 8C18 18 18 26 20 34" />
  </svg>
}

// Ornamental foil corner for boxes and lids.
export function Corner({ className }: { className?: string }) {
  return <svg className={'mb-corner' + (className ? ' ' + className : '')} viewBox="0 0 60 60" aria-hidden="true" focusable="false">
    <path d="M4 4H40M4 4V40M10 10H30M10 10V30" />
    <path d="M14 14C22 14 28 20 28 28C20 28 14 22 14 14Z" className="mb-corner-fill" />
    <circle cx="36" cy="10" r="2.4" className="mb-corner-fill" /><circle cx="10" cy="36" r="2.4" className="mb-corner-fill" />
  </svg>
}
