// Baraat Parade artwork, drawn freshly in SVG as flat, cheerful silhouettes:
// band players, lamp bearers, dancing guests, a decorated horse with the
// rider under a parade umbrella, strings of lights and drum faces. Every
// figure faces right, the way the procession marches. Colours come from the
// template's CSS tokens through bp-a-* classes.
import { useId } from 'react'

type Origin = { transformOrigin: string }
const at = (x: number, y: number): Origin => ({ transformOrigin: `${x}px ${y}px` })

// Two legs that swing from the hip. Leg b sits behind and swings opposite.
function Legs({ x = 44 }: { x?: number }) {
  return <>
    <g className="bp-leg is-b" style={at(x + 11, 128)}>
      <rect className="bp-a-trouser-2" x={x + 6} y="126" width="11" height="58" rx="5" />
      <path className="bp-a-shoe" d={`M${x + 5} 182h14a5 5 0 0 1 5 5v3h-19z`} />
    </g>
    <g className="bp-leg is-a" style={at(x + 5, 128)}>
      <rect className="bp-a-trouser" x={x} y="126" width="11" height="58" rx="5" />
      <path className="bp-a-shoe" d={`M${x - 1} 182h14a5 5 0 0 1 5 5v3h-19z`} />
    </g>
  </>
}

function Head({ x = 52, y = 48 }: { x?: number; y?: number }) {
  return <>
    <rect className="bp-a-skin-2" x={x - 5} y={y + 8} width="10" height="14" rx="3" />
    <circle className="bp-a-skin" cx={x} cy={y} r="13" />
    <circle className="bp-a-skin" cx={x + 12} cy={y + 2} r="3.4" />
    <circle className="bp-a-eye" cx={x + 7} cy={y - 2} r="1.6" />
  </>
}

// A bandsman's jacket with gold frogging.
function Jacket() {
  return <>
    <path className="bp-a-uni" d="M31 74Q50 64 69 74L73 134Q50 141 27 134Z" />
    <path className="bp-a-braid-line" d="M37 88H63M36 100H64M35 112H65" />
    <circle className="bp-a-braid" cx="50" cy="82" r="2.2" /><circle className="bp-a-braid" cx="50" cy="94" r="2.2" /><circle className="bp-a-braid" cx="50" cy="106" r="2.2" />
    <rect className="bp-a-braid" x="28" y="122" width="44" height="6" rx="2" />
    <path className="bp-a-braid" d="M30 74L38 70L40 78Z" /><path className="bp-a-braid" d="M70 74L62 70L60 78Z" />
  </>
}

function Cap() {
  return <>
    <path className="bp-a-uni" d="M38 38V25Q52 18 66 25V38Z" />
    <rect className="bp-a-braid" x="37" y="34" width="30" height="5" rx="2" />
    <path className="bp-a-uni-2" d="M62 37H73Q73 41 66 41H62Z" />
    <path className="bp-a-plume" d="M50 24Q42 9 52 -1Q56 11 53 24Z" />
    <circle className="bp-a-braid" cx="51.5" cy="25" r="2.6" />
  </>
}

function Safa({ x = 52, y = 48, tail = true }: { x?: number; y?: number; tail?: boolean }) {
  return <>
    {tail && <path className="bp-a-safa-2" d={`M${x - 12} ${y - 8}Q${x - 24} ${y + 2} ${x - 20} ${y + 28}L${x - 14} ${y + 24}Q${x - 16} ${y + 6} ${x - 9} ${y - 4}Z`} />}
    <path className="bp-a-safa" d={`M${x - 14} ${y - 4}Q${x - 14} ${y - 22} ${x} ${y - 22}Q${x + 15} ${y - 22} ${x + 14} ${y - 5}Q${x} ${y - 10} ${x - 14} ${y - 4}Z`} />
    <path className="bp-a-safa-line" d={`M${x - 12} ${y - 12}Q${x} ${y - 18} ${x + 13} ${y - 11}`} />
  </>
}

export function Drummer({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 100 200" aria-hidden="true" focusable="false">
    <ellipse className="bp-a-shadow" cx="50" cy="193" rx="30" ry="4" />
    <Legs />
    <g className="bp-arm is-back" style={at(46, 80)}>
      <path className="bp-a-uni-2 bp-a-limb" d="M46 80L60 100L76 96" />
      <path className="bp-a-stick" d="M76 96L94 84" />
    </g>
    <Jacket />
    <path className="bp-a-strap" d="M36 74L70 118" />
    <g className="bp-drum">
      <rect className="bp-a-drum" x="56" y="94" width="38" height="30" rx="4" />
      {[62, 70, 78, 86].map(x => <path key={x} className="bp-a-cord is-thin" d={`M${x - 4} 97L${x + 4} 121M${x + 4} 97L${x - 4} 121`} />)}
      <rect className="bp-a-braid" x="55" y="91" width="40" height="6" rx="2" />
      <rect className="bp-a-braid" x="55" y="121" width="40" height="6" rx="2" />
    </g>
    <g className="bp-arm is-front" style={at(54, 80)}>
      <path className="bp-a-uni bp-a-limb" d="M54 80L66 98L82 90" />
      <path className="bp-a-stick" d="M82 90L98 72" />
      <circle className="bp-a-skin" cx="82" cy="90" r="4" />
    </g>
    <Head />
    <Cap />
  </svg>
}

export function Trumpeter({ className, alt }: { className?: string; alt?: boolean }) {
  return <svg className={className} viewBox="0 0 100 200" aria-hidden="true" focusable="false">
    <ellipse className="bp-a-shadow" cx="50" cy="193" rx="28" ry="4" />
    <Legs />
    <Jacket />
    <g className="bp-horn" style={at(64, 52)}>
      <path className="bp-a-brass-line" d="M62 54H86" />
      <path className="bp-a-brass" d="M84 50L99 40V68L84 58Z" />
      <rect className="bp-a-brass" x="70" y="48" width="4" height="10" rx="1.5" />
      <rect className="bp-a-brass" x="76" y="48" width="4" height="10" rx="1.5" />
      <path className="bp-a-brass-line is-thin" d="M66 58Q72 66 84 60" />
    </g>
    <g className="bp-arm is-front" style={at(54, 80)}>
      <path className={(alt ? 'bp-a-uni' : 'bp-a-uni') + ' bp-a-limb'} d="M54 80L64 72L72 58" />
      <circle className="bp-a-skin" cx="72" cy="58" r="4" />
    </g>
    <Head />
    {alt ? <Safa tail={false} /> : <Cap />}
  </svg>
}

// A lamp bearer carries a branched frame of glowing globes on a pole.
export function Lightman({ className }: { className?: string }) {
  const globes = [14, 33, 52, 71, 90]
  return <svg className={className} viewBox="0 -90 100 290" aria-hidden="true" focusable="false">
    <ellipse className="bp-a-shadow" cx="50" cy="193" rx="26" ry="4" />
    <g className="bp-lamp">
      {globes.map((x, i) => <circle key={'h' + x} className={'bp-a-halo' + (i % 2 ? ' is-odd' : '')} cx={x} cy={i === 2 ? -74 : -56} r="17" />)}
      <path className="bp-a-pole" d="M52 34V-62" />
      <path className="bp-a-brass-line" d="M14 -46Q52 -30 90 -46M33 -44V-50M71 -44V-50M14 -46V-50M90 -46V-50M52 -38V-64" />
      {globes.map((x, i) => <g key={x}>
        <circle className="bp-a-globe" cx={x} cy={i === 2 ? -74 : -56} r="8" />
        <circle className="bp-a-globe-core" cx={x - 2} cy={(i === 2 ? -74 : -56) - 2} r="3" />
      </g>)}
      <path className="bp-a-brass" d="M47 -84H57L52 -92Z" />
    </g>
    <Legs />
    <path className="bp-a-kurta" d="M32 74Q50 64 68 74L74 140Q50 148 26 140Z" />
    <path className="bp-a-kurta-line" d="M50 72V128" />
    <g className="bp-arm is-up" style={at(40, 78)}>
      <path className="bp-a-kurta-2 bp-a-limb" d="M40 78L36 52L48 26" />
      <circle className="bp-a-skin" cx="48" cy="26" r="4" />
    </g>
    <g className="bp-arm is-up-2" style={at(62, 78)}>
      <path className="bp-a-kurta-2 bp-a-limb" d="M62 78L66 52L56 16" />
      <circle className="bp-a-skin" cx="56" cy="16" r="4" />
    </g>
    <Head />
    <Safa />
  </svg>
}

// A guest dancing along, arms up, scarf flying.
export function Dancer({ className, variant = 0 }: { className?: string; variant?: 0 | 1 }) {
  return <svg className={className} viewBox="0 0 100 200" aria-hidden="true" focusable="false">
    <ellipse className="bp-a-shadow" cx="50" cy="193" rx="28" ry="4" />
    {variant === 1
      ? <>
        <Legs />
        <path className="bp-a-skirt" d="M34 92H66L82 172Q50 184 18 172Z" />
        <path className="bp-a-skirt-band" d="M22 160Q50 172 78 160L82 172Q50 184 18 172Z" />
        <path className="bp-a-choli" d="M34 72Q50 64 66 72L67 96H33Z" />
        <path className="bp-a-scarf" d="M36 72Q22 96 14 128L22 130Q30 100 44 76Z" />
      </>
      : <>
        <Legs />
        <path className="bp-a-kurta-3" d="M32 74Q50 64 68 74L72 144Q50 150 28 144Z" />
        <path className="bp-a-scarf" d="M36 72Q50 90 66 72L70 76Q52 100 32 76Z" />
        <path className="bp-a-scarf" d="M62 74Q82 84 92 110L86 114Q78 92 58 80Z" />
      </>}
    <g className="bp-arm is-wave" style={at(40, 78)}>
      <path className="bp-a-skin-2 bp-a-limb is-thin" d="M40 78L26 58L22 34" />
      <circle className="bp-a-skin" cx="22" cy="34" r="4" />
    </g>
    <g className="bp-arm is-wave-2" style={at(62, 78)}>
      <path className="bp-a-skin-2 bp-a-limb is-thin" d="M62 78L76 58L84 36" />
      <circle className="bp-a-skin" cx="84" cy="36" r="4" />
    </g>
    <Head />
    {variant === 1
      ? <><path className="bp-a-hair" d="M38 46Q38 32 52 32Q64 32 64 42Q54 38 46 46Q46 62 38 66Z" /><circle className="bp-a-braid" cx="40" cy="46" r="3" /></>
      : <Safa tail={false} />}
  </svg>
}

// The decorated horse, the rider in a turban with a flower veil, and a
// parade umbrella over him.
export function Horse({ className }: { className?: string }) {
  const fringe = Array.from({ length: 11 }, (_, i) => 70 + i * 9.6)
  const scallops = Array.from({ length: 9 }, (_, i) => 62 + i * 12.5)
  const veil = [106, 110, 114, 118, 122]
  return <svg className={className} viewBox="0 -70 240 320" aria-hidden="true" focusable="false">
    <ellipse className="bp-a-shadow" cx="122" cy="243" rx="96" ry="6" />
    <g className="bp-umbrella">
      <path className="bp-a-pole" d="M110 -48V104" />
      <path className="bp-a-umb" d="M50 -14Q110 -70 170 -14Z" />
      <path className="bp-a-umb-2" d="M80 -14Q110 -66 140 -14Z" />
      {scallops.map(x => <circle key={x} className="bp-a-braid" cx={x} cy="-13" r="6.25" />)}
      {scallops.map(x => <path key={'t' + x} className="bp-a-tassel" d={`M${x} -7V4`} />)}
      <circle className="bp-a-braid" cx="110" cy="-54" r="5" />
    </g>
    <g className="bp-hleg is-b" style={at(84, 150)}><rect className="bp-a-horse-2" x="78" y="148" width="12" height="84" rx="5" /><rect className="bp-a-hoof" x="77" y="228" width="15" height="9" rx="2" /></g>
    <g className="bp-hleg is-a" style={at(176, 150)}><rect className="bp-a-horse-2" x="170" y="148" width="12" height="84" rx="5" /><rect className="bp-a-hoof" x="169" y="228" width="15" height="9" rx="2" /></g>
    <path className="bp-a-mane" d="M46 116Q18 128 22 182Q32 152 52 132Z" />
    <ellipse className="bp-a-horse" cx="118" cy="134" rx="76" ry="34" />
    <path className="bp-a-horse" d="M160 122Q166 82 188 62L210 72Q196 102 194 142Z" />
    <path className="bp-a-horse" d="M188 58Q202 46 214 54L234 84Q236 94 226 94L206 88Z" />
    <path className="bp-a-horse" d="M195 54L198 36L207 50Z" />
    <path className="bp-a-mane" d="M186 60Q166 82 160 120L170 118Q174 88 194 66Z" />
    <circle className="bp-a-eye" cx="208" cy="64" r="2.4" />
    <path className="bp-a-plume" d="M200 48Q192 20 210 6Q214 30 206 48Z" />
    <circle className="bp-a-braid" cx="203" cy="48" r="4" />
    <path className="bp-a-braid-line" d="M204 56L224 90M198 72L232 84" />
    <path className="bp-a-garland" d="M164 100Q180 126 198 102" />
    <g className="bp-hleg is-a" style={at(70, 150)}><rect className="bp-a-horse" x="64" y="148" width="12" height="86" rx="5" /><rect className="bp-a-hoof" x="63" y="230" width="15" height="9" rx="2" /></g>
    <g className="bp-hleg is-b" style={at(162, 150)}><rect className="bp-a-horse" x="156" y="148" width="12" height="86" rx="5" /><rect className="bp-a-hoof" x="155" y="230" width="15" height="9" rx="2" /></g>
    <path className="bp-a-jhool" d="M64 106Q118 94 172 106L178 152Q174 164 162 162H80Q66 164 60 152Z" />
    <path className="bp-a-jhool-2" d="M62 140Q118 150 176 140L178 152Q174 164 162 162H80Q66 164 60 152Z" />
    {[[86, 124], [118, 120], [150, 124]].map(([x, y]) => <g key={x}>
      <circle className="bp-a-braid" cx={x} cy={y} r="7" /><circle className="bp-a-jhool" cx={x} cy={y} r="3" />
    </g>)}
    {fringe.map(x => <path key={x} className="bp-a-tassel" d={`M${x} 162V174`} />)}
    <path className="bp-a-churidar" d="M100 100L132 104L136 142L125 144L122 116L100 114Z" />
    <path className="bp-a-braid" d="M122 140H140Q142 147 134 147H122Z" />
    <path className="bp-a-sherwani" d="M94 60Q112 50 130 60L134 108Q112 114 90 108Z" />
    <path className="bp-a-braid-line is-thin" d="M112 56V108M96 98H130" />
    <path className="bp-a-sherwani-2 bp-a-limb" d="M124 66L138 86L156 82" />
    <path className="bp-a-rein" d="M156 82L206 82" />
    <circle className="bp-a-skin" cx="156" cy="82" r="4" />
    <circle className="bp-a-skin" cx="112" cy="40" r="11" />
    <rect className="bp-a-skin-2" x="108" y="48" width="8" height="10" rx="3" />
    <path className="bp-a-safa" d="M99 36Q99 20 112 20Q126 20 125 36Q112 31 99 36Z" />
    <path className="bp-a-safa-2" d="M100 34Q90 44 94 60L100 56Q98 46 103 39Z" />
    <path className="bp-a-plume" d="M118 22Q115 6 124 -2Q127 10 121 22Z" />
    {veil.map(x => <path key={x} className="bp-a-veil" d={`M${x + 6} 34V56`} />)}
  </svg>
}

// The banner bearer holds a pole in front of him; the pole itself is drawn by
// the banner above.
export function Bearer({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 100 200" aria-hidden="true" focusable="false">
    <ellipse className="bp-a-shadow" cx="50" cy="193" rx="26" ry="4" />
    <Legs />
    <path className="bp-a-kurta" d="M32 74Q50 64 68 74L72 140Q50 148 28 140Z" />
    <path className="bp-a-kurta-line" d="M50 72V128" />
    <path className="bp-a-pole" d="M74 0V150" />
    <path className="bp-a-kurta-2 bp-a-limb" d="M40 80L58 104L72 96" />
    <path className="bp-a-kurta-2 bp-a-limb" d="M60 78L68 64L72 54" />
    <circle className="bp-a-skin" cx="72" cy="96" r="4" /><circle className="bp-a-skin" cx="72" cy="54" r="4" />
    <Head />
    <Safa />
  </svg>
}

// A spoked cart wheel for the function floats.
export function Wheel({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <g className="bp-spin" style={at(20, 20)}>
      <circle className="bp-a-tyre" cx="20" cy="20" r="18" />
      <circle className="bp-a-rim" cx="20" cy="20" r="13.5" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2
        return <path key={i} className="bp-a-spoke" d={`M20 20L${(20 + Math.cos(a) * 13).toFixed(2)} ${(20 + Math.sin(a) * 13).toFixed(2)}`} />
      })}
      <circle className="bp-a-braid" cx="20" cy="20" r="4" />
    </g>
  </svg>
}

// A string of lights: a wire sagging between hooks with a bulb at every dip.
// Two layers of alternate bulbs blink in turn, so the lights chase.
export function Lights({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const bulb = (x: number, tone: string) => <g>
    <rect className="bp-a-cap" x={x - 3} y="18" width="6" height="5" rx="1" />
    <path className={'bp-a-bulb ' + tone} d={`M${x - 5} 25Q${x - 6} 23 ${x} 23Q${x + 6} 23 ${x + 5} 25L${x + 3.5} 34Q${x} 38 ${x - 3.5} 34Z`} />
  </g>
  return <svg className={'bp-lights ' + (className ?? '')} width="100%" height="44" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id + 'w'} width="64" height="44" patternUnits="userSpaceOnUse">
        <path className="bp-a-wire" d="M0 6Q16 26 32 18Q48 26 64 6" fill="none" />
      </pattern>
      <pattern id={id + 'a'} width="64" height="44" patternUnits="userSpaceOnUse">{bulb(32, 'is-a')}</pattern>
      <pattern id={id + 'b'} width="64" height="44" patternUnits="userSpaceOnUse" x="32">{bulb(32, 'is-b')}</pattern>
    </defs>
    <rect width="100%" height="44" fill={`url(#${id}w)`} />
    <rect className="bp-lights-a" width="100%" height="44" fill={`url(#${id}a)`} />
    <rect className="bp-lights-b" width="100%" height="44" fill={`url(#${id}b)`} />
  </svg>
}

// The face of a bass drum with laced tension cords around the rim.
export function DrumFace({ className }: { className?: string }) {
  const n = 12
  const points = Array.from({ length: n * 2 + 1 }, (_, i) => {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 ? 41 : 47
    return `${(50 + Math.cos(a) * r).toFixed(2)},${(50 + Math.sin(a) * r).toFixed(2)}`
  }).join(' ')
  return <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle className="bp-a-drum" cx="50" cy="50" r="49" />
    <polyline className="bp-a-cord" points={points} />
    <circle className="bp-a-braid" cx="50" cy="50" r="38" />
    <circle className="bp-a-skin-face" cx="50" cy="50" r="35" />
    <circle className="bp-a-face-ring" cx="50" cy="50" r="30" />
  </svg>
}

// A parade umbrella that crowns each family card.
export function Chhatri({ className }: { className?: string }) {
  const scallops = Array.from({ length: 9 }, (_, i) => 12 + i * 12)
  return <svg className={className} viewBox="0 0 120 70" aria-hidden="true" focusable="false">
    <path className="bp-a-pole" d="M60 12V70" />
    <path className="bp-a-umb" d="M6 46Q60 -12 114 46Z" />
    <path className="bp-a-umb-2" d="M34 46Q60 -6 86 46Z" />
    {scallops.map(x => <circle key={x} className="bp-a-braid" cx={x} cy="46" r="6" />)}
    {scallops.map(x => <path key={'t' + x} className="bp-a-tassel" d={`M${x} 52V62`} />)}
    <circle className="bp-a-braid" cx="60" cy="8" r="5" />
  </svg>
}

// Low rooftops of a lane at night or noon, for the opening street.
export function Street({ className }: { className?: string }) {
  const blocks: [number, number, number][] = [
    [0, 120, 150], [118, 96, 200], [212, 110, 130], [320, 84, 230], [402, 120, 170], [520, 100, 140],
    [618, 92, 210], [708, 118, 160], [824, 90, 240], [912, 112, 150], [1022, 96, 190], [1116, 90, 140],
  ]
  return <svg className={className} viewBox="0 0 1200 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    {blocks.map(([x, w, h], i) => {
      const top = 300 - h
      const cols = Math.max(2, Math.floor(w / 30)), rows = Math.max(2, Math.floor((h - 40) / 46))
      return <g key={x}>
        <rect className={'bp-a-house' + (i % 3 === 1 ? ' is-2' : i % 3 === 2 ? ' is-3' : '')} x={x} y={top} width={w} height={h} />
        <rect className="bp-a-ledge" x={x - 4} y={top - 6} width={w + 8} height="8" />
        {i % 2 === 0 && <rect className="bp-a-ledge" x={x + w * 0.62} y={top - 26} width={w * 0.22} height="20" rx="3" />}
        {Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) =>
          <rect key={r + '-' + c} className={'bp-a-window' + ((r + c + i) % 3 === 0 ? ' is-dark' : '')}
            x={x + 10 + c * ((w - 20) / cols) + 3} y={top + 20 + r * 46} width={(w - 20) / cols - 14} height="26" rx="4" />))}
      </g>
    })}
  </svg>
}

export const DanceIcon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0ZM6 9l5-1 4 3 3-3M11 8l1 6-4 7M12 14l4 3 1 4" /></svg>
