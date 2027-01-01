// The opening of Diyas on the Ghat: diyas leave the bottom step, drift out on
// the current and gather into the couple's names. The names' letter shapes
// come from the real heading on the page, so the lamps line up with the text
// that fades in over them. Fewer lamps on phones; paused while the tab is
// hidden; never started under reduced motion.
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

const phone = () => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px), (pointer: coarse)').matches
const rand = (min: number, max: number) => min + Math.random() * (max - min)
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

type Lamp = { x0: number; y0: number; cx: number; cy: number; x: number; y: number; delay: number; time: number; size: number; phase: number }
export type Gathering = { launch: (from: DOMRect, text: HTMLElement[], waterline: number) => void }

// One pre-drawn lamp: glow, flame and a clay bowl, scaled per lamp.
function sprite(flame: string, glow: string, clay: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  const halo = c.createRadialGradient(32, 30, 0, 32, 30, 30)
  halo.addColorStop(0, glow)
  halo.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = halo
  c.globalAlpha = .55
  c.fillRect(0, 0, 64, 64)
  c.globalAlpha = 1
  c.fillStyle = flame
  c.beginPath()
  c.moveTo(32, 18); c.bezierCurveTo(37, 25, 38, 31, 32, 35); c.bezierCurveTo(26, 31, 27, 25, 32, 18)
  c.fill()
  c.fillStyle = '#fff6d8'
  c.beginPath()
  c.arc(32, 31, 2.2, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = clay
  c.globalAlpha = .8
  c.beginPath()
  c.ellipse(32, 36.5, 6.5, 2.8, 0, 0, Math.PI)
  c.fill()
  c.globalAlpha = 1
  return canvas
}

// Points inside the letters of each element, in viewport pixels.
function letterPoints(elements: HTMLElement[], count: number) {
  const width = window.innerWidth, height = window.innerHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d', { willReadFrequently: true })
  if (!c) return []
  c.fillStyle = '#000'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  let size = 40
  for (const element of elements) {
    const box = element.getBoundingClientRect(), style = getComputedStyle(element)
    size = parseFloat(style.fontSize)
    c.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    c.fillText(element.textContent ?? '', box.left + box.width / 2, box.top + box.height / 2 + size * .04)
  }
  const step = Math.max(3, Math.round(size / 15))
  const data = c.getImageData(0, 0, width, height).data
  const points: [number, number][] = []
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) if (data[(y * width + x) * 4 + 3] > 140) points.push([x, y])
  for (let i = points.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [points[i], points[j]] = [points[j], points[i]] }
  return points.slice(0, count)
}

export function useGathering(canvas: RefObject<HTMLCanvasElement | null>, palette: string) {
  const api = useRef<Gathering>({ launch: () => undefined })
  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const style = getComputedStyle(element)
    const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
    const lampSprite = sprite(read('--gd-flame', '#ffc25a'), read('--gd-glow', '#ff9a2e'), read('--gd-clay', '#7a3e1c'))
    const small = phone()
    let width = 0, height = 0, frame = 0, start = 0, water = 0
    let lamps: Lamp[] = []
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      element.width = Math.round(width * ratio)
      element.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      if (document.hidden) return
      const clock = (now - start) / 1000
      context.clearRect(0, 0, width, height)
      for (const lamp of lamps) {
        const t = Math.min(1, Math.max(0, (clock - lamp.delay) / lamp.time))
        const e = ease(t), u = 1 - e
        // A curve out over the water with the current, then in to the letter.
        const x = u * u * lamp.x0 + 2 * u * e * lamp.cx + e * e * lamp.x
        const bob = Math.sin(clock * 1.7 + lamp.phase) * (t < 1 ? 1.6 : .7)
        const y = u * u * lamp.y0 + 2 * u * e * lamp.cy + e * e * lamp.y + bob
        const flicker = .82 + .18 * Math.sin(clock * 9 + lamp.phase * 3) * Math.sin(clock * 5.3 + lamp.phase)
        const s = lamp.size * (t < 1 ? .85 + .15 * e : 1)
        if (y > water) {
          context.globalAlpha = .22 * flicker
          context.drawImage(lampSprite, x - s * .35, y + s * .12, s * .7, s * 1.5)
        }
        context.globalAlpha = Math.min(1, t * 6) * flicker
        context.drawImage(lampSprite, x - s / 2, y - s / 2, s, s)
      }
      context.globalAlpha = 1
    }
    api.current = {
      launch: (from, text, waterline) => {
        const count = small ? 130 : 240
        const points = letterPoints(text, count)
        water = waterline
        const base = Math.max(14, Math.min(26, (text[0] ? parseFloat(getComputedStyle(text[0]).fontSize) : 60) / 3.2))
        lamps = points.map(([x, y], i) => {
          const x0 = from.left + from.width / 2 + rand(-from.width * .9, from.width * .9), y0 = from.top + from.height * .45 + rand(-6, 10)
          return { x0, y0, x, y, cx: (x0 + x) / 2 + rand(40, 160) * (Math.random() < .7 ? 1 : -1), cy: Math.max(y, y0) + rand(-30, 60),
            delay: (i / points.length) * .6 + rand(0, .2), time: rand(1.2, 1.5), size: base * rand(.85, 1.2), phase: rand(0, Math.PI * 2) }
        })
        start = performance.now()
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(draw)
      },
    }
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); api.current = { launch: () => undefined } }
  }, [canvas, palette])
  return api
}
