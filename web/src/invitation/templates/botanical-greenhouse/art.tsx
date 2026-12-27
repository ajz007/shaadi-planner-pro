// Glasshouse Botanica artwork: an ironwork glasshouse with fogged panes, and
// pressed plants drawn as flat herbarium specimens. Every shape is generated
// here; colours come from the template's custom properties.
import { useId } from 'react'
import type { ReactNode } from 'react'

type Pt = [number, number]
const r1 = (n: number) => Math.round(n * 10) / 10
const quad = (a: Pt, c: Pt, b: Pt, t: number): Pt => [
  (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
  (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
]
const slope = (a: Pt, c: Pt, b: Pt, t: number) => Math.atan2(
  2 * (1 - t) * (c[1] - a[1]) + 2 * t * (b[1] - c[1]), 2 * (1 - t) * (c[0] - a[0]) + 2 * t * (b[0] - c[0])) * 180 / Math.PI

// A pointed leaf drawn upwards from its base at 0,0.
const leaf = (length: number, width: number) =>
  `M0 0C${r1(width)} ${r1(-length * .28)} ${r1(width * .62)} ${r1(-length * .84)} 0 ${r1(-length)}C${r1(-width * .62)} ${r1(-length * .84)} ${r1(-width)} ${r1(-length * .28)} 0 0Z`
const at = ([x, y]: Pt, angle: number) => `translate(${r1(x)} ${r1(y)}) rotate(${r1(angle + 90)})`

// ---------- Plants, as groups so the glasshouse can reuse them ----------

function frond(a: Pt, c: Pt, b: Pt, count: number, size: number, tone = 'gb-p-leaf'): ReactNode {
  const pinnae: ReactNode[] = []
  for (let i = 0; i < count; i++) {
    const t = .06 + (i / count) * .9
    const point = quad(a, c, b, t), angle = slope(a, c, b, t)
    const length = size * (1 - t * .78) * (i < 2 ? .7 + i * .15 : 1), width = length * .26
    pinnae.push(<path key={'l' + i} className={tone} d={leaf(length, width)} transform={at(point, angle - 58)} />,
      <path key={'r' + i} className={tone} d={leaf(length, width)} transform={at(point, angle + 58)} />)
  }
  return <g>
    <path className="gb-p-stem" d={`M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`} />
    {pinnae}
  </g>
}

function palm(base: Pt, crown: Pt, count: number, size: number, spread = 150, tone = 'gb-p-leaf-2'): ReactNode {
  const blades: ReactNode[] = []
  for (let i = 0; i < count; i++) {
    const angle = -90 - spread / 2 + (spread * i) / (count - 1)
    blades.push(<path key={i} className={tone} d={leaf(size * (.78 + .22 * Math.sin((i / (count - 1)) * Math.PI)), size * .13)}
      transform={at(crown, angle)} />)
  }
  return <g>
    <path className="gb-p-stem" d={`M${base[0]} ${base[1]}Q${base[0] + (crown[0] - base[0]) * .2} ${(base[1] + crown[1]) / 2} ${crown[0]} ${crown[1]}`} />
    {blades}
  </g>
}

function sprig(a: Pt, c: Pt, b: Pt, count: number, size: number): ReactNode {
  const leaves: ReactNode[] = []
  for (let i = 0; i < count; i++) {
    const t = .1 + (i / count) * .88
    const point = quad(a, c, b, t), angle = slope(a, c, b, t), side = i % 2 ? 1 : -1, s = size * (1 - t * .45)
    const rad = (angle + side * 90) * Math.PI / 180
    leaves.push(<ellipse key={i} className={i % 3 ? 'gb-p-leaf-3' : 'gb-p-leaf-2'} cx={r1(point[0] + Math.cos(rad) * s * .9)} cy={r1(point[1] + Math.sin(rad) * s * .9)}
      rx={r1(s * .78)} ry={r1(s)} transform={`rotate(${r1(angle)} ${r1(point[0] + Math.cos(rad) * s * .9)} ${r1(point[1] + Math.sin(rad) * s * .9)})`} />)
  }
  return <g><path className="gb-p-stem" d={`M${a[0]} ${a[1]}Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`} />{leaves}</g>
}

function bloom(center: Pt, size: number, petals = 8): ReactNode {
  const ring = (n: number, length: number, width: number, turn: number, tone: string) => Array.from({ length: n }, (_, i) =>
    <path key={tone + i} className={tone} d={leaf(length, width)} transform={at(center, (360 / n) * i + turn)} />)
  return <g>
    {ring(petals, size, size * .55, 0, 'gb-p-bloom-2')}
    {ring(petals, size * .68, size * .42, 180 / petals, 'gb-p-bloom')}
    <circle className="gb-p-core" cx={center[0]} cy={center[1]} r={r1(size * .2)} />
    {Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2
      return <circle key={i} className="gb-p-dot" cx={r1(center[0] + Math.cos(a) * size * .3)} cy={r1(center[1] + Math.sin(a) * size * .3)} r={r1(size * .045)} />
    })}
  </g>
}

// A ginkgo fan on a short stalk.
const fan = (base: Pt, angle: number, size: number, tone: string) => <g transform={at(base, angle)}>
  <path className="gb-p-stem" d={`M0 0V${-size * .45}`} />
  <path className={tone} d={`M0 ${-size * .42}L${-size * .5} ${-size * .95}Q0 ${-size * 1.22} ${size * .5} ${-size * .95}Z`} />
  <path className="gb-p-vein" d={`M0 ${-size * .44}L${-size * .2} ${-size * 1.05}M0 ${-size * .44}L${size * .2} ${-size * 1.05}M0 ${-size * .44}V${-size * 1.08}`} />
</g>

// The five pressed specimens, each on a 120 × 200 sheet.
const specimens: (() => ReactNode)[] = [
  () => frond([60, 196], [44, 110], [70, 10], 15, 46),
  () => <>{palm([60, 196], [60, 92], 11, 84, 170)}{frond([62, 196], [86, 160], [104, 128], 6, 20, 'gb-p-leaf-3')}</>,
  () => <>{sprig([58, 196], [30, 110], [66, 12], 13, 13)}{sprig([60, 150], [86, 112], [98, 64], 5, 9)}</>,
  () => <>
    <path className="gb-p-stem" d="M60 196Q58 130 62 70" />
    <path className="gb-p-leaf" d={leaf(62, 15)} transform={at([60, 172], -128)} />
    <path className="gb-p-leaf-2" d={leaf(56, 14)} transform={at([61, 140], -50)} />
    <path className="gb-p-leaf-3" d={leaf(34, 9)} transform={at([62, 104], -132)} />
    {bloom([62, 58], 34)}
  </>,
  () => <>
    <path className="gb-p-stem" d="M58 196Q66 120 52 26M60 128Q80 104 96 98M57 86Q38 70 26 66" />
    {fan([52, 30], -95, 34, 'gb-p-leaf-2')}{fan([96, 98], -40, 30, 'gb-p-leaf')}{fan([26, 66], -150, 28, 'gb-p-leaf-3')}
    {fan([62, 150], -20, 26, 'gb-p-leaf-3')}{fan([54, 112], -165, 24, 'gb-p-leaf')}
  </>,
]
export const specimenCount = specimens.length

export function Specimen({ index, className }: { index: number; className?: string }) {
  return <svg className={'gb-specimen ' + (className ?? '')} viewBox="0 0 120 200" aria-hidden="true" focusable="false">
    {specimens[((index % specimens.length) + specimens.length) % specimens.length]()}
  </svg>
}

export function Fern({ className, flip }: { className?: string; flip?: boolean }) {
  return <svg className={'gb-fern ' + (className ?? '')} viewBox="0 0 200 260" aria-hidden="true" focusable="false">
    <g transform={flip ? 'translate(200 0) scale(-1 1)' : undefined}>
      {frond([30, 262], [40, 150], [150, 30], 18, 52)}
      {frond([20, 262], [10, 180], [70, 90], 12, 34, 'gb-p-leaf-2')}
      {frond([40, 262], [110, 230], [196, 170], 11, 30, 'gb-p-leaf-3')}
    </g>
  </svg>
}

export function Sprig({ className }: { className?: string }) {
  return <svg className={'gb-sprig ' + (className ?? '')} viewBox="0 0 160 60" aria-hidden="true" focusable="false">
    {sprig([4, 34], [80, 4], [156, 30], 11, 8)}
  </svg>
}

// A bell-jar cloche for the countdown.
export function Cloche({ className }: { className?: string }) {
  return <svg className={'gb-cloche ' + (className ?? '')} viewBox="0 0 100 120" aria-hidden="true" focusable="false">
    <path className="gb-cloche-glass" d="M14 104V56C14 28 30 14 50 14S86 28 86 56V104Z" />
    <path className="gb-cloche-shine" d="M26 92V58C26 40 34 28 44 24" />
    <circle className="gb-cloche-knob" cx="50" cy="10" r="5" />
    <path className="gb-cloche-base" d="M6 104H94L90 114H10Z" />
  </svg>
}

// ---------- The glasshouse ----------

const wallTop = 232, radius = 168, left = 32, right = 368, base = 500
const doorL = 140, doorR = 260, doorTop = 330

// Inside the glass: palms and ferns lit from within.
function Interior({ width }: { width: number }) {
  return <g className="gb-in-plants">
    {palm([width * .5, 520], [width * .52, 190], 13, 120, 200, 'gb-p-in-2')}
    {palm([width * .18, 520], [width * .2, 330], 9, 80, 170, 'gb-p-in')}
    {palm([width * .82, 520], [width * .8, 300], 9, 86, 170, 'gb-p-in')}
    {frond([width * .3, 510], [width * .2, 440], [width * .08, 400], 10, 30, 'gb-p-in')}
    {frond([width * .7, 510], [width * .8, 440], [width * .94, 400], 10, 30, 'gb-p-in')}
  </g>
}

function Droplets({ id }: { id: string }) {
  return <pattern id={id} width="23" height="29" patternUnits="userSpaceOnUse">
    <circle cx="4" cy="6" r="1.4" /><circle cx="15" cy="3" r=".9" /><circle cx="11" cy="17" r="1.7" />
    <circle cx="20" cy="22" r="1.1" /><circle cx="3" cy="25" r=".8" />
  </pattern>
}

export function Pavilion({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '')
  const house = `M${left} ${base}V${wallTop}A${radius} ${radius} 0 0 1 ${right} ${wallTop}V${base}Z`
  const doorway = `M${doorL} ${base}V${doorTop}A60 60 0 0 1 ${doorR} ${doorTop}V${base}Z`
  const step = (right - left) / 10
  const mullions = Array.from({ length: 9 }, (_, i) => left + step * (i + 1))
  const ribs = Array.from({ length: 11 }, (_, i) => Math.PI + (Math.PI * i) / 10)
  const arc = (r: number) => `M${200 - r} ${wallTop}A${r} ${r} 0 0 1 ${200 + r} ${wallTop}`
  return <svg className={'gb-pavilion-art ' + (className ?? '')} viewBox="0 0 400 560" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={uid + 'c'}><path d={house} /></clipPath>
      <radialGradient id={uid + 'g'} cx="50%" cy="78%" r="70%">
        <stop offset="0" stopColor="var(--gb-in-glow)" /><stop offset="1" stopColor="var(--gb-in-deep)" />
      </radialGradient>
      <Droplets id={uid + 'd'} />
    </defs>
    <g clipPath={`url(#${uid}c)`}>
      <rect width="400" height="560" fill={`url(#${uid}g)`} />
      <Interior width={400} />
      <path className="gb-glass-tint" d={house + doorway} fillRule="evenodd" />
      <g className="gb-fogged">
        <path className="gb-fog-fill" d={house + doorway} fillRule="evenodd" />
        <path className="gb-fog-drops" d={house + doorway} fillRule="evenodd" fill={`url(#${uid}d)`} />
      </g>
    </g>
    <g className="gb-iron">
      <path className="is-heavy" d={house} />
      {ribs.map((a, i) => <path key={i} d={`M${r1(200 + Math.cos(a) * 52)} ${r1(wallTop + Math.sin(a) * 52)}L${r1(200 + Math.cos(a) * radius)} ${r1(wallTop + Math.sin(a) * radius)}`} />)}
      <path d={arc(112)} /><path d={arc(52)} /><path className="is-heavy" d={`M${left} ${wallTop}H${right}`} />
      {mullions.map(x => <path key={x} d={`M${r1(x)} ${wallTop}V${x > doorL - 4 && x < doorR + 4 ? 266 : base}`} />)}
      <path d={`M${left} 300H${doorL}M${doorR} 300H${right}M${left} 410H${doorL}M${doorR} 410H${right}M${left + 8} 266H${right - 8}`} />
      <path className="is-heavy" d={doorway} />
      {[0, 1, 2, 3, 4].map(i => { const a = Math.PI + (Math.PI * (i + 1)) / 6; return <path key={i} d={`M${r1(200 + Math.cos(a) * 18)} ${r1(doorTop + Math.sin(a) * 18)}L${r1(200 + Math.cos(a) * 60)} ${r1(doorTop + Math.sin(a) * 60)}`} /> })}
      <path d={`M182 ${doorTop}A18 18 0 0 1 218 ${doorTop}`} />
      <path className="is-heavy" d="M180 64V44H220V64M176 44A24 22 0 0 1 224 44M200 22V8" />
      <circle className="gb-finial" cx="200" cy="7" r="4" />
      {ribs.map((a, i) => <circle key={'k' + i} className="gb-finial" cx={r1(200 + Math.cos(a) * radius)} cy={r1(wallTop + Math.sin(a) * radius)} r="2.6" />)}
    </g>
    <path className="gb-plinth" d={`M22 ${base}H378V528H22Z`} />
    <path className="gb-plinth-line" d={`M22 514H378M60 ${base}V514M110 ${base}V514M290 ${base}V514M340 ${base}V514M85 514V528M315 514V528`} />
    <path className="gb-step" d="M128 514H272V528H128ZM116 528H284V540H116Z" />
    <g className="gb-pot-plant">
      {frond([66, 478], [40, 420], [30, 384], 9, 22)}{frond([70, 478], [96, 430], [106, 396], 9, 22, 'gb-p-leaf-2')}
      {frond([334, 478], [360, 420], [370, 384], 9, 22)}{frond([330, 478], [304, 430], [294, 396], 9, 22, 'gb-p-leaf-2')}
    </g>
    <path className="gb-pot" d="M44 474H92L86 500H50ZM308 474H356L350 500H314Z" />
    <path className="gb-pot-rim" d="M41 470H95V478H41ZM305 470H359V478H305Z" />
  </svg>
}

// A ridge-roofed side wing on the same 560-high grid as the pavilion.
export function Wing({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '')
  const shape = 'M0 500V330L140 252L280 330V500Z'
  return <svg className={'gb-wing-art ' + (className ?? '')} viewBox="0 0 280 560" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={uid + 'c'}><path d={shape} /></clipPath>
      <radialGradient id={uid + 'g'} cx="50%" cy="85%" r="75%">
        <stop offset="0" stopColor="var(--gb-in-glow)" /><stop offset="1" stopColor="var(--gb-in-deep)" />
      </radialGradient>
      <Droplets id={uid + 'd'} />
    </defs>
    <g clipPath={`url(#${uid}c)`}>
      <rect width="280" height="560" fill={`url(#${uid}g)`} />
      {palm([90, 520], [92, 350], 9, 70, 170, 'gb-p-in')}{palm([200, 520], [196, 370], 9, 60, 170, 'gb-p-in-2')}
      <path className="gb-glass-tint" d={shape} />
      <g className="gb-fogged"><path className="gb-fog-fill" d={shape} /><path className="gb-fog-drops" d={shape} fill={`url(#${uid}d)`} /></g>
    </g>
    <g className="gb-iron">
      <path className="is-heavy" d={shape} />
      {[35, 70, 105, 140, 175, 210, 245].map(x => <path key={x} d={`M${x} ${x <= 140 ? 330 - (x / 140) * 78 : 252 + ((x - 140) / 140) * 78}V500`} />)}
      <path d="M0 330H280M0 410H280" />
      <path className="is-heavy" d="M132 252H148" />
    </g>
    <path className="gb-plinth" d="M-4 500H284V528H-4Z" />
    <path className="gb-plinth-line" d="M-4 514H284M50 500V514M140 500V514M230 500V514M95 514V528M185 514V528" />
  </svg>
}

// One half of the glazed double door; the right half is mirrored in CSS.
export function Door() {
  const uid = useId().replace(/:/g, '')
  return <svg className="gb-door-art" viewBox="0 0 60 170" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs><Droplets id={uid + 'd'} /></defs>
    <path className="gb-glass-tint" d="M6 6H54V124H6Z" />
    <g className="gb-fogged"><path className="gb-fog-fill" d="M6 6H54V124H6Z" /><path className="gb-fog-drops" d="M6 6H54V124H6Z" fill={`url(#${uid}d)`} /></g>
    <path className="gb-door-panel" d="M6 128H54V164H6Z" />
    <g className="gb-iron">
      <path className="is-heavy" d="M2 2H58V168H2Z" />
      <path d="M30 6V124M6 46H54M6 86H54M6 126H54" />
      <path d="M12 134H48V158H12Z" />
    </g>
    <path className="gb-handle" d="M52 92V108" />
    <circle className="gb-handle-knob" cx="52" cy="100" r="3.4" />
  </svg>
}

// The sunburst glazing in the top of an arched window, 2 : 1.
export function Fanlight({ className }: { className?: string }) {
  const bars = Array.from({ length: 9 }, (_, i) => Math.PI + (Math.PI * (i + 1)) / 10)
  return <svg className={'gb-fanlight ' + (className ?? '')} viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <g className="gb-iron">
      <path d="M40 100A60 60 0 0 1 160 100M76 100A24 24 0 0 1 124 100" />
      {bars.map((a, i) => <path key={i} d={`M${r1(100 + Math.cos(a) * 24)} ${r1(100 + Math.sin(a) * 24)}L${r1(100 + Math.cos(a) * 97)} ${r1(100 + Math.sin(a) * 97)}`} />)}
    </g>
  </svg>
}
