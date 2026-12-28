// Artwork for Goan Tiles, all drawn in code. Tile patterns are single-colour
// SVG drawings used as CSS masks, so one drawing serves every palette: the
// glaze is the element's background and the paint is a masked layer above it.
import { useId } from 'react'
import type { CSSProperties } from 'react'

const f = (n: number) => Math.round(n * 10) / 10
const rad = (deg: number) => deg * Math.PI / 180

// A lens-shaped petal from radius r0 to r1 around (cx, cy), pointing at angle.
function petal(cx: number, cy: number, angle: number, r0: number, r1: number, w: number) {
  const ux = Math.cos(rad(angle)), uy = Math.sin(rad(angle)), nx = -uy, ny = ux
  const bx = cx + ux * r0, by = cy + uy * r0, tx = cx + ux * r1, ty = cy + uy * r1
  const mx = (bx + tx) / 2, my = (by + ty) / 2
  return `M${f(bx)} ${f(by)}Q${f(mx + nx * w)} ${f(my + ny * w)} ${f(tx)} ${f(ty)}Q${f(mx - nx * w)} ${f(my - ny * w)} ${f(bx)} ${f(by)}Z`
}
const petals = (cx: number, cy: number, angles: number[], r0: number, r1: number, w: number) =>
  angles.map(a => petal(cx, cy, a, r0, r1, w)).join('')
const ring = (n: number, start = 0) => Array.from({ length: n }, (_, i) => start + i * 360 / n)
const fill = (d: string) => `<path d='${d}'/>`
const line = (d: string, w = 3) => `<path d='${d}' fill='none' stroke='#000' stroke-width='${w}' stroke-linecap='round'/>`
const dot = (x: number, y: number, r: number) => `<circle cx='${f(x)}' cy='${f(y)}' r='${r}'/>`

// The wall pattern: a quarter of a large rosette sits on the bottom-right
// corner. Turned 0, 90, 180 and 270 degrees across a 2 × 2 block, four tiles
// compose whole rosettes at every junction, as a real tile wall does.
const rosette = [
  dot(100, 100, 14),
  line('M76 100A24 24 0 0 1 100 76'),
  fill(petals(100, 100, [196, 225, 254], 28, 60, 9)),
  ...[183, 210, 240, 267].map(a => dot(100 + Math.cos(rad(a)) * 66, 100 + Math.sin(rad(a)) * 66, 2.6)),
  line('M50 100A50 50 0 0 1 100 50', 2.4),
  dot(0, 0, 9),
  line('M18 0A18 18 0 0 1 0 18', 2.4),
  line('M50 0A50 50 0 0 1 0 50', 2.4),
  fill(petals(34, 34, [45, 135, 225, 315], 3, 13, 4.5)),
  dot(34, 34, 2.6),
  fill(petal(100, 0, 135, 4, 26, 7) + petal(0, 100, 315, 4, 26, 7)),
  dot(100, 0, 6), dot(0, 100, 6),
  fill(petal(30, 70, 135, 0, 14, 4) + petal(70, 30, 315, 0, 14, 4)),
].join('')

// A calmer eight-point star for the wall around the panel.
const star = [
  `<path d='M32 32H68V68H32ZM50 24.5L75.5 50L50 75.5L24.5 50Z' fill='none' stroke='#000' stroke-width='2.6' stroke-linejoin='round'/>`,
  dot(50, 50, 7),
  fill(petals(50, 50, ring(4, 45), 9, 20, 4)),
  dot(0, 0, 13), dot(100, 0, 13), dot(0, 100, 13), dot(100, 100, 13),
  fill('M50 0L56 8L50 16L44 8ZM50 100L56 92L50 84L44 92ZM0 50L8 44L16 50L8 56ZM100 50L92 44L84 50L92 56Z'),
].join('')

// The panel border: a running vine between two rules, drawn for the top edge.
const edge = [
  line('M0 8H100M0 92H100', 4),
  line('M0 18H100M0 82H100', 1.8),
  line('M0 50C20 26 30 26 50 50S80 74 100 50', 3.4),
  fill(petal(25, 36, 250, 0, 15, 5) + petal(75, 64, 70, 0, 15, 5)),
  fill(petals(50, 50, ring(6, 0), 3, 11, 3.6)),
  dot(50, 50, 3),
  dot(9, 64, 2.4), dot(91, 36, 2.4),
].join('')

// The panel corner: a framed flower that joins the border rules.
const corner = [
  line('M8 8H92V92H8Z', 4),
  line('M18 18H82V82H18Z', 1.8),
  fill(petals(50, 50, ring(8, 22.5), 6, 26, 6)),
  dot(50, 50, 6),
  line('M18 18L30 30M82 18L70 30M18 82L30 70M82 82L70 70', 2),
].join('')

// Plain glaze inside a panel: tiny quarter dots that meet at the joints.
const glaze = [dot(0, 0, 4.5), dot(100, 0, 4.5), dot(0, 100, 4.5), dot(100, 100, 4.5)].join('')

// A countdown tile: a double frame with fans in the corners, clear in the middle.
const count = [
  line('M7 7H93V93H7Z', 3),
  line('M14 14H86V86H14Z', 1.2),
  fill(petal(7, 7, 45, 0, 20, 6) + petal(93, 7, 135, 0, 20, 6) + petal(93, 93, 225, 0, 20, 6) + petal(7, 93, 315, 0, 20, 6)),
].join('')

// Small edge pattern for the borders of plaques and cards.
const band = [
  line('M0 9H100M0 91H100', 6),
  `<path fill-rule='evenodd' d='M50 20L80 50L50 80L20 50ZM50 38A12 12 0 1 0 50.1 38Z'/>`,
  dot(0, 50, 14), dot(100, 50, 14),
].join('')
const bandCorner = [line('M9 9H91V91H9Z', 6), dot(50, 50, 22)].join('')

// Hidden patterns behind the tiles that turn when tapped. Flowers and houses only.
const frame = line('M6 6H94V94H6Z', 2)
const hidden = [
  frame + fill(petals(50, 50, ring(8, 0), 8, 36, 9)) + dot(50, 50, 8),
  frame + dot(50, 50, 15) + fill(ring(12, 0).map(a => petal(50, 50, a, 20, 38, 3.2)).join('')),
  frame + line('M28 82C44 62 56 44 72 18', 3) + fill([[40, 66, 200], [46, 56, 330], [56, 42, 190], [62, 32, 320], [70, 22, 260]]
    .map(([x, y, a]) => petal(x, y, a, 0, 17, 5.5)).join('')),
  frame + fill('M50 80C22 60 16 46 22 34C28 22 44 22 50 36C56 22 72 22 78 34C84 46 78 60 50 80Z'),
  frame + line('M30 84V44A20 20 0 0 1 70 44V84Z', 3) + line('M50 30V84M30 52H70M30 66H70M40 26V84M60 26V84', 1.4),
  frame + line('M22 84V46H78V84ZM16 46L50 22L84 46', 3) + line('M42 84V66A8 8 0 0 1 58 66V84M28 54H38V64H28ZM62 54H72V64H62Z', 2),
]

const uri = (body: string, rotate = 0) => `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><g transform='rotate(${rotate} 50 50)'>${body}</g></svg>`)}")`

// Every pattern as a CSS custom property on the template's root.
export const tileVars = {
  '--az-p-rosette': uri(rosette), '--az-p-star': uri(star), '--az-p-glaze': uri(glaze), '--az-p-corner': uri(corner), '--az-p-count': uri(count),
  '--az-p-edge-h': uri(edge), '--az-p-edge-v': uri(edge, 90),
  '--az-p-band-h': uri(band), '--az-p-band-v': uri(band, 90), '--az-p-band-c': uri(bandCorner),
  ...Object.fromEntries(hidden.map((body, i) => ['--az-p-h' + i, uri(body)])),
} as CSSProperties
export const hiddenCount = hidden.length

// Rotation for the wall pattern so that each 2 × 2 block makes a whole rosette.
export const rosetteTurn = (row: number, col: number) => (row % 2 ? (col % 2 ? 180 : 270) : (col % 2 ? 90 : 0))

// A seeded random sequence, so the drawings are the same on every render.
function seeded(seed: number) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

function Blossom({ x, y, r, tone, turn }: { x: number; y: number; r: number; tone: number; turn: number }) {
  return <g transform={`translate(${f(x)} ${f(y)}) rotate(${f(turn)})`} className={'az-bloom is-' + tone}>
    {[0, 120, 240].map(a => <ellipse key={a} cx="0" cy={-r * .62} rx={r * .62} ry={r * .7} transform={`rotate(${a})`} />)}
    <circle r={r * .22} className="az-bloom-eye" />
  </g>
}

// A spray of bougainvillea along a curving branch.
export function Bougainvillea({ className, seed = 7, style }: { className?: string; seed?: number; style?: CSSProperties }) {
  const random = seeded(seed)
  const along = (t: number) => {
    // The branch: a gentle curve from the top-left corner.
    const x = 6 + 190 * t, y = 8 + 120 * t * t + 30 * t
    return [x, y]
  }
  const leaves = Array.from({ length: 20 }, () => {
    const t = Math.pow(random(), 1.3)
    const [x, y] = along(t)
    return { x: x + (random() - .5) * 46 * (1 - t * .5), y: y + (random() - .5) * 40 * (1 - t * .5), a: random() * 360, s: 8 + random() * 6 }
  })
  const blooms = Array.from({ length: 42 }, () => {
    const t = Math.pow(random(), 1.6)
    const [x, y] = along(t)
    const spread = 44 * (1 - t * .6)
    return { x: x + (random() - .5) * spread * 2, y: y + (random() - .5) * spread * 1.6, r: 6 + random() * 6 * (1 - t * .45), tone: 1 + Math.floor(random() * 3), turn: random() * 120 }
  })
  return <svg className={className} style={style} viewBox="0 0 220 220" aria-hidden="true" focusable="false">
    <path className="az-branch" d="M-4 4C40 20 70 40 100 70S160 140 200 190" />
    <path className="az-branch is-thin" d="M60 34C80 20 100 16 124 20M120 92C140 84 160 88 176 100" />
    {leaves.map((leaf, i) => <path key={i} className="az-leaf" transform={`translate(${f(leaf.x)} ${f(leaf.y)}) rotate(${f(leaf.a)}) scale(${f(leaf.s / 10)})`}
      d="M0 0Q8 -8 18 0Q8 8 0 0Z" />)}
    {blooms.map((bloom, i) => <Blossom key={i} {...bloom} />)}
  </svg>
}

// The balcão: the porch with built-in seats either side of the front steps,
// in front of an arched doorway.
export function Balcao({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const side = <>
    <rect className="az-b-back" x="58" y="150" width="150" height="40" />
    <rect className="az-b-trim" x="52" y="142" width="160" height="10" rx="2" />
    <path className="az-b-trim" d="M206 142C222 142 230 156 223 170C219 178 212 178 212 186V190H204V142Z" />
    <rect className="az-b-trim" x="44" y="188" width="176" height="10" rx="2" />
    <rect fill={`url(#${id}t)`} x="52" y="198" width="160" height="34" />
    <rect className="az-b-shade" x="52" y="198" width="160" height="4" />
    <rect className="az-b-trim" x="12" y="100" width="40" height="132" />
    <rect className="az-b-line" x="19" y="112" width="26" height="108" rx="2" />
    <rect className="az-b-trim" x="6" y="90" width="52" height="12" rx="2" />
    <rect className="az-b-trim" x="16" y="82" width="32" height="10" rx="2" />
    <circle className="az-b-trim" cx="32" cy="66" r="15" />
    <circle className="az-b-line" cx="32" cy="66" r="9" />
    <rect fill={`url(#${id}s)`} x="0" y="232" width="222" height="18" />
  </>
  return <svg className={className} viewBox="0 0 600 250" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id + 't'} width="17" height="17" patternUnits="userSpaceOnUse">
        <rect width="17" height="17" className="az-b-glaze" />
        <path d="M8.5 1.5L15.5 8.5L8.5 15.5L1.5 8.5Z" className="az-b-paint" />
        <circle cx="8.5" cy="8.5" r="2.2" className="az-b-glaze" />
        <path d="M0 0H17V17" fill="none" className="az-b-grout" />
      </pattern>
      <pattern id={id + 's'} width="18" height="14" patternUnits="userSpaceOnUse">
        <rect width="18" height="14" className="az-b-stone" />
        <circle cx="4" cy="4" r="1.6" className="az-b-pore" /><circle cx="12" cy="9" r="2" className="az-b-pore" /><circle cx="15" cy="3" r="1" className="az-b-pore" />
      </pattern>
    </defs>
    <path className="az-b-trim" d="M222 204V92A78 78 0 0 1 378 92V204Z" />
    <path className="az-b-line" d="M230 204V93A70 70 0 0 1 370 93V204" />
    <path className="az-b-door" d="M240 204V94A60 60 0 0 1 360 94V204Z" />
    <path className="az-b-fan" d="M240 94A60 60 0 0 1 360 94Z" />
    <path className="az-b-muntin" d="M300 94V34M300 94L258 52M300 94L342 52M300 94L240 94M300 94L360 94" />
    <rect className="az-b-trim" x="238" y="92" width="124" height="6" />
    <path className="az-b-panel" d="M248 108H294V150H248ZM306 108H352V150H306ZM248 160H294V198H248ZM306 160H352V198H306Z" />
    <path className="az-b-line is-door" d="M300 98V204" />
    <circle className="az-b-knob" cx="292" cy="156" r="3" /><circle className="az-b-knob" cx="308" cy="156" r="3" />
    <g>{side}</g>
    <g transform="translate(600 0) scale(-1 1)">{side}</g>
    <rect className="az-b-step" x="236" y="204" width="128" height="14" />
    <rect className="az-b-step is-2" x="228" y="218" width="144" height="14" />
    <rect className="az-b-step" x="220" y="232" width="160" height="18" />
  </svg>
}

// An oyster-shell window: a fanlight of radiating bars over small
// translucent panes, in a white frame.
export function ShellWindow({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  return <svg className={className} viewBox="0 0 120 176" aria-hidden="true" focusable="false">
    <path className="az-w-frame" d="M6 172V62A54 54 0 0 1 114 62V172Z" />
    <clipPath id={id}><path d="M18 164V70H102V164Z" /></clipPath>
    <path className="az-w-pane" d="M18 164V64A42 42 0 0 1 102 64V164Z" />
    <path className="az-w-fan" d="M60 64L60 22M60 64L30 34M60 64L90 34M60 64L21 50M60 64L99 50" />
    <g className="az-w-lattice" clipPath={`url(#${id})`}>
      {[32, 46, 74, 88].map(x => <path key={x} d={`M${x} 70V164`} />)}
      {[84, 98, 126, 140, 154].map(y => <path key={y} d={`M14 ${y}H106`} />)}
    </g>
    <path className="az-w-frame" d="M18 64H102V70H18ZM57 70H63V164H57ZM18 109H102V115H18Z" />
    <path className="az-w-mould" d="M6 62A54 54 0 0 1 114 62" />
    <rect className="az-w-sill" x="0" y="166" width="120" height="10" rx="2" />
  </svg>
}
