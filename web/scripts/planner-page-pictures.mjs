// Retakes the app pictures on /for-wedding-planners from the public agency demo,
// so they show the real screens. Run after those screens change:
//   npm run build, start the Go server, then node scripts/planner-page-pictures.mjs
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8080'
const wedding = 'owner/aarav-meera/'
// Each picture starts a little above the named text and is `height` tall.
const pictures = [
  ['dashboard', 'owner', page => page.getByRole('heading', { name: 'Dashboard', exact: true }), 22, 760],
  ['guests', wedding + 'guest-list', page => page.getByText('Aarav Sharma', { exact: true }).filter({ visible: true }).first(), 24, 366],
  ['pickups', wedding + 'transportation', page => page.getByText('Varanasi Airport → Royal Residency').filter({ visible: true }).first(), 24, 366],
  ['rooms', wedding + 'accommodation', page => page.getByText('Room 201', { exact: true }).first(), 24, 366],
  ['vendors', wedding + 'vendor-payments', page => page.getByText('Category budget', { exact: true }), 24, 366],
  ['team', 'staff', page => page.getByText('New for you', { exact: true }), 24, 366],
  ['client', 'client', page => page.getByRole('heading', { name: 'Planning milestones' }), 24, 366],
]
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 1900 }, deviceScaleFactor: 2 })
  context.setDefaultTimeout(8000)
  await Promise.all(pictures.map(async ([name, hash, find, above, height]) => {
    const page = await context.newPage()
    await page.goto(base + '/for-wedding-planners/demo#' + hash)
    const target = find(page)
    await target.waitFor({ state: 'visible' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(500)
    const { y } = await target.boundingBox()
    const png = await page.screenshot({ clip: { x: 8, y: Math.round(y - above), width: 374, height } })
    const webp = await page.evaluate(async data => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      canvas.getContext('2d').drawImage(image, 0, 0)
      return canvas.toDataURL('image/webp', .85).split(',')[1]
    }, png.toString('base64'))
    await writeFile(new URL(`../src/planner-page/${name}.webp`, import.meta.url), Buffer.from(webp, 'base64'))
  }))
} finally { await browser.close() }
