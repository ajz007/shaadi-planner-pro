// Run from web/ after npm run build:hosted with CHROME_PATH set.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview, createServer } from 'vite'
const host = '127.0.0.1'
const dev = await createServer({server:{host,port:4942,strictPort:true}})
await dev.listen()
const server = await preview({preview:{host,port:4943,strictPort:true}})
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH,headless:true})
try {
  const ctx = await browser.newContext({permissions:['clipboard-write','clipboard-read']})
  await ctx.route('**/api/storefront-analytics',r=>r.fulfill({json:{measurementID:'G-STUB'}}))
  await ctx.route('https://www.googletagmanager.com/**',r=>r.fulfill({body:''}))
  const page = await ctx.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  for (const port of [4942,4943]) {
    const url = 'http://'+host+':'+port+'/blog/'
    await page.goto(url)
    await page.locator('#filter select').selectOption('Family')
    assert.ok(await page.locator('.card:visible').count() >= 2)
    assert.equal(await page.locator('.card[data-category="Invitations"]:visible').count(),0)
    const links = await page.locator('.card').evaluateAll(cards=>cards.map(c=>c.href))
    for (const link of [url,...links]) {
      await page.goto(link)
      await page.waitForSelector('#analytics')
      assert.equal(await page.locator('h1').count(),1)
      for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:800})
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),link+' '+width)
      }
      assert.ok(await page.evaluate(()=>Array.from(document.images).every(im=>im.alt && (!im.complete || im.naturalWidth))))
    }
    await page.goto(url+'indian-wedding-checklist/')
    await page.locator('.task input').first().check()
    await page.reload()
    await page.waitForSelector('#tasks')
    assert.ok(await page.locator('.task input').first().isChecked())
    await page.goto(url+'whatsapp-wedding-messages/')
    assert.equal(await page.locator('[data-copy]').count(),35)
    await page.locator('[data-copy]').first().click()
    await page.waitForSelector('button:text-is("Copied")')
    await page.goto(url+'wedding-budget/')
    await page.waitForSelector('#analytics')
    const calculate = ()=>page.locator('form button').first().click()
    await calculate()
    assert.match(await page.locator('form output').innerText(),/₹800 /)
    assert.ok(await page.locator('form a[download]').isVisible())
    await page.fill('[name=Venue]','987654')
    await calculate()
    assert.match(await page.locator('form output').innerText(),/Over budget/)
    const count = ()=>page.evaluate(()=>window.dataLayer.filter(e=>e[1]==='budget_calculated').length)
    assert.equal(await count(),2)
    assert.ok(!JSON.stringify(await page.evaluate(()=>window.dataLayer)).includes('987654'))
    const other = await ctx.newPage()
    await other.goto(url)
    await other.click('#analytics')
    await page.waitForSelector('#analytics:text-is("Turn on site analytics")')
    await calculate()
    assert.equal(await count(),2)
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('spp-first-guide')),null)
    await other.close()
    console.log('Passed guide checks on port',port)
  }
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  server.httpServer.close()
  await dev.close()
}
