// Converts each invitation design's preview.png into preview.webp, the
// thumbnail the gallery and /invitations show. WebP at quality 82 is about a
// third of the PNG's size and looks the same at phone size. It uses the
// browser's own encoder, so no image tools are needed.
//
//   node scripts/preview-webp.mjs [template-id ...] [--quality 0.82] [--lossless]
//
// Keep preview.png: it is the source, and this can be run again from it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const lossless = args.includes('--lossless')
const qualityAt = args.indexOf('--quality')
const quality = qualityAt >= 0 ? Number(args[qualityAt + 1]) : 0.82
const named = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--quality')
const templates = new URL('../src/invitation/templates/', import.meta.url).pathname
const ids = named.length ? named : readdirSync(templates).filter(id => !id.includes('.'))

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const page = await browser.newPage()
for (const id of ids) {
  const png = readFileSync(templates + id + '/preview.png')
  const base64 = await page.evaluate(async ({ data, quality }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d').drawImage(image, 0, 0)
    // Chromium's encoder treats quality 1 as lossless.
    return canvas.toDataURL('image/webp', quality).split(',')[1]
  }, { data: png.toString('base64'), quality: lossless ? 1 : quality })
  const webp = Buffer.from(base64, 'base64')
  writeFileSync(templates + id + '/preview.webp', webp)
  console.log(`${id.padEnd(20)} ${(png.length / 1024).toFixed(0).padStart(5)} KB → ${(webp.length / 1024).toFixed(0).padStart(4)} KB`)
}
await browser.close()
