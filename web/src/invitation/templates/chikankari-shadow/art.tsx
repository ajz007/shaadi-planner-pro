// Chikankari Whisper artwork, drawn freshly in code. Every motif is made of
// "stitches": dashed thread outlines (running stitch), soft shadow-work fills
// (thread seen through sheer muslin) and French knots. Each piece is a
// .cs-part with its own --i, so a motif can stitch itself in part by part.
import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

const at = (i: number) => ({ '--i': i } as CSSProperties)

type ArtProps = { className?: string; reveal?: boolean }
const svgProps = ({ className, reveal }: ArtProps, viewBox: string) => ({
  className: 'cs-art' + (className ? ' ' + className : ''), viewBox, 'aria-hidden': true as const, focusable: 'false' as const,
  ...(reveal ? { 'data-reveal': '' } : {}),
})

// One shape stitched: shadow-work fill under a running-stitch outline.
function Sewn({ d, i, fill = true, transform }: { d: string; i: number; fill?: boolean; transform?: string }) {
  return <g transform={transform}><g className="cs-part" style={at(i)}>
    {fill && <path className="cs-sw" d={d} />}
    <path className="cs-st" d={d} />
  </g></g>
}

const petal = 'M0 -3C5 -7 6.5 -15 0 -20C-6.5 -15 -5 -7 0 -3Z'
const leaf = 'M0 0C6 -6.5 16 -6.5 23 0C16 6.5 6 6.5 0 0Z'

// A five-petal buti with a knotted heart.
function Flower({ x, y, s = 1, r = 0, i }: { x: number; y: number; s?: number; r?: number; i: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    {[0, 1, 2, 3, 4].map(k => <Sewn key={k} d={petal} i={i + k} transform={`rotate(${k * 72})`} />)}
    <g className="cs-part" style={at(i + 5)}>
      <circle className="cs-knot" r="3.2" />
      {[0, 1, 2, 3, 4].map(k => <circle key={k} className="cs-knot is-small" r="1.3"
        cx={Math.sin((k * 72 + 36) * Math.PI / 180) * 7} cy={-Math.cos((k * 72 + 36) * Math.PI / 180) * 7} />)}
    </g>
  </g>
}

function Leaf({ x, y, s = 1, r = 0, i }: { x: number; y: number; s?: number; r?: number; i: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}><g className="cs-part" style={at(i)}>
    <path className="cs-sw" d={leaf} /><path className="cs-st" d={leaf} /><path className="cs-st is-fine" d="M3 0H19" />
  </g></g>
}

function Knots({ points, i }: { points: [number, number, number?][]; i: number }) {
  return <g className="cs-part" style={at(i)}>
    {points.map(([x, y, r = 1.9], k) => <circle key={k} className="cs-knot" cx={x} cy={y} r={r} />)}
  </g>
}

export function Buti(props: ArtProps) {
  return <svg {...svgProps(props, '-26 -26 52 52')}><Flower x={0} y={0} i={0} /></svg>
}

const paisley = 'M58 166C24 166 6 140 8 110C10 80 32 64 50 50C64 39 72 24 66 8C88 14 102 34 102 56C112 72 116 92 114 114C112 146 90 166 58 166Z'

// A keri (paisley) with nested outlines, a row of knots, a net-filled heart
// and a flower in its belly.
export function Paisley(props: ArtProps) {
  return <svg {...svgProps(props, '0 0 122 172')}>
    <Sewn d={paisley} i={0} />
    <g transform="translate(60 114) scale(.86) translate(-60 -114)"><g className="cs-part" style={at(1)}><path className="cs-dots" d={paisley} /></g></g>
    <Sewn d={paisley} i={2} fill={false} transform="translate(60 116) scale(.7) translate(-60 -116)" />
    <g transform="translate(60 120) scale(.48) translate(-60 -120)"><g className="cs-part" style={at(3)}><path className="cs-net" d={paisley} /><path className="cs-st" d={paisley} /></g></g>
    <Flower x={59} y={122} s={.78} i={4} />
    <Leaf x={70} y={52} s={.62} r={-62} i={10} />
    <Knots points={[[74, 26, 2.2], [80, 36], [70, 40, 1.6]]} i={11} />
  </svg>
}

// A corner spray: one curving stem with leaves, three butis and knots.
export function Spray(props: ArtProps) {
  return <svg {...svgProps(props, '0 0 200 200')}>
    <g className="cs-part" style={at(0)}>
      <path className="cs-st is-stem" d="M4 198C40 160 72 122 118 98C150 82 172 70 186 50" />
      <path className="cs-st is-stem" d="M68 128C62 102 70 80 90 64" />
      <path className="cs-st is-stem" d="M118 98C130 120 148 130 170 132" />
    </g>
    <Leaf x={34} y={166} r={-62} i={1} />
    <Leaf x={36} y={164} s={.8} r={-150} i={2} />
    <Leaf x={98} y={110} s={.9} r={-28} i={3} />
    <Leaf x={140} y={88} s={.8} r={-120} i={4} />
    <Leaf x={150} y={126} s={.7} r={30} i={5} />
    <Flower x={90} y={60} s={.92} r={10} i={6} />
    <Flower x={172} y={132} s={.7} r={-20} i={12} />
    <Flower x={184} y={44} s={.6} r={30} i={18} />
    <Knots points={[[112, 140], [120, 148, 1.5], [104, 150, 1.6], [150, 60], [140, 54, 1.4], [60, 96, 1.5], [52, 104]]} i={24} />
  </svg>
}

// A short bel (border vine) for under headings.
export function Bel(props: ArtProps) {
  const half = (flip: boolean) => <g transform={flip ? 'translate(240 0) scale(-1 1)' : undefined}>
    <g className="cs-part" style={at(flip ? 1 : 0)}><path className="cs-st is-stem" d="M10 18C30 8 46 28 68 18S94 10 102 18" /></g>
    <Leaf x={40} y={16} s={.55} r={-150} i={2} />
    <Leaf x={72} y={18} s={.55} r={-30} i={3} />
    <Knots points={[[6, 18, 2.2], [22, 23, 1.4], [56, 12, 1.4]]} i={4} />
  </g>
  return <svg {...svgProps(props, '0 0 240 36')}>{half(false)}{half(true)}<Flower x={120} y={18} s={.6} i={5} /></svg>
}

// The ring around a function's icon: a scalloped rosette.
export function Rosette(props: ArtProps) {
  return <svg {...svgProps(props, '-50 -50 100 100')}>
    <circle className="cs-face" r="36" />
    {Array.from({ length: 12 }, (_, k) => <path key={k} className="cs-st" transform={`rotate(${k * 30})`} d="M-6 -36C-6 -45 6 -45 6 -36" />)}
    <circle className="cs-st" r="31" />
    {Array.from({ length: 12 }, (_, k) => <circle key={k} className="cs-knot is-small" r="1.4"
      cx={Math.sin((k * 30 + 15) * Math.PI / 180) * 41} cy={-Math.cos((k * 30 + 15) * Math.PI / 180) * 41} />)}
  </svg>
}

// The embroidery hoop the guest taps: wooden rings, a brass screw, muslin
// stretched inside with a half-sewn flower, its tracing, and the needle.
export function Hoop({ className }: { className?: string }) {
  const traced = [3, 4]
  return <svg className={'cs-art ' + (className ?? '')} viewBox="0 0 200 222" aria-hidden="true" focusable="false">
    <rect className="cs-hoop-screw" x="88" y="12" width="24" height="22" rx="4" />
    <rect className="cs-hoop-bolt" x="80" y="19" width="40" height="8" rx="4" />
    <circle className="cs-hoop-cloth" cx="100" cy="122" r="80" />
    <circle className="cs-hoop-weave" cx="100" cy="122" r="80" />
    <g transform="translate(100 122) scale(2.3)">
      {[0, 1, 2, 3, 4].map(k => traced.includes(k)
        ? <path key={k} className="cs-trace" d={petal} transform={`rotate(${k * 72})`} />
        : <g key={k} transform={`rotate(${k * 72})`}><path className="cs-sw" d={petal} /><path className="cs-st" d={petal} /></g>)}
      <circle className="cs-knot" r="3" />
    </g>
    <path className="cs-trace" d="M44 150C62 172 84 182 108 184M156 150C140 170 126 178 112 182" />
    <path className="cs-st" d="M44 150C52 160 60 167 70 172" />
    <path className="cs-hoop-thread" d="M146 96C164 112 150 140 130 146C114 152 106 140 114 132" />
    <g transform="rotate(38 150 92)"><path className="cs-hoop-needle" d="M150 40L152.4 46V132L150 140L147.6 132V46Z" /><ellipse className="cs-hoop-eye" cx="150" cy="52" rx=".9" ry="4" /></g>
    <circle className="cs-hoop-ring is-inner" cx="100" cy="122" r="80" />
    <circle className="cs-hoop-ring" cx="100" cy="122" r="88" />
    <circle className="cs-hoop-shine" cx="100" cy="122" r="88" />
  </svg>
}

// A sewing needle trailing its thread, for the opening.
export function Needle({ className }: { className?: string }) {
  return <svg className={'cs-art ' + (className ?? '')} viewBox="0 0 60 60" aria-hidden="true" focusable="false">
    <path className="cs-hoop-thread" d="M10 50C2 40 4 30 14 26" />
    <g transform="rotate(40 30 30)"><path className="cs-hoop-needle" d="M30 2L31.6 6V48L30 54L28.4 48V6Z" /><ellipse className="cs-hoop-eye" cx="30" cy="10" rx=".7" ry="3" /></g>
  </svg>
}

// Text embroidered in shadow work with a running-stitch outline. The viewBox
// is fitted to the text, so any name scales to the width it is given and can
// never overflow.
export function Stitched({ text, className, children }: { text: string; className?: string; children?: ReactNode }) {
  const ref = useRef<SVGTextElement>(null)
  const [box, setBox] = useState('0 -80 300 100')
  useLayoutEffect(() => {
    let live = true
    const fit = () => {
      const element = ref.current
      if (!element || !live) return
      try {
        const b = element.getBBox()
        if (b.width > 0) setBox(`${(b.x - 8).toFixed(1)} ${(b.y - 6).toFixed(1)} ${(b.width + 16).toFixed(1)} ${(b.height + 12).toFixed(1)}`)
      } catch { /* not rendered yet */ }
    }
    fit()
    // Web fonts arrive after the first paint; measure again whenever one lands.
    const fonts = document.fonts
    fonts?.ready.then(fit).catch(() => undefined)
    fonts?.addEventListener?.('loadingdone', fit)
    return () => { live = false; fonts?.removeEventListener?.('loadingdone', fit) }
  }, [text])
  return <svg className={'cs-stitched' + (className ? ' ' + className : '')} viewBox={box} aria-hidden="true" focusable="false">
    <text ref={ref} x="0" y="0">{text}</text>
    {children}
  </svg>
}
