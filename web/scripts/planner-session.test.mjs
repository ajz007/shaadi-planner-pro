import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } })
    page.setDefaultTimeout(5000)
    let account = ''
    let reads = 0
    let hold
    await page.route('**/api/workspace/session', async route => {
      await hold
      return account
      ? route.fulfill({ json: { accountId: account, name: 'Same name', professionalPilot: true } })
      : route.fulfill({ status: 503, json: { error: 'Session unavailable' } })
    })
    await page.route('**/api/workspace/professional', route => {
      reads++
      return route.fulfill({ json: { canCreate: true, organizations: [], invitations: [] } })
    })
    await page.goto((process.env.PREVIEW_URL || 'http://127.0.0.1:8080') + '/#professional')
    await page.getByText('Session unavailable').waitFor()
    account = 'first'
    await page.getByRole('button', { name: 'Try again' }).click()
    const field = page.getByLabel('Business name')
    await field.fill('Private draft')
    const focus = async () => {
      const before = reads
      const response = page.waitForResponse(r => r.url().endsWith('/api/workspace/professional'))
      let release
      hold = new Promise(resolve => { release = resolve })
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      try {
        await page.getByText(/Checking account/).waitFor()
        assert.equal(await field.isVisible(), false)
        assert.equal(await page.getByRole('button', { name: 'Create organization' }).count(), 0)
        assert.equal(await page.locator('form').evaluate(form => !!form.closest('[inert]')), true)
      } finally { release() }
      await response
      await field.waitFor()
      assert.equal(reads, before + 1)
    }
    await focus()
    assert.equal(await field.inputValue(), 'Private draft')
    account = 'second'
    await focus()
    assert.equal(await field.inputValue(), '')
    await page.close()
  }
} finally { await browser.close() }
