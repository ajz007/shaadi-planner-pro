import type { ReactNode } from 'react'
import type { CoupleLook, CouplePerson } from './model'

// All artwork is original and drawn here. The page paints on its own colours,
// so nothing depends on the light or dark theme.
const ink = '#2a0a2c', hair = '#2a1016', sun = '#ffcf24', red = '#e5322b', pink = '#d1006c'

// Face, its shaded side, and the neck, from light to deep.
const tones = [['#efc09a', '#dfa67c', '#cf9269'], ['#d99b6c', '#c6845a', '#b5724a'], ['#b9774c', '#a4653d', '#925532'], ['#8a5534', '#754527', '#653a20']]

const flower = (x: number, y: number, r: number, color: string, key: number) => <g key={key} transform={`translate(${x} ${y})`}>
  <circle r={r} fill={color} />
  {[0, 60, 120, 180, 240, 300].map(turn => <circle key={turn} r={r * .42} cx={r * .72} transform={`rotate(${turn})`} fill={color} stroke="#b85c00" strokeWidth="1.5" />)}
  <circle r={r * .5} fill="#ffd21f" />
</g>

const beard = <><path d="M34 66Q40 78 48 76Q61 70 74 76Q82 78 88 66V76Q86 108 61 112Q36 108 34 76Z" fill={hair} /><path d="M50 84Q61 95 72 84Z" fill="#fff" /></>
const smile = <path d="M48 81Q61 96 75 81Z" fill="#fff" stroke="#8f0050" strokeWidth="3" strokeLinejoin="round" />
const brows = <path d="M42 49Q49 44 55 49M67 49Q73 44 80 49" fill="none" stroke={hair} strokeWidth="4" strokeLinecap="round" />
const bindi = <circle cx="61" cy="47" r="3.5" fill={red} />
const earrings = <><circle cx="33" cy="80" r="5" fill={sun} /><circle cx="89" cy="80" r="5" fill={sun} /></>
const parting = <path d="M32 60Q34 26 61 27Q90 26 90 62Q82 42 61 38Q40 42 32 60Z" fill={hair} />
const necklace = <path d="M42 113Q61 140 80 113" fill="none" stroke={red} strokeWidth="6" />

// Each look: what goes behind the head, and what goes over the face.
const styles: Record<CoupleLook, { back?: ReactNode; front: ReactNode; cloth: string }> = {
  bun: { cloth: sun, back: <><path d="M22 96Q10 40 60 26Q112 38 100 100L104 122H18Z" fill={hair} /><circle cx="60" cy="20" r="17" fill={hair} />
    {[[44, 16], [50, 7], [60, 3], [70, 7], [76, 16]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5.5" fill="#fff" />)}</>,
  front: <>{parting}{bindi}<g fill="none" stroke={ink} strokeWidth="3.2"><circle cx="49" cy="62" r="10" /><circle cx="74" cy="62" r="10" /><path d="M59 61H64" /></g>{smile}{earrings}{necklace}</> },
  long: { cloth: '#4fe0d4', back: <path d="M16 146Q4 34 61 22Q118 34 106 146Q92 154 84 140V70H38V140Q30 154 16 146Z" fill={hair} />,
    front: <>{parting}{brows}{bindi}{smile}{earrings}{necklace}</> },
  beard: { cloth: pink, front: <>{beard}<g fill={hair}><circle cx="38" cy="38" r="12" /><circle cx="50" cy="25" r="13" /><circle cx="66" cy="22" r="14" /><circle cx="81" cy="31" r="12" /><circle cx="88" cy="44" r="8" /></g>{brows}</> },
  short: { cloth: '#1c8f5a', front: <><path d="M31 58Q26 22 58 18Q94 14 91 58Q86 44 80 40Q58 44 42 36Q36 44 31 58Z" fill={hair} />{brows}{smile}</> },
  turban: { cloth: '#1c5fc4', front: <>{beard}<path d="M28 52Q20 14 61 8Q102 14 94 52Q78 38 61 36Q44 38 28 52Z" fill={red} /><path d="M30 44Q50 18 82 14M36 48Q62 26 94 34" fill="none" stroke="#b51f1a" strokeWidth="3.5" strokeLinecap="round" /><circle cx="61" cy="27" r="5" fill={sun} />{brows}</> },
}

export function Face({ look, skin }: { look: CoupleLook; skin: number }) {
  const { back, front, cloth } = styles[look] ?? styles.short
  const [face, shade, neck] = tones[skin - 1] ?? tones[1]
  return <g>
    {back}
    <path d="M4 160Q8 118 48 110H74Q114 118 118 160Z" fill={cloth} />
    <path d="M49 90H73V112Q61 126 49 112Z" fill={neck} />
    <path d="M34 56Q34 28 61 28Q88 28 88 56V72Q86 100 61 103Q36 100 34 72Z" fill={face} />
    <path d="M61 28Q88 28 88 56V72Q86 100 61 103Q80 90 78 60Q76 36 61 28Z" fill={shade} />
    <circle cx="49" cy="62" r="4" fill={ink} /><circle cx="74" cy="62" r="4" fill={ink} />
    {front}
  </g>
}

export function Portrait({ person }: { person: Pick<CouplePerson, 'look' | 'skin'> }) {
  return <svg viewBox="0 0 122 130" aria-hidden="true"><Face look={person.look} skin={person.skin} /></svg>
}

function Lotus({ x, y, size }: { x: number; y: number; size: number }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M-50 0Q-60-28-34-32Q-24-14 0 0Q24-14 34-32Q60-28 50 0Q30 18 0 18Q-30 18-50 0Z" fill="#ff7fb8" />
    <path d="M-26 0Q-34-40-14-52Q0-34 0 4Q0-34 14-52Q34-40 26 0Q14 14 0 14Q-14 14-26 0Z" fill="#ffb3d4" />
    <path d="M-13 2Q-18-40 0-62Q18-40 13 2Q8 12 0 12Q-8 12-13 2Z" fill="#fff" />
  </g>
}

function TruckWindow({ x, color, clip, person }: { x: number; color: string; clip: string; person: CouplePerson }) {
  return <g>
    <circle cx={x} cy="322" r="112" fill={sun} />
    {Array.from({ length: 20 }, (_, i) => <circle key={i} cx={x} cy="218" r="9" fill={i % 2 ? red : '#fff'} transform={`rotate(${i * 18} ${x} 322)`} />)}
    <circle cx={x} cy="322" r="92" fill={color} />
    <clipPath id={clip}><circle cx={x} cy="322" r="92" /></clipPath>
    <g clipPath={`url(#${clip})`}><g transform={`translate(${x - 82} 234) scale(1.36)`}><Face look={person.look} skin={person.skin} /></g></g>
  </g>
}

const display = 'Modak, "Baloo 2", system-ui, sans-serif'

// names is painted on the board above the windows and plate on the number
// plate. The board fits about 15 letters; longer names are drawn smaller.
export function Truck({ people, names, plate, id }: { people: CouplePerson[]; names: string; plate: string; id: string }) {
  // Long names go on two lines, or they would be too small to read on a phone.
  const split = names.length > 24 ? names.indexOf(' weds ') : -1
  const lines = split < 0 ? [names] : [names.slice(0, split), names.slice(split + 1)]
  return <svg viewBox="0 0 800 760" role="img" aria-label={`The painted back of a truck: ${names}, Horn OK please`}>
    <ellipse cx="400" cy="738" rx="370" ry="18" fill="#12021a" />
    <rect x="110" y="640" width="120" height="96" rx="14" fill="#1a0a1c" /><rect x="570" y="640" width="120" height="96" rx="14" fill="#1a0a1c" />
    <path d="M60 170Q60 60 230 52Q300 4 400 4Q500 4 570 52Q740 60 740 170Z" fill={red} />
    <path d="M82 170Q86 80 238 72Q304 26 400 26Q496 26 562 72Q714 80 718 170Z" fill={sun} />
    <path d="M100 170Q108 96 244 88Q310 42 400 42Q490 42 556 88Q692 96 700 170Z" fill={ink} />
    {lines.map((line, i) => <text key={i} x="400" y={lines.length > 1 ? 110 + i * 42 : 142} textAnchor="middle" fontFamily={display}
      fontSize={Math.min(lines.length > 1 ? 36 : 72, 1080 / line.length)} fill="#fff"
      {...(line.length >= 15 && { textLength: lines.length > 1 && !i ? 310 : 456, lengthAdjust: 'spacingAndGlyphs' as const })}>{line}</text>)}
    <rect x="60" y="166" width="680" height="480" fill="#00a39c" /><rect x="700" y="166" width="40" height="480" fill="#007d78" />
    <rect x="60" y="166" width="680" height="26" fill="#fff6e4" />
    {Array.from({ length: 20 }, (_, i) => <path key={i} d={`M${60 + i * 34} 166h34l-17 26z`} fill={i % 2 ? red : pink} />)}
    <TruckWindow x={222} color={pink} clip={id + '-a'} person={people[0]} />
    <TruckWindow x={578} color="#1c5fc4" clip={id + '-b'} person={people[1]} />
    <rect x="388" y="196" width="24" height="246" fill={sun} /><rect x="396" y="196" width="8" height="246" fill={red} />
    <Lotus x={400} y={330} size={.95} />
    <rect x="60" y="446" width="680" height="136" fill={red} /><rect x="60" y="462" width="680" height="104" fill={sun} />
    <text x="400" y="542" textAnchor="middle" fontFamily={display} fontSize="74" fill={pink} stroke="#fff" strokeWidth="3" paintOrder="stroke"
      textLength="560" lengthAdjust="spacingAndGlyphs">HORN OK PLEASE</text>
    <rect x="60" y="582" width="680" height="64" fill={ink} />
    {[[92, '#ff4a3d', '#ffb3a6'], [672, '#ff4a3d', '#ffb3a6'], [140, '#ffb01f', '#fff0c2'], [620, '#ffb01f', '#fff0c2']].map(([x, color, shine]) => <g key={x}>
      <rect x={x} y="594" width="36" height="38" rx="8" fill={String(color)} /><rect x={Number(x) + 5} y="599" width="12" height="12" rx="4" fill={String(shine)} /></g>)}
    <rect x="272" y="590" width="256" height="48" rx="6" fill="#fff" /><rect x="277" y="595" width="246" height="38" rx="4" fill="none" stroke={ink} strokeWidth="2" />
    <text x="400" y="626" textAnchor="middle" fontFamily={'"Baloo 2", system-ui, sans-serif'} fontWeight="800" fontSize="34" fill={ink}>{plate}</text>
    <rect x="36" y="646" width="728" height="34" rx="6" fill={sun} />
    {Array.from({ length: 12 }, (_, i) => <path key={i} d={`M${50 + i * 60} 646h28l-22 34h-28z`} fill={ink} />)}
    {[84, 716].map(x => <g key={x}><path d={`M${x - 3} 680h6v14h-6z`} fill={sun} /><path d={`M${x - 11} 692h22l6 40h-34z`} fill={red} /></g>)}
    {Array.from({ length: 17 }, (_, i) => flower(80 + i * 40, 192 + Math.sin((i % 4) / 4 * Math.PI) * 22, 17, i % 2 ? '#ff9d0a' : '#ff6a00', i))}
  </svg>
}
