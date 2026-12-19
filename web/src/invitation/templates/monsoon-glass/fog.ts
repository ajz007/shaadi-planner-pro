// Fog on glass, drawn on a canvas. A fingertip (or the mouse) wipes it away
// with soft-edged dabs, and it can slowly mist over again. The fog colour comes
// from the template's --mg-fog and --mg-fog-2 custom properties.
import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { reducedMotion } from '../../effects'

type Point = [number, number]
export type FogControls = {
  // Wipes along points given in canvas CSS pixels over `ms`, then calls done.
  wipe: (points: Point[], radius: number, ms: number, done?: () => void) => void
  // Fills the whole pane with fog again.
  reset: () => void
}

export function useFog(canvas: RefObject<HTMLCanvasElement | null>, surface: RefObject<HTMLElement | null>, {
  key, interactive, refog, drips = true,
}: { key: string; interactive: boolean; refog: boolean; drips?: boolean }): RefObject<FogControls | null> {
  const controls = useRef<FogControls | null>(null)
  const canWipe = useRef(interactive)
  canWipe.current = interactive

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    let scale = 1, width = 0, height = 0, frame = 0, refogTimer = 0, visible = true
    const style = getComputedStyle(element)
    const fogTop = style.getPropertyValue('--mg-fog').trim() || '#e9eeea'
    const fogBottom = style.getPropertyValue('--mg-fog-2').trim() || fogTop
    const fill = (alpha: number) => {
      const gradient = context.createLinearGradient(0, 0, 0, element.height)
      gradient.addColorStop(0, fogTop)
      gradient.addColorStop(1, fogBottom)
      context.globalCompositeOperation = 'source-over'
      context.globalAlpha = alpha
      context.fillStyle = gradient
      context.fillRect(0, 0, element.width, element.height)
      context.globalAlpha = 1
    }
    const size = () => {
      const rect = element.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      if (Math.round(rect.width) === width && Math.round(rect.height) === height) return
      width = Math.round(rect.width); height = Math.round(rect.height)
      scale = Math.min(window.devicePixelRatio || 1, 1.5)
      element.width = Math.round(width * scale)
      element.height = Math.round(height * scale)
      fill(1)
      if (drips) trails()
    }
    const dab = (x: number, y: number, radius: number, strength = 1) => {
      const r = radius * scale, cx = x * scale, cy = y * scale
      const brush = context.createRadialGradient(cx, cy, 0, cx, cy, r)
      brush.addColorStop(0, 'rgba(0,0,0,1)')
      brush.addColorStop(0.55, 'rgba(0,0,0,.9)')
      brush.addColorStop(1, 'rgba(0,0,0,0)')
      context.globalCompositeOperation = 'destination-out'
      context.globalAlpha = strength
      context.fillStyle = brush
      context.beginPath()
      context.arc(cx, cy, r, 0, Math.PI * 2)
      context.fill()
      context.globalAlpha = 1
    }
    const line = (from: Point, to: Point, radius: number, strength = 1) => {
      const distance = Math.hypot(to[0] - from[0], to[1] - from[1])
      const steps = Math.max(1, Math.ceil(distance / (radius * 0.28)))
      for (let i = 1; i <= steps; i++) dab(from[0] + (to[0] - from[0]) * (i / steps), from[1] + (to[1] - from[1]) * (i / steps), radius, strength)
    }
    // A few thin trails where drops have already run down the glass.
    function trails() {
      for (let i = 0; i < Math.round(width / 70); i++) {
        let x = Math.random() * width, y = Math.random() * height * 0.6
        const end = y + height * (0.25 + Math.random() * 0.5)
        while (y < end) {
          const next: Point = [x + (Math.random() - 0.5) * 3, y + 6 + Math.random() * 8]
          line([x, y], next, 1.4, 0.3)
          x = next[0]; y = next[1]
        }
      }
    }
    size()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : undefined
    observer?.observe(element)

    controls.current = {
      reset: () => fill(1),
      wipe: (points, radius, ms, done) => {
        if (points.length < 2) { done?.(); return }
        const lengths = points.slice(1).map((point, i) => Math.hypot(point[0] - points[i][0], point[1] - points[i][1]))
        const total = lengths.reduce((sum, length) => sum + length, 0)
        if (!ms || reducedMotion()) {
          points.slice(1).forEach((point, i) => line(points[i], point, radius))
          done?.()
          return
        }
        let drawn = 0, last = points[0], start = 0
        const step = (time: number) => {
          if (!start) start = time
          const goal = Math.min(1, (time - start) / ms) * total
          while (drawn < goal) {
            let at = Math.min(goal, drawn + radius * 0.4), walked = 0, index = 0
            while (index < lengths.length - 1 && walked + lengths[index] < at) walked += lengths[index++]
            const t = lengths[index] ? Math.min(1, (at - walked) / lengths[index]) : 1
            const a = points[index], b = points[index + 1]
            const next: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
            line(last, next, radius)
            last = next
            drawn = at
            if (at >= total) break
          }
          if (drawn < total) frame = requestAnimationFrame(step)
          else done?.()
        }
        frame = requestAnimationFrame(step)
      },
    }

    // Guests wipe with a finger while touching, or with the mouse as it moves.
    const target = surface.current
    let previous: Point | null = null
    const at = (event: PointerEvent): Point => {
      const rect = element.getBoundingClientRect()
      return [event.clientX - rect.left, event.clientY - rect.top]
    }
    const move = (event: PointerEvent) => {
      if (!canWipe.current) return
      if (event.pointerType !== 'mouse' && !event.buttons) { previous = null; return }
      const point = at(event)
      const radius = event.pointerType === 'mouse' ? 26 : 30
      if (previous) line(previous, point, radius); else dab(point[0], point[1], radius)
      previous = point
    }
    const lift = () => { previous = null }
    if (target) {
      target.addEventListener('pointermove', move)
      target.addEventListener('pointerdown', move)
      target.addEventListener('pointerup', lift)
      target.addEventListener('pointerleave', lift)
      target.addEventListener('pointercancel', lift)
    }

    // The glass mists over again, a little at a time, while it is on screen.
    let seen: IntersectionObserver | undefined
    if (refog && !reducedMotion()) {
      seen = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting }) : undefined
      seen?.observe(element)
      refogTimer = window.setInterval(() => { if (visible && !document.hidden) fill(0.018) }, 140)
    }

    return () => {
      cancelAnimationFrame(frame)
      clearInterval(refogTimer)
      observer?.disconnect()
      seen?.disconnect()
      if (target) {
        target.removeEventListener('pointermove', move)
        target.removeEventListener('pointerdown', move)
        target.removeEventListener('pointerup', lift)
        target.removeEventListener('pointerleave', lift)
        target.removeEventListener('pointercancel', lift)
      }
      controls.current = null
    }
  }, [canvas, surface, key, refog, drips])

  return controls
}
