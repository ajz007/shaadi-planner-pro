// Renders each invitation design's link card: the 1200×630 image WhatsApp and
// other apps show when someone shares an invitation link (/i/...). The card
// shows the design's opening with the sample couple's names, date and
// greeting hidden, so it suits any wedding; the link's title carries the
// real names. The server embeds the cards (web/assets.go).
//
//   npm run build && npx vite preview --port 4173 &
//   node scripts/share-cards.mjs [template-id ...]
//
// Writes src/invitation/templates/<id>/card.jpg. Look at every card before
// committing: a new design can show the sample names in a way this misses.
import { readdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const templates = new URL('../src/invitation/templates/', import.meta.url).pathname
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(templates).filter(id => !id.includes('.'))
const base = process.env.PREVIEW_URL ?? 'http://localhost:4173'
const shared = JSON.parse(readFileSync(new URL('../src/invitation/sample-wedding.json', import.meta.url), 'utf8'))

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
for (const id of ids) {
  const sample = { ...shared, invitation: { ...shared.invitation, template: { id, version: 1, options: {} } } }
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.addInitScript(data => localStorage.setItem('shaadi-invitation-preview', data), JSON.stringify(sample))
  await page.goto(base + '/invitation-preview', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  await page.evaluate(() => {
    // The sample's names, initials, date and greeting, and the preview banner.
    const pattern = /Aarav|Meera|2027|February|Sharma|&|Preview ·|^\s*[AM]\s*$/
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const hide = new Set()
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (pattern.test(node.textContent)) hide.add(node.parentElement)
    for (const element of hide) element.style.visibility = 'hidden'
    // A plate that held only hidden text goes too; artwork stays.
    const onlyHidden = element => [...element.querySelectorAll('*')].concat(element).every(e =>
      [...e.childNodes].every(n => n.nodeType !== 3 || !n.textContent.trim() || hide.has(n.parentElement)))
    for (const element of hide) {
      let box = element.parentElement
      while (box && box !== document.body && box.getBoundingClientRect().width < 700 &&
        !box.querySelector('svg, img, canvas, picture') && onlyHidden(box)) { box.style.visibility = 'hidden'; box = box.parentElement }
    }
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: templates + id + '/card.jpg', type: 'jpeg', quality: 80 })
  await page.close()
  console.log(id)
}
await browser.close()
