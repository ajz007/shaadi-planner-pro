// Marquee Lights artwork: theatre bulbs, a film reel, a star, a single-screen
// cinema front and a row of seats. Drawn from simple geometry and coloured by
// the template's CSS custom properties, so one set serves every palette.

const round = (n: number) => Math.round(n * 10) / 10

// A border of bulbs around the nearest positioned box. The bulbs themselves
// are CSS gradients; two lit layers swap to make the chase.
export function Bulbs({ className }: { className?: string }) {
  return <span className={'mq-bulbs ' + (className ?? '')} aria-hidden="true">
    <i className="is-t" /><i className="is-r" /><i className="is-b" /><i className="is-l" />
  </span>
}

export function Reel({ className }: { className?: string }) {
  const holes = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2
    return [round(50 + Math.cos(a) * 25), round(50 + Math.sin(a) * 25)]
  })
  return <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="47" className="mq-reel-rim" />
    <circle cx="50" cy="50" r="41" className="mq-reel-face" />
    {holes.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="10.5" className="mq-reel-hole" />)}
    <circle cx="50" cy="50" r="7" className="mq-reel-rim" /><circle cx="50" cy="50" r="2.6" className="mq-reel-hole" />
  </svg>
}

export function Star({ className }: { className?: string }) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 19 : 46
    return round(50 + Math.cos(a) * r) + ' ' + round(52 + Math.sin(a) * r)
  })
  return <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <path d={'M' + points.join('L') + 'Z'} className="mq-star-fill" />
    <path d={'M' + points.join('L') + 'Z'} className="mq-star-line" transform="translate(50 52) scale(.72) translate(-50 -52)" />
  </svg>
}

// Bulb dots along a straight line, for the drawn cinema front.
function dots(x1: number, y1: number, x2: number, y2: number, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0.5 : i / (count - 1)
    return <circle key={x1 + '-' + y1 + '-' + i} cx={round(x1 + (x2 - x1) * t)} cy={round(y1 + (y2 - y1) * t)} r="1.6" />
  })
}

// A generic single-screen picture house: stepped parapet, a blade sign of
// bulbs, a lit canopy, three doors and two poster cases.
export function Facade({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 240 150" aria-hidden="true" focusable="false">
    <path className="mq-fa-glow" d="M0 150C30 120 70 110 120 110S210 120 240 150Z" />
    <path className="mq-fa-wall" d="M36 140V44H58V36H84V30H156V36H182V44H204V140Z" />
    <path className="mq-fa-trim" d="M36 44H204M58 36H182M84 30H156" />
    {[52, 72, 168, 188].map(x => <path key={x} className="mq-fa-trim" d={`M${x} 48V64`} />)}
    <rect className="mq-fa-blade" x="109" y="2" width="22" height="58" rx="3" />
    <g className="mq-fa-bulbs">{dots(113, 7, 113, 55, 9)}{dots(127, 7, 127, 55, 9)}</g>
    <rect className="mq-fa-canopy" x="24" y="68" width="192" height="17" rx="2" />
    <rect className="mq-fa-panel" x="40" y="71" width="160" height="11" rx="1" />
    <g className="mq-fa-bulbs">{dots(28, 88, 212, 88, 24)}</g>
    <rect className="mq-fa-case" x="46" y="96" width="22" height="32" rx="1.5" />
    <rect className="mq-fa-case" x="172" y="96" width="22" height="32" rx="1.5" />
    <path className="mq-fa-poster" d="M49 99H65V125H49Z" /><path className="mq-fa-poster" d="M175 99H191V125H175Z" />
    {[84, 111, 138].map(x => <g key={x}>
      <rect className="mq-fa-door" x={x} y="96" width="18" height="44" rx="1" />
      <path className="mq-fa-trim" d={`M${x + 9} 98V138`} />
    </g>)}
    <path className="mq-fa-step" d="M28 140H212V144H28ZM20 144H220V148H20Z" />
  </svg>
}

// The back row of an audience, for the closing screen.
export function Seats({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 1440 46" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    {Array.from({ length: 61 }, (_, i) => {
      const x = i * 24 - 4
      return <path key={i} d={`M${x} 46V20Q${x} 10 ${x + 10} 10Q${x + 20} 10 ${x + 20} 20V46Z`} />
    })}
    {[3, 6, 7, 11, 14, 19, 23, 24, 28, 31, 34, 37, 38, 42, 45, 49, 52, 53, 57].map(i => <circle key={i} cx={i * 24 + 6} cy="9" r="7" />)}
  </svg>
}
