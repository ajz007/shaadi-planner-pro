// The truck's horn: a short tune made in the browser, and a shower of flowers.
// Browsers allow sound only after a tap, so call this from a click.
let audio: AudioContext | undefined

export function blowHorn(x: number, y: number) {
  shower(x, y)
  try {
    audio ??= new AudioContext()
    void audio.resume()
    const start = audio.currentTime + .02
    for (const [pitch, at, length] of [[392, 0, .16], [523, .17, .16], [659, .34, .16], [784, .51, .42]]) {
      for (const note of [pitch, pitch * 1.26]) {
        const horn = audio.createOscillator(), volume = audio.createGain()
        horn.type = 'sawtooth'
        horn.frequency.value = note
        volume.gain.setValueAtTime(0, start + at)
        volume.gain.linearRampToValueAtTime(.05, start + at + .02)
        volume.gain.setValueAtTime(.05, start + at + length - .04)
        volume.gain.linearRampToValueAtTime(0, start + at + length)
        horn.connect(volume).connect(audio.destination)
        horn.start(start + at)
        horn.stop(start + at + length)
      }
    }
  } catch { /* A browser without sound still gets the flowers. */ }
}

export function shower(x: number, y: number) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (let i = 0; i < 16; i++) {
    const petal = document.createElement('span')
    petal.className = 'couple-petal'
    petal.setAttribute('aria-hidden', 'true')
    petal.textContent = ['🌼', '🎺', '🎉', '❤️'][i % 4]
    petal.style.left = x + 'px'
    petal.style.top = y + 'px'
    petal.style.setProperty('--x', (Math.random() - .5) * 520 + 'px')
    petal.style.setProperty('--y', -60 - Math.random() * 380 + 'px')
    petal.style.setProperty('--turn', Math.random() * 500 - 250 + 'deg')
    document.body.append(petal)
    window.setTimeout(() => petal.remove(), 1500)
  }
}
