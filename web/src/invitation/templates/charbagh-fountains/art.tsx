// Charbagh Garden artwork, drawn freshly in code: a quartered garden seen from
// above, fountain basins, parterres, cypresses and pietra-dura style inlay.
// Colours come from the palette tokens, so every piece follows the palette.
import type { CSSProperties } from 'react'

const v = (name: string) => `var(--ch-${name})`
const fill = (name: string, opacity?: number): CSSProperties => ({ fill: v(name), opacity })
const line = (name: string, width: number, extra: CSSProperties = {}): CSSProperties => ({ fill: 'none', stroke: v(name), strokeWidth: width, ...extra })

// Points of a regular octagon with flat sides facing up, down, left and right.
function octagon(cx: number, cy: number, r: number) {
  return Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI / 4) * i + Math.PI / 8
    return (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1)
  }).join(' ')
}

function Bed({ x, y, size }: { x: number; y: number; size: number }) {
  const s = size / 120
  return <g transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="2" y="2" width="116" height="116" rx="3" style={{ ...fill('bed'), stroke: v('leaf'), strokeWidth: 3 }} />
    <rect x="13" y="13" width="94" height="94" style={line('leaf-2', 2, { strokeDasharray: '1 5', strokeLinecap: 'round' })} />
    <polygon points="60,22 98,60 60,98 22,60" style={{ ...fill('leaf-2', 0.55), stroke: v('leaf'), strokeWidth: 1.5 }} />
    <rect x="47" y="47" width="26" height="26" style={fill('bloom-2')} />
    <rect x="47" y="47" width="26" height="26" transform="rotate(45 60 60)" style={fill('bloom-2')} />
    <circle cx="60" cy="60" r="7" style={fill('bloom')} />
    {[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
      const a = (Math.PI / 4) * i
      return <circle key={i} cx={60 + Math.cos(a) * 29} cy={60 + Math.sin(a) * 29} r="3.6" style={fill(i % 2 ? 'marble' : 'bloom')} />
    })}
    {[[15, 15], [105, 15], [15, 105], [105, 105]].map(([cx, cy]) => <g key={cx + '-' + cy}>
      <circle cx={cx} cy={cy} r="10" style={fill('cypress')} />
      <circle cx={cx - 3} cy={cy - 3} r="4" style={fill('leaf-2', 0.8)} />
    </g>)}
  </g>
}

// A flowerbed seen from above: hedge, diamond, star bed and four trees.
export function Parterre({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 120 120" aria-hidden="true"><Bed x={0} y={0} size={120} /></svg>
}

// The whole garden from above. The opening animates the water, the jets and
// the pavilion roof through the classes it carries.
export function GardenPlan({ className }: { className?: string }) {
  const jets: [number, number, number][] = []
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    [96, 132, 166].forEach((d, i) => jets.push([200 + dx * d, 200 + dy * d, i]))
  }
  const roofSide = 74 * Math.sin(Math.PI / 8), roofDepth = 74 * Math.cos(Math.PI / 8)
  return <svg className={className} viewBox="0 0 400 400" aria-hidden="true">
    <rect x="0" y="0" width="400" height="400" rx="6" style={fill('stone-deep')} />
    <rect x="7" y="7" width="386" height="386" rx="3" style={fill('stone')} />
    <rect x="13.5" y="13.5" width="373" height="373" style={line('marble', 1.6, { strokeDasharray: '7 5' })} />
    <rect x="20" y="20" width="360" height="360" style={fill('walk')} />
    {[[28, 28], [222, 28], [28, 222], [222, 222]].map(([x, y]) => <Bed key={x + '-' + y} x={x} y={y} size={150} />)}
    <rect x="187" y="20" width="26" height="360" style={fill('stone-deep', 0.42)} />
    <rect x="20" y="187" width="360" height="26" style={fill('stone-deep', 0.42)} />
    <rect className="ch-water is-n" x="190" y="20" width="20" height="181" style={fill('water')} />
    <rect className="ch-water is-s" x="190" y="199" width="20" height="181" style={fill('water')} />
    <rect className="ch-water is-w" x="20" y="190" width="181" height="20" style={fill('water')} />
    <rect className="ch-water is-e" x="199" y="190" width="181" height="20" style={fill('water')} />
    <path d="M187 20V187H20M213 20V187H380M187 380V213H20M213 380V213H380" style={line('stone-deep', 1.4)} />
    {jets.map(([x, y, i]) => <g key={x + '-' + y} className="ch-jet" style={{ '--d': (0.55 + i * 0.16) + 's' } as CSSProperties}>
      <circle cx={x} cy={y} r="8" className="ch-jet-ring" style={line('water-3', 1.6)} />
      <circle cx={x} cy={y} r="3" style={fill('marble')} />
      {[0, 1, 2, 3].map(k => <circle key={k} cx={x + Math.cos(k * 1.57 + 0.78) * 5.5} cy={y + Math.sin(k * 1.57 + 0.78) * 5.5} r="1.2" style={fill('marble', 0.9)} />)}
    </g>)}
    {[[20, 20], [380, 20], [20, 380], [380, 380]].map(([x, y]) => <g key={'k' + x + y}>
      <polygon points={octagon(x, y, 17)} style={{ ...fill('marble'), stroke: v('stone-deep'), strokeWidth: 2 }} />
      <polygon points={octagon(x, y, 10)} style={line('stone', 1.4)} />
      <circle cx={x} cy={y} r="3.4" style={fill('gold')} />
    </g>)}
    <polygon points={octagon(200, 200, 86)} style={fill('stone-deep')} />
    <polygon points={octagon(200, 200, 80)} style={fill('marble')} />
    <polygon points={octagon(200, 200, 74)} style={{ ...fill('floor'), stroke: v('stone'), strokeWidth: 1.4 }} />
    <g className="ch-roof">
      {[0, 1, 2, 3, 4, 5, 6, 7].map(k => <g key={k} transform={`rotate(${k * 45} 200 200)`}>
        <path className="ch-roof-panel" d={`M200 200L${(200 - roofSide).toFixed(1)} ${(200 - roofDepth).toFixed(1)}H${(200 + roofSide).toFixed(1)}Z`}
          style={{ ...fill(k % 2 ? 'roof-b' : 'roof-a'), stroke: v('stone-deep'), strokeWidth: 1.2, strokeLinejoin: 'round' }} />
      </g>)}
      <g className="ch-finial">
        <circle cx="200" cy="200" r="15" style={{ ...fill('gold'), stroke: v('stone-deep'), strokeWidth: 1.4 }} />
        <circle cx="200" cy="200" r="6" style={fill('marble')} />
      </g>
    </g>
  </svg>
}

// A fountain basin seen from above.
export function Basin({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
    <polygon points={octagon(50, 50, 49)} style={fill('stone-deep')} />
    <polygon points={octagon(50, 50, 44)} style={fill('marble')} />
    <polygon points={octagon(50, 50, 38)} style={fill('water')} />
    <circle className="ch-basin-ring" cx="50" cy="50" r="20" style={line('water-3', 2)} />
    <circle cx="50" cy="50" r="7" style={fill('marble')} />
    {[0, 1, 2, 3, 4, 5].map(k => <circle key={k} cx={50 + Math.cos(k * 1.047) * 12} cy={50 + Math.sin(k * 1.047) * 12} r="1.8" style={fill('marble', 0.85)} />)}
  </svg>
}

// A cypress in elevation, as garden painters drew them along the walks.
export function Cypress({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 92" aria-hidden="true">
    <ellipse cx="12" cy="89" rx="9" ry="2.4" style={fill('shade', 0.5)} />
    <rect x="10.6" y="78" width="2.8" height="11" style={fill('stone-deep')} />
    <path d="M12 2C17 18 22 40 20.5 62C19.6 74 16 80 12 82C8 80 4.4 74 3.5 62C2 40 7 18 12 2Z" style={fill('cypress')} />
    <path d="M11 12C9 26 7 42 7.5 58C8 68 9.5 74 11 77" style={line('leaf-2', 1.4, { strokeLinecap: 'round', opacity: 0.7 })} />
  </svg>
}

// A low flowering shrub in elevation.
export function Shrub({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 36 24" aria-hidden="true">
    <ellipse cx="18" cy="22" rx="15" ry="2" style={fill('shade', 0.45)} />
    <path d="M3 21C2 12 9 6 18 6C27 6 34 12 33 21Z" style={fill('leaf')} />
    <circle cx="11" cy="12" r="2.6" style={fill('bloom')} />
    <circle cx="19" cy="9.5" r="2.6" style={fill('bloom-2')} />
    <circle cx="26" cy="13.5" r="2.6" style={fill('bloom')} />
  </svg>
}

// A pietra-dura style inlay: a small flower between two stems of leaves.
export function Inlay({ className }: { className?: string }) {
  return <svg className={className ?? 'ch-inlay'} viewBox="0 0 200 20" aria-hidden="true">
    <path d="M8 10H78M122 10H192" style={line('stone', 1.2)} />
    <polygon points="8,10 13,6.5 18,10 13,13.5" style={fill('stone')} />
    <polygon points="182,10 187,6.5 192,10 187,13.5" style={fill('stone')} />
    {[[66, -1], [56, 1], [134, -1], [144, 1]].map(([x, s]) => <ellipse key={x} cx={x} cy={10 + s * 3.4} rx="6" ry="2.4"
      transform={`rotate(${x < 100 ? -s * 24 : s * 24} ${x} ${10 + s * 3.4})`} style={fill('leaf')} />)}
    {[0, 1, 2, 3].map(k => <ellipse key={k} cx="100" cy="4.2" rx="3.4" ry="5.6" transform={`rotate(${k * 90} 100 10)`} style={fill('bloom')} />)}
    <circle cx="100" cy="10" r="3" style={fill('gold')} />
  </svg>
}

// An eight-petal inlaid rosette.
export function Rosette({ className }: { className?: string }) {
  return <svg className={className ?? 'ch-rosette'} viewBox="0 0 40 40" aria-hidden="true">
    <polygon points={octagon(20, 20, 19)} style={{ ...fill('marble'), stroke: v('stone'), strokeWidth: 1.4 }} />
    {[0, 1, 2, 3, 4, 5, 6, 7].map(k => <ellipse key={k} cx="20" cy="10.5" rx="3" ry="6.5" transform={`rotate(${k * 45} 20 20)`}
      style={fill(k % 2 ? 'bloom-2' : 'bloom')} />)}
    <circle cx="20" cy="20" r="3.6" style={fill('leaf')} />
  </svg>
}
