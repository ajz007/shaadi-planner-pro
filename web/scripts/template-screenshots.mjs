// Screenshots an invitation template with fictional sample data, at phone and
// desktop sizes, through every stage: opening, then the page in sections.
//
//   npm run build && npx vite preview --port 4173 &
//   node scripts/template-screenshots.mjs <template-id> [palette-or-choice=value ...]
//
// Writes PNGs to web/screenshots/<template-id>/ (ignored by git). Set
// CHROME_PATH to use a specific Chromium; otherwise Playwright's own browser
// is used (install it with: npx playwright-core install chromium).
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const [id, ...pairs] = process.argv.slice(2)
if (!id) { console.error('usage: template-screenshots.mjs <template-id> [option=value ...]'); process.exit(2) }
const base = process.env.PREVIEW_URL ?? 'http://localhost:4173'
const options = Object.fromEntries(pairs.map(pair => pair.split('=')).map(([key, value]) =>
  [key, value === 'true' ? true : value === 'false' ? false : value]))
const out = new URL('../screenshots/' + id + '/', import.meta.url).pathname
mkdirSync(out, { recursive: true })

// The same fictional wedding the public invitations page shows.
const shared = JSON.parse(readFileSync(new URL('../src/invitation/sample-wedding.json', import.meta.url), 'utf8'))
const sample = { ...shared, invitation: { ...shared.invitation, template: { id, version: 1, options } } }

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const problems = []
for (const [label, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', error => problems.push(label + ': ' + error.message))
  page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(label + ': ' + message.text()) })
  page.on('response', response => { if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) problems.push(`${label}: ${response.status()} ${response.url()}`) })
  await page.addInitScript(data => localStorage.setItem('shaadi-invitation-preview', data), JSON.stringify(sample))
  await page.goto(base + '/invitation-preview', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${out}${label}-0-opening.png` })
  // Templates mark the element guests tap with data-open; the page continues on any later tap.
  const opener = page.locator('[data-open]').first()
  if (await opener.count()) {
    await opener.click({ force: true })
    await page.waitForTimeout(1200)
    await page.screenshot({ path: `${out}${label}-1-opening-midway.png` })
    await page.waitForTimeout(2000)
    await page.screenshot({ path: `${out}${label}-2-opened.png` })
    await page.mouse.click(8, 8)
    await page.waitForTimeout(1600)
  } else problems.push(label + ': no element with data-open, so the opening could not be tested')
  const total = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < total; y += 300) { await page.evaluate(v => window.scrollTo(0, v), y); await page.waitForTimeout(90) }
  await page.waitForTimeout(900)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (overflow > 1) problems.push(`${label}: page scrolls sideways by ${overflow}px`)
  for (let y = 0, k = 0; y < total; y += height - 80, k++) {
    await page.evaluate(v => window.scrollTo(0, v), y)
    await page.waitForTimeout(350)
    await page.screenshot({ path: `${out}${label}-page-${String(k).padStart(2, '0')}.png` })
  }
  await page.close()
}
await browser.close()
console.log('Screenshots in', out)
if (problems.length) { console.log('Problems:\n- ' + problems.join('\n- ')); process.exitCode = 1 }
