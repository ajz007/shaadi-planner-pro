// Renders the couple page's link card: the 1200×630 image WhatsApp and other
// apps show when someone shares a public link (/c/...). It takes the truck
// from a running couple page and swaps the names and plate for words that
// suit any wedding; the link's title carries the real names. The server
// embeds the card (web/assets.go).
//
//   node scripts/couple-card.mjs http://localhost:8080/c/<link>
//
// Writes src/couple/card.jpg. Look at it before committing.
import { chromium } from 'playwright-core'

const url = process.argv[2]
if (!url) throw new Error('Give the address of a couple page.')
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.goto(url, { waitUntil: 'networkidle' })
await page.locator('.couple-truck svg').waitFor()
await page.evaluate(() => {
  const truck = document.querySelector('.couple-truck svg')
  const texts = [...truck.querySelectorAll('text')]
  const [first, ...rest] = texts.filter(text => text.textContent !== 'HORN OK PLEASE')
  first.textContent = 'Shaadi time!'
  first.setAttribute('y', '142')
  first.setAttribute('font-size', '76')
  first.removeAttribute('textLength')
  // The plate is last. A second line of long names, if there is one, goes.
  rest.pop().textContent = 'JUST SAID YES'
  for (const text of rest) text.remove()
  document.body.innerHTML = `<div class="couple-page" style="position:fixed;inset:0"><div class="couple-hero" style="height:630px;display:flex;align-items:center;gap:30px;padding:0 50px">
    <div class="couple-rays"></div><div class="couple-road"></div><div class="couple-truck" style="position:relative;flex:none;width:640px">${truck.outerHTML}</div>
    <p style="position:relative;font:400 96px/1 Modak">Meet the couple</p></div></div>`
  document.querySelector('.couple-truck svg').style.margin = '0'
})
await page.waitForTimeout(300)
await page.screenshot({ path: new URL('../src/couple/card.jpg', import.meta.url).pathname, type: 'jpeg', quality: 80 })
await browser.close()
