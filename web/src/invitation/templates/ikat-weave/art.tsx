// Ikat artwork, drawn the way ikat is actually made: as warp threads. Every
// motif is cut into thin vertical threads, and each thread carries its own
// dyed runs. The ends of every run are nudged a little per thread, which gives
// ikat its feathered, slightly blurred edge. Threads can also be pushed out of
// register (a CSS variable per thread) and slide back into line.
import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'

// 0 shows the ground, 1 is the undyed (resist) thread, 2 the main dye, 3 the second dye.
export type Tone = 0 | 1 | 2 | 3
type Run = [number, number, Tone]
export type Shape = (x: number) => Run[]

// A small seeded random so a pattern is the same on every render.
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const diamond = (cx: number, cy: number, rx: number, ry: number, tone: Tone): Shape => x => {
  const d = Math.abs(x - cx) / rx
  if (d >= 1) return []
  const h = ry * (1 - d)
  return [[cy - h, cy + h, tone]]
}

// Concentric diamonds, outermost first, each a fraction of the full size.
export const rings = (cx: number, cy: number, rx: number, ry: number, tones: [number, Tone][]): Shape[] =>
  tones.map(([f, tone]) => diamond(cx, cy, rx * f, ry * f, tone))

// A chevron pointing up (or down), its arms reaching rx either side.
export const chevron = (cx: number, cy: number, rx: number, ry: number, thick: number, tone: Tone, up = true): Shape => x => {
  const d = Math.abs(x - cx) / rx
  if (d >= 1) return []
  const y = up ? cy - ry / 2 + ry * d : cy + ry / 2 - ry * d
  return [[y - thick / 2, y + thick / 2, tone]]
}

export const stripe = (x0: number, x1: number, tone: Tone): Shape => x => x >= x0 && x < x1 ? [[-1e5, 1e5, tone]] : []

type Thread = { x: number; o: number; d: number; paths: string[] }

// Cuts shapes into threads tw wide. feather is how far run ends may wander,
// shift how far a thread may sit out of register.
export function weave(width: number, height: number, tw: number, shapes: Shape[], seed: number, feather: number, shift = 0): Thread[] {
  const random = seeded(seed)
  const count = Math.ceil(width / tw)
  const threads: Thread[] = []
  for (let i = 0; i < count; i++) {
    const x = i * tw, mid = x + tw / 2
    // Later shapes are dyed over earlier ones, so cut what they cover.
    let runs: Run[] = []
    for (const shape of shapes) for (const [a, b, tone] of shape(mid)) {
      const y0 = Math.max(0, a + (random() - .5) * 2 * feather), y1 = Math.min(height, b + (random() - .5) * 2 * feather)
      if (y1 - y0 < .6) continue
      const kept: Run[] = []
      for (const run of runs) {
        if (run[1] <= y0 || run[0] >= y1) { kept.push(run); continue }
        if (run[0] < y0) kept.push([run[0], y0, run[2]])
        if (run[1] > y1) kept.push([y1, run[1], run[2]])
      }
      kept.push([y0, y1, tone])
      runs = kept
    }
    const paths = ['', '', '', '']
    for (const [y0, y1, tone] of runs) if (y1 - y0 >= .6) paths[tone] += `M${x} ${y0.toFixed(1)}h${tw + .4}V${y1.toFixed(1)}h${-(tw + .4)}Z`
    const sign = random() < .5 ? -1 : 1
    threads.push({ x, o: sign * shift * (.3 + random() * .7), d: Math.abs(mid / width - .5) * 2, paths })
  }
  return threads
}

export function Weave({ width, height, threads, className, fit = 'none', live = false }: {
  width: number; height: number; threads: Thread[]; className?: string; fit?: string; live?: boolean
}) {
  if (!live) {
    // A still weave merges every thread into one path per colour.
    const merged = ['', '', '', '']
    for (const thread of threads) thread.paths.forEach((path, tone) => { merged[tone] += path })
    return <svg className={className} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={fit} aria-hidden="true" focusable="false">
      {merged.map((path, tone) => path && <path key={tone} className={'ik-t' + tone} d={path} />)}
    </svg>
  }
  return <svg className={className} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={fit} aria-hidden="true" focusable="false">
    {threads.map((thread, i) => <g key={i} className={'ik-thread' + (i % 2 ? ' is-odd' : '')} style={{ '--o': thread.o.toFixed(1) + 'px', '--d': thread.d.toFixed(3) } as CSSProperties}>
      {thread.paths.map((path, tone) => path && <path key={tone} className={'ik-t' + tone} d={path} />)}
    </g>)}
  </svg>
}

export function useViewport() {
  const read = (): [number, number] => typeof window === 'undefined' ? [390, 844] : [Math.max(320, window.innerWidth), Math.max(480, window.innerHeight)]
  const [size, setSize] = useState(read)
  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setSize(current => {
        const next = read()
        // Ignore small height changes from phone toolbars sliding in and out.
        return Math.abs(next[0] - current[0]) > 2 || Math.abs(next[1] - current[1]) > 120 ? next : current
      }))
    }
    window.addEventListener('resize', update)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', update) }
  }, [])
  return size
}

// ---------- Compositions ----------

// The opening cloth: a lattice of small diamonds, selvedge stripes at both
// edges and one great lozenge in the middle that frames the names.
export function OpeningCloth({ width, height }: { width: number; height: number }) {
  const threads = useMemo(() => {
    const phone = width < 700
    const tw = phone ? 4 : 6
    const cx = width / 2, cy = height / 2
    const rx = Math.min(width * .47, height * .4, 420), ry = Math.min(height * .46, rx * 1.95)
    const shapes: Shape[] = []
    const edge = phone ? 18 : 40
    shapes.push(stripe(0, edge * .34, 2), stripe(edge * .5, edge * .66, 1), stripe(width - edge * .34, width + 1, 2), stripe(width - edge * .66, width - edge * .5, 1))
    // The lattice, kept clear of the lozenge.
    const step = phone ? 56 : 72
    const cols = Math.ceil(width / step) + 1, rows = Math.ceil(height / (step * .9)) + 1
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * step + (r % 2 ? step / 2 : 0) - step / 4, y = r * step * .9
      if (x < edge + 6 || x > width - edge - 6) continue
      if (Math.abs(x - cx) / (rx + step * .35) + Math.abs(y - cy) / (ry + step * .55) < 1) continue
      const sx = step * .24, sy = step * .4
      shapes.push(...rings(x, y, sx, sy, [[1, 1], [.62, 3], [.3, 2]]))
    }
    shapes.push(...rings(cx, cy, rx, ry, [[1, 1], [.92, 2], [.8, 0], [.75, 1], [.68, 3], [.6, 0], [.55, 2], [.5, 0]]))
    return weave(width, height, tw, shapes, 35, phone ? 3.2 : 4.2, phone ? 60 : 80)
  }, [width, height])
  return <Weave className="ik-cloth" width={width} height={height} threads={threads} live />
}

// A narrow horizontal band of motifs: the head of every handloom panel.
export type StripMotif = 'diamonds' | 'arrows' | 'chevrons'
const STRIP_W = 720, STRIP_H = 30
export function Strip({ motif, seed = 1 }: { motif: StripMotif; seed?: number }) {
  const threads = useMemo(() => {
    const shapes: Shape[] = [stripe(-1, STRIP_W + 1, 0)]
    const mid = STRIP_H / 2
    if (motif === 'diamonds') {
      for (let x = 20; x < STRIP_W; x += 40) shapes.push(...rings(x, mid, 15, 13, [[1, 1], [.6, 2]]))
      for (let x = 40; x < STRIP_W; x += 40) shapes.push(diamond(x, mid, 4, 4, 3))
    } else if (motif === 'arrows') {
      for (let x = 18; x < STRIP_W; x += 36) {
        shapes.push(chevron(x, mid - 5, 13, 10, 3.4, 1, true), chevron(x, mid + 3, 13, 10, 3.4, 2, true))
      }
    } else {
      for (let x = 0; x < STRIP_W; x += 48) {
        shapes.push(chevron(x + 12, mid, 12, 16, 4, 1, true), chevron(x + 36, mid, 12, 16, 4, 3, false))
      }
    }
    return weave(STRIP_W, STRIP_H, 3, shapes, seed, 1.4, 9)
  }, [motif, seed])
  return <Weave className="ik-strip" width={STRIP_W} height={STRIP_H} threads={threads} fit="xMidYMid slice" live />
}

// A tall vertical band of stacked motifs.
export function Band({ height, width = 44, motif, seed = 2, live = false, className = 'ik-band' }: {
  height: number; width?: number; motif: 'diamonds' | 'arrows' | 'lattice'; seed?: number; live?: boolean; className?: string
}) {
  const threads = useMemo(() => {
    const cx = width / 2
    const shapes: Shape[] = [stripe(-1, width + 1, 0), stripe(0, width * .1, 2), stripe(width * .9, width + 1, 2)]
    if (motif === 'diamonds') {
      const step = width * 1.5
      for (let y = step / 2; y < height + step; y += step) shapes.push(...rings(cx, y, width * .36, step * .48, [[1, 1], [.68, 2], [.36, 3]]))
    } else if (motif === 'arrows') {
      const step = width * .5
      for (let y = 0, k = 0; y < height + step; y += step, k++) shapes.push(chevron(cx, y, width * .38, width * .32, width * .1, k % 3 === 2 ? 3 : 1, true))
    } else {
      const step = width * .8
      for (let y = 0, k = 0; y < height + step; y += step, k++) {
        shapes.push(diamond(cx + (k % 2 ? -width * .17 : width * .17), y, width * .16, step * .5, k % 2 ? 1 : 3))
      }
    }
    return weave(width, height, Math.max(2, width / 14), shapes, seed, width * .05, width * .3)
  }, [height, width, motif, seed])
  return <Weave className={className} width={width} height={height} threads={threads} fit="xMidYMin slice" live={live} />
}

// The woven diamond that marks each function.
export function FunctionDiamond({ seed }: { seed: number }) {
  const threads = useMemo(() => weave(120, 150, 3, rings(60, 75, 58, 73, [[1, 1], [.86, 2], [.72, 0], [.64, 1], [.52, 3], [.42, 1]]), seed, 2, 10), [seed])
  return <Weave className="ik-fn-diamond" width={120} height={150} threads={threads} live />
}

// The page backdrop: plain ground in the middle, vertical ikat bands either
// side, filling whatever room the screen leaves.
export function Backdrop({ width, height, column }: { width: number; height: number; column: number }) {
  const threads = useMemo(() => {
    const room = (width - column) / 2
    const shapes: Shape[] = []
    if (room < 70) {
      // Phones: a thin selvedge at each edge.
      shapes.push(stripe(0, 4, 2), stripe(6, 8, 1), stripe(width - 4, width + 1, 2), stripe(width - 8, width - 6, 1))
      return weave(width, height, 2, shapes, 7, 0)
    }
    const motifs = ['diamonds', 'arrows', 'lattice'] as const
    const bandW = 54, gap = 26
    let k = 0
    for (let edge = room - 30; edge - bandW > -bandW * .5; edge -= bandW + gap, k++) {
      for (const side of [-1, 1]) {
        const x0 = side < 0 ? edge - bandW : width - edge, cx = x0 + bandW / 2
        const motif = motifs[k % 3]
        shapes.push(stripe(x0, x0 + 5, 2), stripe(x0 + bandW - 5, x0 + bandW, 2))
        if (motif === 'diamonds') for (let y = 40; y < height + 80; y += 80) shapes.push(...rings(cx, y, 20, 38, [[1, 1], [.66, 2], [.32, 3]]))
        else if (motif === 'arrows') for (let y = 0, n = 0; y < height + 30; y += 26, n++) shapes.push(chevron(cx, y, 20, 18, 5, n % 3 === 2 ? 3 : 1, true))
        else for (let y = 0, n = 0; y < height + 50; y += 44, n++) shapes.push(diamond(cx + (n % 2 ? -9 : 9), y, 9, 22, n % 2 ? 1 : 3))
      }
    }
    return weave(width, height, 4, shapes, 11, 2.6)
  }, [width, height, column])
  return <Weave className="ik-backdrop-bands" width={width} height={height} threads={threads} />
}

// A small shuttle for the opening tag.
export function Shuttle({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 120 34" aria-hidden="true" focusable="false">
    <path className="ik-shuttle-body" d="M2 17C22 4 44 2 60 2s38 2 58 15c-20 13-42 15-58 15S22 30 2 17Z" />
    <rect className="ik-shuttle-well" x="38" y="11" width="44" height="12" rx="6" />
    <rect className="ik-shuttle-bobbin" x="44" y="13" width="32" height="8" rx="4" />
    <path className="ik-shuttle-thread" d="M76 17c14 0 22 6 42 6" />
  </svg>
}
