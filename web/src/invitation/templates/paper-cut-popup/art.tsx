// Paper Pop-up artwork. Every piece is a flat sheet of coloured paper drawn in
// SVG; windows and doors are real cut-outs (masks), so the layer behind shows
// through. Colours come from the palette tokens in style.css.
import { useId } from 'react'
import type { CSSProperties } from 'react'

const hidden = { 'aria-hidden': true, focusable: false } as const

// Wide strips are 1600 units across and centred, so a phone sees the middle
// and a desktop sees the whole hillside.
export function FarHills() {
  return <svg className="pp-strip" viewBox="0 0 1600 260" {...hidden}>
    <path fill="var(--pp-l1)" d="M0 260V150C120 90 220 78 340 128C440 170 520 104 640 92C760 80 820 150 940 140C1060 130 1120 66 1240 78C1360 90 1440 150 1600 118V260Z" />
  </svg>
}

const tree = (x: number, base: number, size: number) =>
  `M${x - 3} ${base}V${base - size * .9}H${x + 3}V${base}Z` +
  `M${x} ${base - size * 2.1}C${x + size * .75} ${base - size * 2.1} ${x + size * .78} ${base - size * .7} ${x} ${base - size * .75}` +
  `C${x - size * .78} ${base - size * .7} ${x - size * .75} ${base - size * 2.1} ${x} ${base - size * 2.1}Z`
const cypress = (x: number, base: number, size: number) =>
  `M${x} ${base - size * 2.6}C${x + size * .5} ${base - size * 1.8} ${x + size * .42} ${base - size * .3} ${x} ${base}` +
  `C${x - size * .42} ${base - size * .3} ${x - size * .5} ${base - size * 1.8} ${x} ${base - size * 2.6}Z`

export function TreeHills() {
  const trees = [tree(130, 178, 34), tree(250, 172, 26), cypress(330, 176, 26), tree(470, 186, 30), cypress(610, 182, 24), cypress(640, 184, 18),
    cypress(960, 190, 18), cypress(990, 188, 24), tree(1130, 176, 30), cypress(1250, 174, 26), tree(1360, 172, 34), tree(1500, 160, 28)]
  return <svg className="pp-strip" viewBox="0 0 1600 240" {...hidden}>
    <path fill="var(--pp-l3)" d={'M0 240V170C160 130 300 150 420 175C560 200 640 168 800 182C960 196 1060 160 1200 168C1340 176 1460 140 1600 156V240Z' + trees.join('')} />
  </svg>
}

const flower = (x: number, y: number, r: number) => [0, 72, 144, 216, 288].map(a => {
  const rad = a * Math.PI / 180
  return `M${(x + Math.sin(rad) * r).toFixed(1)} ${(y - Math.cos(rad) * r).toFixed(1)}m-${r * .62} 0a${r * .62} ${r * .62} 0 1 0 ${r * 1.24} 0a${r * .62} ${r * .62} 0 1 0 -${r * 1.24} 0`
}).join('')

export function FrontHills() {
  const spots: [number, number, number][] = [[90, 120, 9], [180, 98, 7], [300, 112, 8], [520, 140, 7], [610, 128, 9], [700, 136, 6],
    [900, 140, 6], [990, 128, 9], [1080, 120, 7], [1260, 132, 8], [1420, 104, 9], [1530, 104, 7]]
  return <svg className="pp-strip" viewBox="0 0 1600 200" {...hidden}>
    <path fill="var(--pp-l4)" d="M0 200V120C140 80 260 110 380 130C520 150 600 122 720 136C800 145 880 146 960 134C1100 112 1200 150 1320 126C1440 102 1520 110 1600 96V200Z" />
    {spots.map(([x, y, r], i) => <g key={i}>
      <path d={`M${x} ${y + 4}Q${x + 3} ${y + 18} ${x - 2} ${y + 30}`} stroke="var(--pp-l4-deep)" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d={flower(x, y - 6, r)} fill={i % 3 === 1 ? 'var(--pp-sun)' : 'var(--pp-flower)'} />
      <circle cx={x} cy={y - 6} r={r * .45} fill={i % 3 === 1 ? 'var(--pp-flower)' : 'var(--pp-sun)'} />
    </g>)}
  </svg>
}

// The palace is one sheet: domes, chhatris and towers, with arched windows cut through.
function PalaceSheet() {
  const id = useId()
  const arch = (x: number, top: number, w: number, bottom: number) =>
    `M${x - w / 2} ${bottom}V${top + w * .7}C${x - w / 2} ${top + w * .25} ${x} ${top + w * .15} ${x} ${top}C${x} ${top + w * .15} ${x + w / 2} ${top + w * .25} ${x + w / 2} ${top + w * .7}V${bottom}Z`
  const dome = (x: number, base: number, w: number, h: number) =>
    `M${x - w / 2} ${base}C${x - w / 2 - 4} ${base - h * .55} ${x - 6} ${base - h * .62} ${x} ${base - h}C${x + 6} ${base - h * .62} ${x + w / 2 + 4} ${base - h * .55} ${x + w / 2} ${base}Z`
  const merlons = Array.from({ length: 10 }, (_, i) => `M${112 + i * 18.4} 152v-12h10v12Z`).join('')
  return <>
    <defs>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="300">
        <g fill="#fff">
          <rect x="110" y="150" width="180" height="150" />
          <path d={merlons} />
          <rect x="158" y="108" width="84" height="44" />
          <path d={dome(200, 112, 98, 86)} />
          <rect x="198.5" y="10" width="3" height="20" />
          <circle cx="200" cy="10" r="4" />
          <rect x="64" y="178" width="58" height="122" /><rect x="278" y="178" width="58" height="122" />
          <rect x="60" y="172" width="66" height="8" /><rect x="274" y="172" width="66" height="8" />
          <path d={dome(93, 174, 50, 50)} /><path d={dome(307, 174, 50, 50)} />
          <rect x="91.5" y="112" width="3" height="16" /><rect x="305.5" y="112" width="3" height="16" />
          <rect x="112" y="126" width="5" height="24" /><rect x="135" y="126" width="5" height="24" />
          <rect x="260" y="126" width="5" height="24" /><rect x="283" y="126" width="5" height="24" />
          <path d={dome(126, 128, 34, 30)} /><path d={dome(274, 128, 34, 30)} />
        </g>
        <g fill="#000">
          <path d={arch(200, 226, 40, 300)} />
          <path d={arch(140, 196, 20, 232)} /><path d={arch(260, 196, 20, 232)} />
          <path d={arch(172, 168, 14, 194)} /><path d={arch(228, 168, 14, 194)} />
          <path d={arch(178, 118, 10, 144)} /><path d={arch(200, 116, 12, 146)} /><path d={arch(222, 118, 10, 144)} />
          <path d={arch(93, 200, 22, 240)} /><path d={arch(307, 200, 22, 240)} />
          <path d={arch(93, 256, 18, 286)} /><path d={arch(307, 256, 18, 286)} />
          <circle cx="200" cy="80" r="7" />
        </g>
      </mask>
    </defs>
    <rect width="400" height="300" fill="var(--pp-l2)" mask={`url(#${id})`} />
    <path d="M201.5 10l26 6-26 6Z" fill="var(--pp-accent)" />
    <path d="M94.5 113l16 4-16 4Z" fill="var(--pp-flower)" /><path d="M308.5 113l16 4-16 4Z" fill="var(--pp-flower)" />
  </>
}

export function Palace({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 400 300" {...hidden}><PalaceSheet /></svg>
}

export function Sun({ className }: { className?: string }) {
  const rays = Array.from({ length: 32 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2, r = i % 2 ? 40 : 50
    return (i ? 'L' : 'M') + (50 + Math.cos(a) * r).toFixed(1) + ' ' + (50 + Math.sin(a) * r).toFixed(1)
  }).join('') + 'Z'
  return <svg className={className} viewBox="0 0 100 100" {...hidden}>
    <path d={rays} fill="var(--pp-sun)" opacity=".55" />
    <circle cx="50" cy="50" r="33" fill="var(--pp-sun)" />
  </svg>
}

export function Cloud({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={className} style={style} viewBox="0 0 120 50" {...hidden}>
    <path fill="var(--pp-cloud)" d="M12 46C2 46 0 30 14 28C12 14 30 8 40 18C46 4 72 2 78 20C88 12 106 16 104 30C118 30 120 46 106 46Z" />
  </svg>
}

export function Bird({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={className} style={style} viewBox="0 0 40 20" {...hidden}>
    <path fill="var(--pp-ink)" d="M2 8C10 2 16 4 20 12C24 4 30 2 38 8C30 7 25 10 20 17C15 10 10 7 2 8Z" />
  </svg>
}

// A paper kite with a ribbon tail, for the drifting sky behind the page.
export function Kite({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={className} style={style} viewBox="0 0 60 110" {...hidden}>
    <path fill="var(--pp-flower)" d="M30 2L56 34L30 70L4 34Z" />
    <path fill="var(--pp-sun)" d="M30 2L56 34H4Z" />
    <path d="M30 70C24 80 36 88 30 98C26 104 30 108 32 110" stroke="var(--pp-ink)" strokeWidth="1.4" fill="none" opacity=".55" />
    <path fill="var(--pp-accent)" d="M27 82l6-3-1 7Z M26 96l6-2-2 6Z" />
  </svg>
}

// Three-layer vignette above each section heading. CSS moves the layers by
// different amounts (--p) so they separate as the heading scrolls past.
export function Vignette({ kind }: { kind: number }) {
  const v = kind % 3
  return <div className="pp-vignette" data-depth aria-hidden="true">
    <svg className="pp-v is-back" viewBox="0 0 200 70"><path fill="var(--pp-l1)" d="M0 70V40C30 22 56 24 80 38C104 50 130 18 160 22C178 24 190 32 200 36V70Z" /></svg>
    <svg className="pp-v is-mid" viewBox="0 0 200 70">
      {v === 0 && <path fill="var(--pp-l2)" d="M80 70V40H88V34C88 22 98 18 100 6C102 18 112 22 112 34V40H120V70Z" />}
      {v === 1 && <path fill="var(--pp-l3)" d="M62 70V52H66V70ZM64 18C76 18 78 46 64 46C50 46 52 18 64 18ZM134 70V52H138V70ZM136 12C150 12 152 46 136 46C120 46 122 12 136 12ZM98 70V44H102V70ZM100 26C108 26 110 46 100 46C90 46 92 26 100 26Z" />}
      {v === 2 && <><circle cx="100" cy="34" r="16" fill="var(--pp-sun)" /><path fill="var(--pp-cloud)" d="M64 40C58 40 58 32 66 32C66 26 76 24 80 30C84 24 94 26 92 34C98 34 98 40 92 40Z" /></>}
    </svg>
    <svg className="pp-v is-front" viewBox="0 0 200 70"><path fill="var(--pp-l4)" d="M0 70V56C24 46 46 50 70 58C96 66 120 48 150 50C172 52 186 58 200 54V70Z" /></svg>
  </div>
}

// A pull tab like the ones on pop-up book pages.
export function TabArrow() {
  return <svg className="pp-tab-arrow" viewBox="0 0 24 24" {...hidden}>
    <path d="M12 4v14M6 12l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

// The venue drawn as a little paper map: a dotted path over the hills to the palace.
export function VenueMap() {
  return <svg className="pp-map" viewBox="0 0 320 150" {...hidden}>
    <rect width="320" height="150" rx="14" fill="var(--pp-sky)" />
    <path fill="var(--pp-l1)" d="M0 150V84C40 60 80 64 120 80C160 96 200 58 250 62C280 64 304 76 320 80V150Z" />
    <svg x="170" y="40" width="120" height="90" viewBox="0 0 400 300"><PalaceSheet /></svg>
    <path fill="var(--pp-l4)" d="M0 150V112C50 98 90 106 140 116C190 126 240 104 320 108V150Z" />
    <path d="M28 140C70 120 90 138 130 126C170 114 186 114 210 112" fill="none" stroke="var(--pp-ink)" strokeWidth="2.4" strokeDasharray="1 7" strokeLinecap="round" />
    <path fill="var(--pp-accent)" d="M270 18C260 18 254 26 254 34C254 46 270 62 270 62C270 62 286 46 286 34C286 26 280 18 270 18ZM270 28A6 6 0 1 1 270 40A6 6 0 1 1 270 28Z" fillRule="evenodd" />
    <path transform="translate(36 18) scale(.6)" fill="var(--pp-cloud)" d="M12 46C2 46 0 30 14 28C12 14 30 8 40 18C46 4 72 2 78 20C88 12 106 16 104 30C118 30 120 46 106 46Z" />
  </svg>
}
