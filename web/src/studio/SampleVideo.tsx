import { useEffect, useRef, useState } from 'react'
import { templates } from '../invitation/model'
import { thumbnailFor } from './designs'
import './sample-video.css'

export type SampleKind = 'invite' | 'save-the-date'

export const sampleLength: Record<SampleKind, string> = { 'save-the-date': '0:15', invite: '0:30' }

// Each design's sample videos (the fictional Aarav & Meera wedding), rendered
// by video/scripts/render-samples.mjs. The server sends this address on to
// the file in S3; the version in it changes when the design does.
export function sampleVideoURL(id: string, kind: SampleKind) {
  const template = templates.find(item => item.id === id)
  return template && `/sample-videos/${template.id}/v${template.version}/${kind}.mp4`
}

const stillPreferred = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A design's sample video in a phone-shaped box. It shows the design's
// picture until a quarter of it is on screen, then loads and plays muted on a loop,
// pausing off screen. For people who prefer reduced motion it waits for them
// to press play. If the video can't be loaded, the picture stays.
// Give it a key of id + kind so a new video starts fresh.
export function SampleVideo({ id, kind, label }: { id: string; kind: SampleKind; label: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const [near, setNear] = useState(false)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [still] = useState(stillPreferred)
  const src = sampleVideoURL(id, kind)
  const poster = thumbnailFor(id)

  useEffect(() => {
    const element = video.current
    if (!element || !('IntersectionObserver' in window)) { setNear(true); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNear(true)
      if (still) return
      if (entry.isIntersecting) element.play().catch(() => {})
      else element.pause()
    }, { threshold: 0.25 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [still])

  if (failed || !src) {
    return poster ? <img src={poster} alt="" loading="lazy" decoding="async" width={390} height={844} /> : null
  }
  function toggle() {
    const element = video.current
    if (!element) return
    if (element.paused) element.play().catch(() => {})
    else element.pause()
  }
  return <>
    <video ref={video} src={near ? src : undefined} poster={poster} muted playsInline loop preload="none" autoPlay={!still && near}
      aria-label={label} onError={() => setFailed(true)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
    <button type="button" className={'sample-video-toggle' + (playing ? '' : ' is-paused')} onClick={toggle}
      aria-label={(playing ? 'Pause ' : 'Play ') + label} />
  </>
}
