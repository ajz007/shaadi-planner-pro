// Scrolling sets the crystals swinging: the scroll speed becomes a sway angle
// on the template root (--cc-sway), which springs back to rest when the guest
// stops, and quick scrolls throw small rainbow glints off crystals in view.
// Off under reduced motion; fewer glints on phones.
import { useEffect } from 'react'
import type { RefObject } from 'react'
import { reducedMotion } from '../../effects'

const isPhone = () => matchMedia('(max-width: 700px), (pointer: coarse)').matches

export function useSway(root: RefObject<HTMLElement | null>, layer: RefObject<HTMLElement | null>, active: boolean, glints: boolean) {
  useEffect(() => {
    const element = root.current
    if (!element || !active || reducedMotion()) return
    const most = isPhone() ? 4 : 8
    let lastY = window.scrollY, lastT = performance.now(), frame = 0, rest = 0, lastGlint = 0

    const glint = () => {
      const box = layer.current
      if (!box || box.childElementCount >= most || document.visibilityState !== 'visible') return
      const height = window.innerHeight
      const crystals = [...element.querySelectorAll<Element>('[data-crystal]')].filter(crystal => {
        const rect = crystal.getBoundingClientRect()
        return rect.bottom > 0 && rect.top < height && rect.width > 0
      })
      if (!crystals.length) return
      const rect = crystals[Math.floor(Math.random() * crystals.length)].getBoundingClientRect()
      const spark = document.createElement('span')
      spark.className = 'cc-glint'
      spark.style.left = rect.left + rect.width / 2 + 'px'
      spark.style.top = rect.top + rect.height * .6 + 'px'
      spark.style.setProperty('--a', Math.round(Math.random() * 360) + 'deg')
      spark.style.setProperty('--d', (28 + Math.random() * 44).toFixed(0) + 'px')
      spark.addEventListener('animationend', () => spark.remove(), { once: true })
      box.appendChild(spark)
    }

    const tick = () => {
      frame = 0
      const now = performance.now(), y = window.scrollY
      const speed = (y - lastY) / Math.max(16, now - lastT)
      lastY = y; lastT = now
      const angle = Math.max(-10, Math.min(10, -speed * 7))
      element.style.setProperty('--cc-sway', angle.toFixed(2) + 'deg')
      window.clearTimeout(rest)
      rest = window.setTimeout(() => element.style.setProperty('--cc-sway', '0deg'), 160)
      if (glints && Math.abs(speed) > .3 && now - lastGlint > 200) { lastGlint = now; glint() }
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(tick) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
      window.clearTimeout(rest)
      element.style.removeProperty('--cc-sway')
      layer.current?.replaceChildren()
    }
  }, [root, layer, active, glints])
}
