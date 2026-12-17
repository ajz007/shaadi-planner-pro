// Gond Dotwork artwork. Every creature is built from "parts": a silhouette
// that is sliced into curved bands, each band a bright colour covered with a
// fine pattern of dots, dashes, scales, chevrons or lines, then edged with a
// pale inner border and a bold outline. Colours come from CSS custom
// properties, so the same drawings serve every palette.
import { useId } from 'react'
import type { CSSProperties, ReactNode } from 'react'

type Box = [number, number, number, number]
export type Part = {
  d: string
  box: Box
  n: number
  bend?: number
  tone?: number
  pat?: number
  solid?: boolean
  cls?: string
}
export type Figure = { parts: Part[]; extras?: ReactNode; behind?: ReactNode }

const r1 = (n: number) => Math.round(n * 10) / 10
const patterns = ['dots', 'dash', 'scale', 'chev', 'lines', 'rings'] as const

// Slices a box into n vertical bands whose edges all bow the same way.
function bands([x0, y0, x1, y1]: Box, n: number, bend: number) {
  const top = y0 - 4, bottom = y1 + 4, mid = (top + bottom) / 2, w = (x1 - x0) / n
  const strips: string[] = []
  let seams = ''
  for (let i = 0; i < n; i++) {
    const a = r1(x0 + w * i), b = r1(x0 + w * (i + 1))
    strips.push(`M${a - 2} ${top}Q${a - 2 + bend} ${mid} ${a - 2} ${bottom}L${b + 1} ${bottom}Q${b + 1 + bend} ${mid} ${b + 1} ${top}Z`)
    if (i < n - 1) seams += `M${b} ${top}Q${b + bend} ${mid} ${b} ${bottom}`
  }
  return { strips, seams }
}

function Patterns({ uid }: { uid: string }) {
  return <defs>
    <pattern id={uid + 'dots'} width="9" height="9" patternUnits="userSpaceOnUse">
      <circle className="gd-mark" cx="2.25" cy="2.25" r="1.45" /><circle className="gd-mark" cx="6.75" cy="6.75" r="1.45" />
    </pattern>
    <pattern id={uid + 'dash'} width="10" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
      <path className="gd-mark-line" d="M1.5 2H6.5M6.5 5.5H11.5M-3.5 5.5H1.5" />
    </pattern>
    <pattern id={uid + 'scale'} width="10" height="8" patternUnits="userSpaceOnUse">
      <path className="gd-mark-line is-thin" d="M0 8A5 5 0 0 1 10 8M-5 4A5 5 0 0 1 5 4M5 4A5 5 0 0 1 15 4" />
    </pattern>
    <pattern id={uid + 'chev'} width="10" height="7" patternUnits="userSpaceOnUse">
      <path className="gd-mark-line" d="M0 5.5L5 1.5L10 5.5" />
    </pattern>
    <pattern id={uid + 'lines'} width="5" height="10" patternUnits="userSpaceOnUse">
      <path className="gd-mark-line is-thin" d="M2.5 0V10" />
    </pattern>
    <pattern id={uid + 'rings'} width="11" height="11" patternUnits="userSpaceOnUse">
      <circle className="gd-mark-line is-thin" cx="5.5" cy="5.5" r="2.6" /><circle className="gd-mark" cx="5.5" cy="5.5" r=".9" />
    </pattern>
  </defs>
}

function PartArt({ part, uid, index }: { part: Part; uid: string; index: number }) {
  const clip = uid + 'c' + index
  const tone = part.tone ?? 0, pat = part.pat ?? index
  const { strips, seams } = part.solid ? { strips: [], seams: '' } : bands(part.box, part.n, part.bend ?? 6)
  return <g className={'gd-part ' + (part.cls ?? '')} style={{ '--p': index } as CSSProperties}>
    <clipPath id={clip}><path d={part.d} /></clipPath>
    <g clipPath={`url(#${clip})`}>
      {part.solid ? <path className={'gd-t' + (tone % 5)} d={part.d} />
        : <g className="gd-fill">
          {strips.map((strip, i) => <g className="gd-band" key={i} style={{ '--i': i } as CSSProperties}>
            <path className={'gd-t' + ((tone + i) % 5)} d={strip} />
            <path fill={`url(#${uid}${patterns[(pat + i * 2) % patterns.length]})`} d={strip} />
          </g>)}
          <path className="gd-seam" d={seams} />
        </g>}
      <path className="gd-inner" d={part.d} />
    </g>
    <path className="gd-dots" d={part.d} />
    <path className="gd-edge" d={part.d} />
  </g>
}

// Draws one or more figures in a single SVG, sharing one set of patterns.
export function Creature({ figures, viewBox, className, style, slice }: {
  figures: { figure: Figure; transform?: string; cls?: string }[]; viewBox: string; className?: string; style?: CSSProperties; slice?: boolean
}) {
  const uid = 'gd' + useId().replace(/[^a-zA-Z0-9]/g, '')
  let n = 0
  return <svg className={'gd-creature ' + (className ?? '')} style={style} viewBox={viewBox} preserveAspectRatio={slice ? 'xMidYMid slice' : undefined}
    aria-hidden="true" focusable="false">
    <Patterns uid={uid} />
    {figures.map(({ figure, transform, cls }, f) => <g key={f} transform={transform} className={cls}>
      {figure.behind && <g className="gd-extra">{figure.behind}</g>}
      {figure.parts.map(part => <PartArt key={n} part={part} uid={uid} index={n++} />)}
      <g className="gd-extra">{figure.extras}</g>
    </g>)}
  </svg>
}

// A pointed leaf from a base point, as a whole or as the half on one side of
// its midrib, with a bounding box for the bands.
function leafPoints(x: number, y: number, len: number, w: number, deg: number, side: 1 | -1) {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
  const at = (px: number, py: number): [number, number] => [r1(x + px * c - py * s), r1(y + px * s + py * c)]
  return [at(0, 0), at(len * 0.22, side * w * 0.62), at(len * 0.72, side * w * 0.58), at(len, 0)]
}
function boxOf(points: [number, number][]): Box {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
export function leafHalves(x: number, y: number, len: number, w: number, deg: number, tone: number, pat: number, cls = ''): Part[] {
  return ([-1, 1] as const).map((side, k) => {
    const [a, c1, c2, b] = leafPoints(x, y, len, w, deg, side)
    return { d: `M${a}C${c1} ${c2} ${b}Z`, box: boxOf([a, c1, c2, b]), n: 3, bend: 3, tone: tone + k * 2, pat: pat + k, cls }
  })
}
export function wholeLeaf(x: number, y: number, len: number, w: number, deg: number, tone: number, pat: number, cls = ''): Part {
  const [a, c1, c2, b] = leafPoints(x, y, len, w, deg, -1)
  const [, d1, d2] = leafPoints(x, y, len, w, deg, 1)
  return { d: `M${a}C${c1} ${c2} ${b}C${d2} ${d1} ${a}Z`, box: boxOf([a, c1, c2, b, d1, d2]), n: 4, bend: 4, tone, pat, cls }
}

// The storyteller bird: a plump songbird with a crest and three long plumes.
export const bird: Figure = {
  parts: [
    { d: 'M150 152C172 104 230 82 282 92C264 130 224 160 172 172Z', box: [150, 82, 282, 172], n: 5, tone: 3, pat: 4, cls: 'is-far' },
    { ...wholeLeaf(134, 206, 150, 44, 164, 2, 1), cls: 'is-plume' },
    { ...wholeLeaf(134, 210, 142, 42, 142, 4, 3), cls: 'is-plume' },
    { ...wholeLeaf(140, 214, 128, 40, 118, 1, 5), cls: 'is-plume' },
    { d: 'M118 196C112 150 140 112 190 108C238 104 270 134 268 176C266 220 232 250 188 250C148 250 122 230 118 196Z', box: [112, 104, 270, 252], n: 6, tone: 0, pat: 0 },
    { d: 'M238 120C232 86 252 58 282 56C310 54 330 76 326 102C322 126 300 140 276 138C262 146 252 160 248 172C238 156 236 138 238 120Z', box: [230, 54, 330, 174], n: 4, tone: 2, pat: 1 },
    { d: 'M322 84L362 98L322 112C326 102 326 94 322 84Z', box: [322, 84, 362, 112], n: 1, tone: 2, solid: true },
    { d: 'M146 170C176 138 236 130 276 148C266 164 254 176 240 184C242 196 230 206 216 204C214 214 200 222 186 218C180 228 162 228 154 216C136 206 134 186 146 170Z', box: [134, 130, 276, 228], n: 6, tone: 1, pat: 2, cls: 'is-wing' },
  ],
  extras: <>
    <path className="gd-line" d="M188 248L180 290M212 248L216 290M166 296L180 290L188 298M204 297L216 290L228 296" />
    <path className="gd-line" d="M266 60C258 40 264 24 278 14M282 56C286 36 300 26 318 24M296 62C308 48 322 44 338 46" />
    <circle className="gd-tip" cx="278" cy="14" r="6" /><circle className="gd-tip" cx="318" cy="24" r="6" /><circle className="gd-tip" cx="338" cy="46" r="6" />
    <circle className="gd-eye" cx="298" cy="90" r="11" /><circle className="gd-pupil" cx="300" cy="90" r="5.5" />
    {[[21, 238], [47, 278], [93, 302]].map(([x, y], i) => <g key={i}>
      <circle className="gd-eye" cx={x} cy={y} r="11" /><circle className={'gd-t' + ((i + 3) % 5) + ' gd-ring'} cx={x} cy={y} r="5.5" />
    </g>)}
  </>,
}

export const deer: Figure = {
  behind: <>
    <path className="gd-legs" d="M78 132L66 200M98 140L96 204M172 132L180 202M190 124L202 196" />
    <path className="gd-legs is-inner" d="M77 140L68 194M97 146L96 198M173 140L179 196M191 132L200 190" />
  </>,
  parts: [
    { d: 'M54 96C40 86 30 96 34 108C42 104 48 104 54 108Z', box: [30, 86, 56, 110], n: 1, tone: 4, solid: true },
    { d: 'M50 96C52 72 82 62 120 64C158 66 186 70 196 92C204 112 194 136 166 140C130 146 86 146 64 136C50 128 48 112 50 96Z', box: [48, 62, 204, 146], n: 7, bend: 10, tone: 3, pat: 2 },
    { d: 'M174 84C178 62 186 44 196 32C204 24 216 22 228 28L248 42C250 48 246 52 240 52L222 54C214 66 210 82 204 102Z', box: [174, 22, 250, 102], n: 4, bend: 4, tone: 1, pat: 0 },
    { d: 'M200 32C190 22 188 12 192 6C204 10 208 20 206 30Z', box: [188, 6, 208, 32], n: 1, tone: 2, solid: true },
  ],
  extras: <>
    <path className="gd-line" d="M210 26C208 10 214 -2 228 -10M212 12C202 4 198 -4 200 -14M220 2C226 -4 236 -4 244 -10" />
    <circle className="gd-tip" cx="228" cy="-10" r="4.5" /><circle className="gd-tip" cx="200" cy="-14" r="4.5" /><circle className="gd-tip" cx="244" cy="-10" r="4.5" />
    <circle className="gd-eye" cx="226" cy="38" r="6" /><circle className="gd-pupil" cx="227" cy="38" r="3" />
    <path className="gd-line" d="M60 202H74M90 206H104M174 204H188M196 198H210" />
  </>,
}

export const fish: Figure = {
  parts: [
    { d: 'M50 70L8 30C18 52 18 88 8 110Z', box: [8, 30, 50, 110], n: 3, bend: 3, tone: 2, pat: 4 },
    { d: 'M108 30C118 10 140 4 158 10C150 20 148 28 148 34Z', box: [108, 4, 158, 34], n: 2, bend: 2, tone: 4, pat: 1 },
    { d: 'M118 110C124 126 140 132 154 130C148 122 146 116 148 108Z', box: [118, 108, 154, 132], n: 2, bend: 2, tone: 4, pat: 1 },
    { d: 'M40 70C70 22 150 14 200 60C206 66 206 74 200 80C150 126 70 118 40 70Z', box: [40, 18, 176, 122], n: 6, bend: 8, tone: 0, pat: 2 },
    { d: 'M174 39C162 56 162 84 174 101C186 94 194 88 200 80C206 74 206 66 200 60C194 52 186 45 174 39Z', box: [162, 39, 206, 101], n: 1, tone: 1, solid: true },
  ],
  extras: <>
    <circle className="gd-eye" cx="186" cy="64" r="8" /><circle className="gd-pupil" cx="188" cy="64" r="4" />
    <path className="gd-line is-thin" d="M196 84C192 86 188 86 184 84" />
  </>,
}

const fan = [-168, -136, -106, -74, -44, -12]
export const tree: Figure = {
  behind: <>
    <path className="gd-trunk" d="M104 262C112 222 114 190 108 150L134 150C128 190 130 222 138 262Z" />
    <path className="gd-line" d="M118 196C104 186 92 186 80 192M124 212C138 202 150 202 162 208M84 262H158" />
    <circle className="gd-tip" cx="80" cy="192" r="5" /><circle className="gd-tip" cx="162" cy="208" r="5" />
  </>,
  parts: [
    ...fan.flatMap((deg, i) => leafHalves(121, 156, i === 0 || i === 5 ? 92 : 108, 56, deg, i, i + 1, 'is-leaf')),
    { d: 'M100 156C100 140 110 132 121 132C132 132 142 140 142 156C142 168 132 176 121 176C110 176 100 168 100 156Z', box: [100, 132, 142, 176], n: 1, tone: 2, solid: true },
  ],
  extras: <>
    {fan.map((deg, i) => {
      const r = (deg * Math.PI) / 180, len = i === 0 || i === 5 ? 92 : 108
      return <path key={i} className="gd-line is-thin" d={`M121 156L${r1(121 + Math.cos(r) * len)} ${r1(156 + Math.sin(r) * len)}`} />
    })}
    <circle className="gd-eye" cx="121" cy="154" r="9" /><circle className="gd-pupil" cx="121" cy="154" r="4" />
  </>,
}

// A wavy branch for each day of functions, with three sprigs.
export const bough: Figure = {
  parts: [
    wholeLeaf(140, 30, 46, 24, -62, 4, 1), wholeLeaf(318, 40, 46, 24, 64, 1, 3), wholeLeaf(470, 30, 46, 24, -116, 2, 5),
    wholeLeaf(52, 32, 36, 20, -128, 3, 0), wholeLeaf(560, 38, 36, 20, 54, 0, 2),
    { d: 'M14 28C80 8 160 38 240 24C320 10 400 36 480 24C530 16 566 20 588 24C600 27 600 46 588 48C566 44 530 42 480 48C400 60 320 34 240 48C160 62 80 32 14 50C2 46 2 32 14 28Z',
      box: [0, 8, 600, 62], n: 18, bend: 3, tone: 0, pat: 0 },
  ],
}

// Bright sawtooth border between chapters.
export function Sawtooth({ className }: { className?: string }) {
  const uid = 'gds' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return <svg className={'gd-saw ' + (className ?? '')} aria-hidden="true" focusable="false" width="100%" height="26">
    <defs>
      <pattern id={uid} width="48" height="26" patternUnits="userSpaceOnUse">
        <path className="gd-t0" d="M0 24L12 4L24 24Z" /><path className="gd-t1" d="M24 24L36 4L48 24Z" />
        <path className="gd-saw-edge" d="M0 24L12 4L24 24L36 4L48 24" />
        <circle className="gd-saw-dot" cx="12" cy="17" r="2" /><circle className="gd-saw-dot" cx="36" cy="17" r="2" />
        <circle className="gd-saw-dot is-top" cx="24" cy="5" r="2.2" /><circle className="gd-saw-dot is-top" cx="0" cy="5" r="2.2" /><circle className="gd-saw-dot is-top" cx="48" cy="5" r="2.2" />
      </pattern>
    </defs>
    <rect width="100%" height="26" fill={`url(#${uid})`} />
  </svg>
}
