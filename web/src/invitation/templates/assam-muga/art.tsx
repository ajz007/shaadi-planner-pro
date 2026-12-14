// Muga & Gamosa artwork, all drawn in code. Woven motifs are pixel grids,
// the way a handloom builds them: '#' is the main thread (red or maroon), '+'
// the second thread (gold). Every grid row is its own group, so a band can be
// revealed one weft row at a time.
import { useId } from 'react'
import type { CSSProperties } from 'react'

const grids = {
  bird: [
    '..........#....',
    '.........###...',
    '.........#+###.',
    '..........##...',
    '#.........##...',
    '##.......###...',
    '###....#####...',
    '.###.#######...',
    '..#+#+#+###....',
    '...#######.....',
    '.....#..#......',
    '....##.##......',
  ],
  flower: [
    '....#.#....',
    '.....#.....',
    '.#..###..#.',
    '..#.#+#.#..',
    '...##+##...',
    '.###+++###.',
    '...##+##...',
    '..#.#+#.#..',
    '.#..###..#.',
    '.....#.....',
    '....#.#....',
  ],
  diamond: [
    '....#....',
    '...#+#...',
    '..#+.+#..',
    '.#+.#.+#.',
    '#+.#+#.+#',
    '.#+.#.+#.',
    '..#+.+#..',
    '...#+#...',
    '....#....',
  ],
  rhino: [
    '......######........',
    '....##########.#....',
    '...#############...#',
    '..###############.##',
    '.##############+####',
    '.+#+#+#+#+#+#######.',
    '..###############...',
    '..###..##...##..##..',
    '..##...##...##..##..',
  ],
  deer: [
    '...........#.#',
    '..........#.#.',
    '...........##.',
    '..........####',
    '..........##..',
    '..........##..',
    '.#########+#..',
    '#####+#+####..',
    '.##########...',
    '.#.#....#.#...',
    '.#.#....#.#...',
    '.#.#....#.#...',
  ],
  tea: [
    '....#....',
    '...###...',
    '..##+##..',
    '..#+++#..',
    '..##+##..',
    '#..#+#..#',
    '##..#..##',
    '+##.#.##+',
    '.+#####+.',
    '....#....',
    '....#....',
  ],
  xorai: [
    '......#......',
    '.....###.....',
    '...#######...',
    '..#+#+#+#+#..',
    '#############',
    '.###########.',
    '...#######...',
    '.....###.....',
    '......#......',
    '.....###.....',
    '..#########..',
  ],
}
export type Motif = keyof typeof grids

const digitGrids = [
  ['###', '#.#', '#.#', '#.#', '###'], ['.#.', '##.', '.#.', '.#.', '###'], ['###', '..#', '###', '#..', '###'],
  ['###', '..#', '.##', '..#', '###'], ['#.#', '#.#', '###', '..#', '..#'], ['###', '#..', '###', '..#', '###'],
  ['###', '#..', '###', '#.#', '###'], ['###', '..#', '.#.', '.#.', '.#.'], ['###', '#.#', '###', '#.#', '###'],
  ['###', '#.#', '###', '..#', '###'],
]

// One small square per thread crossing, with a hairline gap so the grid reads as cloth.
function cells(row: string, y: number, char: string, flip: boolean, dx = 0) {
  let d = ''
  for (let x = 0; x < row.length; x++) {
    if (row[x] !== char) continue
    const cx = (flip ? row.length - 1 - x : x) + dx
    d += `M${cx + .08} ${y + .08}h.84v.84h-.84z`
  }
  return d
}

export function Weave({ motif, flip = false, className }: { motif: Motif; flip?: boolean; className?: string }) {
  const grid = grids[motif]
  const cols = grid[0].length
  return <svg className={'am-weave ' + (className ?? '')} viewBox={`0 0 ${cols} ${grid.length}`} shapeRendering="crispEdges"
    style={{ '--c': cols, '--h': grid.length } as CSSProperties} aria-hidden="true" focusable="false">
    {grid.map((row, y) => <g className="am-row" key={y} style={{ '--r': y } as CSSProperties}>
      <path className="am-thread" d={cells(row, y, '#', flip)} />
      {row.includes('+') && <path className="am-thread is-gold" d={cells(row, y, '+', flip)} />}
    </g>)}
  </svg>
}

export function Digits({ value }: { value: number }) {
  const text = String(Math.min(99, value)).padStart(2, '0')
  return <svg className="am-digits" viewBox="0 0 7 5" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    {[0, 1, 2, 3, 4].map(y => <path key={y} className="am-thread"
      d={[...text].map((digit, i) => cells(digitGrids[Number(digit)][y], y, '#', false, i * 4)).join('')} />)}
  </svg>
}

// A gamosa border: red stripes framing a row of woven motifs.
export function Band({ motifs, className, live, reveal = true }: { motifs: [Motif, boolean?][]; className?: string; live?: boolean; reveal?: boolean }) {
  return <div className={'am-band ' + (className ?? '') + (live ? ' is-in' : '')} data-reveal={reveal && !live ? '' : undefined} aria-hidden="true">
    <span className="am-stripes" />
    <div className="am-band-row">{motifs.map(([motif, flip], i) => <Weave key={i} motif={motif} flip={!!flip} />)}</div>
    <span className="am-stripes is-low" />
  </div>
}

function Brass({ id }: { id: string }) {
  return <defs>
    <linearGradient id={id + 'b'} x1="0" x2="1">
      <stop offset="0" stopColor="var(--am-brass-deep)" /><stop offset=".32" stopColor="var(--am-brass-light)" />
      <stop offset=".55" stopColor="var(--am-brass)" /><stop offset="1" stopColor="var(--am-brass-deep)" />
    </linearGradient>
    <linearGradient id={id + 'r'} x1="0" x2="1">
      <stop offset="0" stopColor="var(--am-brass)" /><stop offset=".45" stopColor="var(--am-brass-light)" /><stop offset="1" stopColor="var(--am-brass)" />
    </linearGradient>
  </defs>
}

// The footed brass tray (xorai) that gifts and the gamosa are offered on.
export function Xorai({ className, lid }: { className?: string; lid?: boolean }) {
  const id = useId().replace(/:/g, '')
  const b = `url(#${id}b)`, r = `url(#${id}r)`
  return <svg className={'am-xorai ' + (className ?? '')} viewBox={lid ? '0 -36 200 206' : '0 0 200 170'} aria-hidden="true" focusable="false">
    <Brass id={id} />
    {lid && <g>
      <path d="M100-34L104-22H96Z" fill={r} />
      <ellipse cx="100" cy="-20" rx="6" ry="3" fill={b} />
      <path d="M100-18C110-18 112-8 110 0H90C88-8 90-18 100-18Z" fill={b} />
      <ellipse cx="100" cy="1" rx="13" ry="3.5" fill={r} />
      <path d="M100 4C66 4 44 26 38 56H162C156 26 134 4 100 4Z" fill={b} />
      <path d="M52 34Q100 22 148 34M44 48Q100 36 156 48" fill="none" stroke="var(--am-brass-light)" strokeWidth="1.6" opacity=".75" />
      <path d="M60 41Q100 31 140 41" fill="none" stroke="var(--am-brass-deep)" strokeWidth="1.2" opacity=".6" strokeDasharray="3 4" />
    </g>}
    <path d="M8 58Q100 108 192 58Z" fill={b} />
    <ellipse cx="100" cy="58" rx="92" ry="10" fill={r} />
    <ellipse cx="100" cy="58" rx="80" ry="6" fill="var(--am-brass-deep)" opacity=".35" />
    <path d="M86 80h28l-5 14H91Z" fill={b} />
    <ellipse cx="100" cy="96" rx="17" ry="5" fill={r} />
    <path d="M92 100h16l4 30H88Z" fill={b} />
    <ellipse cx="100" cy="132" rx="21" ry="5" fill={r} />
    <path d="M58 162Q66 140 100 134Q134 140 142 162Z" fill={b} />
    <ellipse cx="100" cy="162" rx="44" ry="6.5" fill={r} />
    <path d="M72 150Q100 140 128 150" fill="none" stroke="var(--am-brass-light)" strokeWidth="1.4" opacity=".7" />
  </svg>
}

// The stem and foot alone, set under a card so the card sits like a gift on a tray.
export function XoraiFoot({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const b = `url(#${id}b)`, r = `url(#${id}r)`
  return <svg className={'am-foot ' + (className ?? '')} viewBox="0 0 140 74" aria-hidden="true" focusable="false">
    <Brass id={id} />
    <path d="M52 0h36l-7 14H59Z" fill={b} />
    <ellipse cx="70" cy="16" rx="18" ry="4.5" fill={r} />
    <path d="M62 19h16l4 26H58Z" fill={b} />
    <ellipse cx="70" cy="46" rx="22" ry="4.5" fill={r} />
    <path d="M26 68Q34 52 70 48Q106 52 114 68Z" fill={b} />
    <ellipse cx="70" cy="68" rx="46" ry="5.5" fill={r} />
  </svg>
}

// A gamosa folded in a neat stack, its woven end on top.
export function FoldedGamosa({ className }: { className?: string }) {
  const slab = (x: number, y: number, w: number, h: number) => <g>
    <rect x={x} y={y} width={w} height={h} rx="3" className="am-fold" />
    <rect x={x} y={y + 3} width={w} height="3" className="am-fold-red" />
    <rect x={x} y={y + 8} width={w} height="1.2" className="am-fold-red" />
    <rect x={x} y={y + h - 9} width={w} height="1.2" className="am-fold-red" />
    <rect x={x} y={y + h - 6} width={w} height="3" className="am-fold-red" />
  </g>
  return <svg className={'am-folded ' + (className ?? '')} viewBox="0 0 160 92" aria-hidden="true" focusable="false">
    {slab(6, 56, 148, 32)}
    {slab(14, 30, 132, 30)}
    {slab(22, 4, 116, 30)}
    <svg x="70" y="12" width="20" height="14" viewBox="0 0 11 11" shapeRendering="crispEdges" className="am-folded-motif">
      {grids.flower.map((row, y) => <g key={y}><path className="am-thread" d={cells(row, y, '#', false)} />
        <path className="am-thread is-gold" d={cells(row, y, '+', false)} /></g>)}
    </svg>
    {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <path key={i} className="am-fold-fringe" d={`M${140 + (i % 2) * 3} ${36 + i * 6}l${8 + (i % 3) * 2} ${1 + (i % 2)}`} />)}
  </svg>
}

// A tea sprig: two leaves and a bud.
export function TeaSprig({ className, style }: { className?: string; style?: CSSProperties }) {
  return <svg className={'am-tea ' + (className ?? '')} style={style} viewBox="0 0 120 150" aria-hidden="true" focusable="false">
    <path className="am-tea-stem" d="M62 148C60 112 58 80 60 40" />
    <path className="am-tea-leaf" d="M60 96C34 98 10 84 4 58C28 56 52 70 60 96Z" />
    <path className="am-tea-vein" d="M58 94C40 86 24 74 10 60" />
    <path className="am-tea-leaf is-b" d="M61 74C82 70 104 52 112 26C86 28 64 46 61 74Z" />
    <path className="am-tea-vein" d="M62 72C78 62 94 46 108 30" />
    <path className="am-tea-bud" d="M60 44C50 32 52 12 62 2C70 14 70 32 60 44Z" />
    <path className="am-tea-vein" d="M60 42C59 30 60 18 62 6" />
  </svg>
}

// Rolling tea-garden hills with rows of bushes and shade trees.
export function TeaHills({ className }: { className?: string }) {
  return <svg className={'am-hills ' + (className ?? '')} viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <circle className="am-hills-sun" cx="300" cy="48" r="26" />
    <path className="am-hills-far" d="M0 92C60 60 120 58 190 80S320 56 400 72V150H0Z" />
    <g className="am-shade"><path d="M86 70v-18M84 54c-12-2-16-10-6-14 4-6 14-6 18 0 10 2 8 12-4 14Z" />
      <path d="M262 64v-16M260 50c-10-2-14-8-6-12 4-5 12-5 15 0 9 2 7 10-3 12Z" /></g>
    <path className="am-hills-near" d="M0 112C80 84 160 88 230 104S350 96 400 100V150H0Z" />
    <g className="am-bushes"><path d="M-10 122C80 98 160 104 230 116S350 110 410 112" /><path d="M-10 134C80 112 160 116 230 128S350 122 410 124" />
      <path d="M-10 146C80 126 160 128 230 140S350 134 410 136" /></g>
  </svg>
}
