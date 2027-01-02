// Moves between sections of a wedding with real records, against the local Go
// server and its test sign-in (SHAADI_LOCAL_TEST_LOGIN=1 and a disposable
// shaadi_local database), with SHAADI_PROFESSIONAL_PILOT=1. Fictional data only.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const base = process.env.PREVIEW_URL || 'http://localhost:8080'
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const wrongScreens = /Sign in to your wedding planner|My weddings/

async function api(page, path, body) {
  return page.evaluate(async ([path, body]) => {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error(path + ': ' + response.status + ' ' + await response.text())
    return response.status === 204 ? undefined : response.json().catch(() => undefined)
  }, [path, body])
}

try {
  await Promise.all([['mobile', 390, 844], ['desktop', 1440, 900]].map(async ([name, width, height]) => {
    const context = await browser.newContext({ viewport: { width, height } })
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    const problems = []
    page.on('pageerror', error => problems.push(error.message))
    await page.goto(base + '/#workspace')
    await page.getByRole('heading', { name: 'Sign in to your wedding planner' }).waitFor()
    await api(page, '/auth/local', { account: 'owner' })
    const { id } = await api(page, '/api/workspace/weddings', { name: 'Navigation ' + name, date: '2027-02-10', timeZone: 'Asia/Kolkata' })
    for (const [guest, phone] of [['Rahul Sample', '+91 98100 00123'], ['Priya Sample', '9820000456'], ['Dev Sample', '']]) {
      await api(page, '/api/workspace/weddings/' + id + '/guests', { name: guest, phone, household: 'Sample family', side: 'Bride', rsvp: 'Pending',
        arrivalDate: '', arrivalTime: '', arrivalMode: '', transportRequired: 'Yes', stayRequired: 'Yes', revision: 0 })
    }

    // Every heading that appears is recorded, however briefly.
    await context.addInitScript(() => {
      window.headings = []
      new MutationObserver(() => {
        const text = document.querySelector('h1')?.textContent
        if (text && window.headings.at(-1) !== text) window.headings.push(text)
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    let requests = []
    const workspace = '**/api/workspace/**'
    await context.route(workspace, async route => {
      requests.push(new URL(route.request().url()).pathname)
      await wait(200)
      await route.continue()
    })
    const wedding = '#workspace/' + id
    const title = text => page.getByRole('heading', { level: 1, name: text, exact: true })
    const open = path => page.evaluate(hash => { window.location.hash = hash }, wedding + path)

    // Opening directly shows neither sign-in nor the wedding list while loading.
    await page.goto(base + '/' + wedding + '/guests')
    await page.reload()
    await page.getByText('3 of 3 guests').waitFor()
    for (const [move, heading] of [[() => open('/accommodation'), 'Accommodation'], [() => open('/guests'), 'Guest List'],
      [() => page.goBack(), 'Accommodation'], [() => open(''), 'Overview'], [() => open('/budget-vs-actual'), 'Budget vs Actual']]) {
      requests = []
      await move()
      await title(heading).waitFor()
      // The idle state can be left over from the last page, so the check has to start first.
      for (let tries = 0; tries < 50 && !requests.some(path => path.endsWith('/weddings/' + id)); tries++) await wait(100)
      await page.waitForLoadState('networkidle')
      assert.ok(!requests.some(path => path.endsWith('/session') || path.endsWith('/weddings')), name + ': signed-in state was loaded again for ' + heading)
      assert.equal(requests.filter(path => path.endsWith('/weddings/' + id)).length, 1, name + ': access should be checked once for ' + heading)
    }
    const seen = await page.evaluate(() => window.headings)
    assert.ok(!seen.some(text => wrongScreens.test(text)), name + ': wrong screen while signed in: ' + seen.join(' > '))

    // A guest is found by phone, and the list comes back as it was left.
    await open('/guests')
    const search = page.getByRole('searchbox', { name: 'Find name or phone' })
    await search.fill('098100 001')
    await page.getByText('1 of 3 guests').waitFor()
    await page.getByRole('link', { name: 'Call Rahul Sample on +91 98100 00123' }).waitFor()
    await open('/accommodation'); await title('Accommodation').waitFor()
    await open('/guests')
    await page.getByText('1 of 3 guests').waitFor()
    assert.equal(await search.inputValue(), '098100 001')
    // A link to awaited replies shows those, not the earlier search.
    await open('/guests?rsvp=awaiting')
    await page.getByText('3 of 3 guests').waitFor()
    assert.equal(await search.inputValue(), '')
    // On a computer side and RSVP are always there; everything else, and all of them on a phone, wait behind Filters.
    assert.equal(await page.getByRole('combobox', { name: 'RSVP status', exact: true }).isVisible(), name === 'desktop')
    assert.equal(await page.getByRole('combobox', { name: 'Arrival mode', exact: true }).isVisible(), false)
    await page.getByRole('button', { name: /^Filters/ }).click()
    await page.getByRole('combobox', { name: 'Arrival mode', exact: true }).waitFor()
    // That link's filter doesn't stay on the guest list or replace the earlier search.
    await open('/guests')
    await page.getByText('1 of 3 guests').waitFor()
    assert.equal(await search.inputValue(), '098100 001')
    assert.equal(await page.getByRole('button', { name: /^Remove filter/ }).count(), 0)
    // Once changed, the view a link opened is kept like any other.
    await open('/guests?rsvp=awaiting')
    await page.getByText('3 of 3 guests').waitFor()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await open('/accommodation'); await title('Accommodation').waitFor()
    await open('/guests')
    await page.getByText('3 of 3 guests').waitFor()
    assert.equal(await search.inputValue(), '')

    // A new guest asks for the basics, and can be found even when a filter hides them.
    await open('/guests'); await title('Guest List').waitFor()
    const replies = page.getByRole('group', { name: 'Guests by RSVP' })
    await replies.getByRole('button', { name: 'Confirmed' }).click()
    await page.getByRole('button', { name: 'Add guest' }).click()
    assert.ok(!await page.getByLabel('Guest arrival date').isVisible())
    await page.getByRole('textbox', { name: 'Guest name' }).fill('Zoya Newcomer')
    await page.getByText('Stay and travel').click()
    await page.getByLabel('Guest stay required').selectOption('Yes')
    // A half-typed date in a closed section is shown, not silently refused.
    await page.getByLabel('Guest arrival date').focus()
    await page.keyboard.type('1')
    await page.getByText('Stay and travel').click()
    assert.ok(!await page.getByLabel('Guest arrival date').isVisible())
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.waitForFunction(() => document.activeElement?.name === 'arrivalDate' && document.activeElement.checkVisibility())
    await page.getByLabel('Guest arrival date').fill('')
    await page.getByRole('button', { name: 'Save guest' }).click()
    await page.getByText('Your search or filters hide Zoya Newcomer.').waitFor()
    await page.getByRole('button', { name: 'Clear filters and show Zoya Newcomer' }).click()
    const newcomer = page.getByRole('article').filter({ hasText: 'Zoya Newcomer' })
    await page.waitForFunction(() => document.activeElement?.textContent.includes('Zoya Newcomer'))
    await newcomer.getByText('Not assigned').waitFor()
    // Bulk edit is on the page itself. Guests a filter found start ticked; without one, guests are ticked by hand.
    const bulkEdit = page.getByRole('button', { name: 'Bulk edit' })
    await replies.getByRole('button', { name: 'No RSVP' }).click()
    await page.getByText('1 of 4 guests').waitFor()
    await bulkEdit.click()
    await page.getByText('1 guest ticked').waitFor()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    assert.ok(await page.getByRole('checkbox', { name: 'Tick Zoya Newcomer' }).isChecked())
    assert.ok(!await page.getByRole('checkbox', { name: 'Tick Priya Sample' }).isChecked())
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForFunction(() => document.activeElement?.textContent === 'Bulk edit')
    await bulkEdit.click()
    await page.getByText('Tick the guests to edit').waitFor()
    assert.equal(await page.getByRole('button', { name: /^Edit \d+ guest/ }).count(), 0)
    await page.getByRole('checkbox', { name: 'Tick Zoya Newcomer' }).check()
    await page.getByRole('button', { name: 'Edit 1 guest' }).click()
    await page.getByRole('heading', { name: 'Edit 1 guest' }).waitFor()
    await page.getByLabel('Change to make').selectOption('rsvp')
    await page.getByLabel('New value').selectOption('Confirmed')
    await page.getByRole('button', { name: 'Update 1 guest' }).click()
    await page.getByText('Updated 1 guest.').waitFor()
    assert.equal(await page.getByRole('checkbox', { name: 'Tick Zoya Newcomer' }).count(), 0)
    // Focus returns to the button the edit began from, and the first press afterwards is not lost to a page shift.
    await page.waitForFunction(() => document.activeElement?.textContent === 'Bulk edit')
    await replies.getByRole('button', { name: '1 Confirmed' }).click()
    await page.getByText('1 of 4 guests').waitFor()
    await page.getByRole('heading', { name: 'Guest List', level: 2 }).focus()
    await replies.getByRole('button', { name: '4 All' }).click()
    await page.getByText('4 of 4 guests').waitFor()

    // Each household keeps its functions, link, replies and follow-up on one card, and a new link is not a sent one.
    await api(page, '/api/workspace/weddings/' + id + '/functions', { name: 'Sangeet night', venue: 'Hall', startsAt: '2027-02-09T19:00' })
    await open('/guest-rsvp'); await title('Guest RSVP').waitFor()
    await page.reload()
    const stages = page.getByRole('group', { name: 'Households by RSVP stage' })
    await stages.getByRole('button', { name: 'No link yet' }).waitFor()
    // Everyone without a link gets one together, and the sending list then offers one household at a time.
    const everyone = await page.context().newPage()
    everyone.setDefaultTimeout(10_000)
    const { id: bulk } = await api(page, '/api/workspace/weddings', { name: 'Bulk ' + name, date: '2027-02-10', timeZone: 'Asia/Kolkata' })
    for (const [guest, phone, household, rsvp] of [['Asha Sample', '9820000001', 'Asha family', 'Pending'], ['Bina Sample', '+91 98200 00002', 'Bina family', 'Pending'],
      ['Chand Sample', '', '', 'Pending'], ['Dina Sample', '', '', 'Declined']]) {
      await api(page, '/api/workspace/weddings/' + bulk + '/guests', { name: guest, phone, household, side: 'Bride', rsvp,
        arrivalDate: '', arrivalTime: '', arrivalMode: '', transportRequired: 'Yes', stayRequired: 'Yes', revision: 0 })
    }
    for (const fn of ['Haldi', 'Reception']) await api(page, '/api/workspace/weddings/' + bulk + '/functions', { name: fn, venue: 'Hall', startsAt: '2027-02-09T19:00' })
    await everyone.goto(base + '/#workspace/' + bulk + '/guest-rsvp')
    const invite = everyone.getByRole('region', { name: 'Invite everyone' }), sending = everyone.getByRole('region', { name: 'Send one by one' })
    await invite.getByLabel('Haldi').uncheck()
    // One answer gets lost after its link was made. The list knows better than to call it failed.
    let lost = false
    await everyone.route('**/weddings/*/guest-rsvp', async route => {
      if (lost || route.request().method() !== 'POST') return route.fallback()
      lost = true
      await route.fetch()
      await route.abort()
    })
    await invite.getByRole('button', { name: 'Create links for 3 households' }).click()
    await invite.getByText('Links created for 3 households. None has been sent yet.').waitFor()
    assert.equal(await invite.getByRole('alert').count(), 0)
    const saved = await everyone.evaluate(id => fetch('/api/workspace/weddings/' + id + '/guest-rsvp').then(response => response.json()), bulk)
    assert.deepEqual(saved.invitations.map(row => row.guest + ' ' + row.function).sort(), ['Asha Sample Reception', 'Bina Sample Reception', 'Chand Sample Reception'])
    // The address isn't on the page after a reload, so the list asks for one that works.
    await everyone.reload()
    await invite.getByRole('button', { name: 'Send 3 one by one' }).click()
    await sending.getByRole('heading', { name: 'Asha family' }).waitFor()
    const chat = await sending.getByRole('link', { name: 'Open in WhatsApp' }).getAttribute('href')
    assert.match(chat, /^https:\/\/wa\.me\/919820000001\?text=/)
    assert.equal((await api(page, '/api/guest-rsvp', { token: decodeURIComponent(chat).split('/rsvp#')[1] })).invitations[0].guest, 'Asha Sample')
    await sending.getByRole('button', { name: 'Sent, next' }).click()
    await sending.getByRole('heading', { name: 'Bina family' }).waitFor()
    await sending.getByText('2 of 3').waitFor()
    await sending.getByRole('button', { name: 'Skip' }).click()
    await sending.getByRole('heading', { name: 'Chand Sample' }).waitFor()
    assert.match(await sending.getByRole('link', { name: 'Open in WhatsApp' }).getAttribute('href'), /^https:\/\/wa\.me\/\?text=/)
    await sending.getByRole('button', { name: 'Sent, next' }).click()
    await sending.getByText('That’s everyone on this list. 1 household still not marked as sent.').waitFor()
    await sending.getByRole('button', { name: 'Close' }).click()
    // Someone else replaces a link while it is open here: its old address must not go out.
    const rsvpPath = '/api/workspace/weddings/' + bulk + '/guest-rsvp'
    const offered = async () => decodeURIComponent(await sending.getByRole('link', { name: 'Open in WhatsApp' }).getAttribute('href')).split('/rsvp#')[1]
    await invite.getByRole('button', { name: 'Send 1 one by one' }).click()
    const dead = await offered()
    const bina = saved.links.find(link => link.id === saved.invitations.find(row => row.guest === 'Bina Sample').linkId)
    await api(page, rsvpPath + '/links/' + bina.id, { action: 'replace', revision: bina.revision })
    await sending.getByRole('button', { name: 'Sent, next' }).click()
    await sending.getByText('Someone replaced this link while it was open here').waitFor()
    const working = await offered()
    assert.notEqual(working, dead)
    assert.equal((await api(page, '/api/guest-rsvp', { token: working })).invitations[0].guest, 'Bina Sample')
    await sending.getByRole('button', { name: 'Stop for now' }).click()
    await invite.getByRole('button', { name: 'Remind 2 waiting' }).click()
    assert.match(decodeURIComponent(await sending.getByRole('link', { name: 'Open in WhatsApp' }).getAttribute('href')), /A gentle reminder/)
    assert.ok(await everyone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    await everyone.close()
    const family = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Sample family' }) })
    await page.getByLabel('Find household or guest').fill('priya')
    await page.getByText(/^1 of \d households/).waitFor()
    await family.getByText('Create link or follow-up').click()
    await family.getByRole('button', { name: 'Create RSVP link' }).click()
    await family.getByText('RSVP link created. It has not been sent yet.').waitFor()
    await stages.getByRole('button', { name: '1 Not marked as sent' }).click()
    const guestLink = await family.getByLabel('Private link').inputValue()
    await stages.getByRole('button', { name: /All$/ }).click()
    await family.getByRole('button', { name: 'Mark as sent' }).click()
    await family.getByText('Marked as sent.', { exact: true }).waitFor()
    await stages.getByRole('button', { name: '1 Waiting for reply' }).waitFor()
    // After leaving the page the link can be sent again, and the first address still works.
    await page.reload()
    await page.getByLabel('Find household or guest').fill('priya')
    await family.getByText('Replies, link and follow-up').click()
    await family.getByRole('button', { name: 'Send again' }).click()
    await family.getByText('Ready to send again. The link they already have still works.').waitFor()
    assert.notEqual(await family.getByLabel('Private link').inputValue(), guestLink)
    assert.match(await family.getByRole('link', { name: 'Send reminder on WhatsApp' }).getAttribute('href'), /^https:\/\/wa\.me\/\d*\?text=/)
    // A guest's own reply counts for the address it came through, not for the one that replaces it.
    const { invitations } = await api(page, '/api/guest-rsvp', { token: guestLink.split('#')[1] })
    await family.getByRole('button', { name: 'Mark as not sent' }).click()
    await stages.getByRole('button', { name: '1 Not marked as sent' }).waitFor()
    await api(page, '/api/guest-rsvp', { token: guestLink.split('#')[1], replies: [{ id: invitations.find(row => row.guest === 'Rahul Sample').id, status: 'declined', revision: 1 }] })
    await page.getByText('Headcounts by function').click()
    await page.getByRole('button', { name: 'Refresh replies' }).click()
    await stages.getByRole('button', { name: '1 Waiting for reply' }).waitFor()
    page.once('dialog', dialog => void dialog.accept())
    await family.getByRole('button', { name: 'Replace link' }).click()
    await stages.getByRole('button', { name: '1 Not marked as sent' }).waitFor()
    await family.getByRole('button', { name: 'Mark as sent' }).click()
    await stages.getByRole('button', { name: '1 Waiting for reply' }).waitFor()
    for (const guest of ['Rahul', 'Priya', 'Dev']) {
      await family.getByLabel('Reply for ' + guest + ' Sample, Sangeet night').selectOption('attending')
      await family.getByText('Reply saved for ' + guest + ' Sample.').waitFor()
    }
    await stages.getByRole('button', { name: '1 All replied' }).waitFor()
    await family.getByText('3 attending', { exact: true }).waitFor()
    // Replacing the link keeps the replies, and the new address starts unsent.
    page.once('dialog', dialog => void dialog.accept())
    await family.getByRole('button', { name: 'Replace link' }).click()
    await family.getByText('New RSVP link created. It has not been sent yet.').waitFor()
    assert.notEqual(await family.getByLabel('Private link').inputValue(), guestLink)
    await family.getByText('Not marked as sent').waitFor()
    await family.getByRole('button', { name: 'Add follow-up for Sample family' }).click()
    await family.getByLabel('Follow up on').fill('2026-01-05')
    await family.getByLabel('Next step').fill('Ask about parking')
    await family.getByRole('button', { name: 'Save follow-up' }).click()
    await family.getByText('Follow-up saved.').waitFor()
    await stages.getByRole('button', { name: '1 Follow-up due' }).waitFor()
    await open('/rsvp-follow-up'); await title('RSVP Follow-up').waitFor()
    await page.getByRole('article').getByText('Ask about parking').waitFor()
    await page.getByRole('link', { name: 'View function replies for Sample family' }).click()
    await page.getByText('Opened from RSVP Follow-up').waitFor()
    await family.getByLabel('Reply for Dev Sample, Sangeet night').waitFor()

    // A pickup card shows whether the driver has confirmed.
    await page.evaluate(async id => {
      const url = '/api/workspace/weddings/' + id
      const [guest] = await (await fetch(url + '/guests')).json()
      for (const [driver, driverConfirmed, status] of [['Asha', 'Yes', 'Planned'], ['Bina', '', 'Planned'], ['Chetan', '', 'Completed']]) {
        const response = await fetch(url + '/transportation', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: '2027-02-09', time: '10:00', pickupPoint: 'Airport', dropPoint: 'Hotel ' + driver, vehicle: '', vehicleNumber: '', driver,
            notes: '', ownerId: '', status, driverConfirmed, pickupPlaceId: '', dropPlaceId: '', passengers: [{ id: guest.id, revision: guest.revision }], revision: 0 }) })
        if (!response.ok) throw new Error('pickup: ' + await response.text())
      }
    }, id)
    await open('/transportation?layout=cards')
    const card = driver => page.locator('article', { hasText: 'Hotel ' + driver })
    await card('Asha').getByText('Driver confirmed: Yes').waitFor()
    await card('Bina').getByText('Driver confirmed: Not recorded').waitFor()
    assert.equal(await card('Chetan').getByText('Driver confirmed').count(), 0)
    // Guests without a pickup come first, and a card's own buttons record the driver's answer and a late arrival.
    const checks = page.getByRole('group', { name: 'Pickups to check' })
    await checks.getByRole('button', { name: 'Guests need a pickup' }).waitFor()
    await checks.getByRole('button', { name: '1 Driver not confirmed' }).click()
    await page.getByText('1 of 3 pickups').waitFor()
    await card('Bina').getByRole('button', { name: 'Driver confirmed' }).click()
    await page.getByText('Driver confirmed.', { exact: true }).waitFor()
    await checks.getByRole('button', { name: '3 Pickups' }).click()
    await card('Bina').getByText('Driver confirmed: Yes').waitFor()
    await card('Bina').getByRole('button', { name: 'Late or changed' }).click()
    await page.getByLabel('New arrival date').fill('2027-02-09')
    await page.getByLabel('New arrival time').fill('12:30')
    await page.getByLabel('Pickup time').fill('13:00')
    await page.getByRole('button', { name: 'Save new time' }).click()
    await card('Bina').getByText('New arrival and pickup time saved.').waitFor()
    await card('Bina').getByText('9 Feb 2027 · 13:00').waitFor()
    await card('Bina').getByText('Driver confirmed: Not recorded').waitFor()
    // The same guest is on another open pickup, which now needs a look.
    await card('Asha').getByText('Needs review').waitFor()
    // Someone else in the car is named when only one guest is late, and a ride on departure day leaves the arrival alone.
    await page.evaluate(async id => {
      const url = '/api/workspace/weddings/' + id
      const post = (path, body) => fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(async response => { if (!response.ok) throw new Error(path + ': ' + await response.text()); return response.json() })
      const guest = (name, arrivalTime) => post('/guests', { name, arrivalDate: '2027-02-09', arrivalTime, departureDate: '2027-02-11', transportRequired: 'Yes' })
      const passengers = [{ id: (await guest('Esha Early', '09:00')).id, revision: 1 }, { id: (await guest('Lalit Late', '09:20')).id, revision: 1 }]
      for (const [dropPoint, date] of [['Hotel Shared', '2027-02-09'], ['Hotel to airport', '2027-02-11']]) {
        await post('/transportation', { date, time: '10:00', pickupPoint: 'Start', dropPoint, status: 'Planned', passengers })
      }
    }, id)
    await page.getByLabel('More actions').click()
    // On a phone this page's button and menu drop below a long title, and the menu still opens on the screen.
    assert.ok(await page.locator('.header-menu > div').evaluate(menu => { const box = menu.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth }), name + ': the menu runs off the screen')
    await page.getByRole('button', { name: 'Refresh transportation' }).click()
    await card('Shared').getByRole('button', { name: 'Late or changed' }).click()
    assert.equal(await page.getByText('will also be collected at the new time').count(), 0)
    await page.getByLabel('New arrival time').fill('10:00')
    await page.getByText('Lalit Late will also be collected at the new time').waitFor()
    await card('Shared').getByRole('button', { name: 'Cancel' }).click()
    await card('to airport').getByRole('button', { name: 'Edit pickup' }).waitFor()
    assert.equal(await card('to airport').getByRole('button', { name: 'Late or changed' }).count(), 0)
    // Moving the arrival again moves the pickup by as much.
    await card('Bina').getByRole('button', { name: 'Late or changed' }).click()
    await page.getByLabel('New arrival time').fill('14:00')
    assert.equal(await page.getByLabel('Pickup time').inputValue(), '14:30')
    await card('Bina').getByRole('button', { name: 'Cancel' }).click()

    // Guests from different families are ticked together, given a station and sent on one pickup.
    await page.evaluate(async id => {
      for (const [name, household] of [['Bulk Dubey', 'Dubey'], ['Bulk Tiwari', 'Tiwari'], ['Bulk Later', 'Later']]) {
        const response = await fetch('/api/workspace/weddings/' + id + '/guests', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, household, arrivalDate: '2027-02-08', arrivalTime: '07:00', arrivalMode: 'Train', transportRequired: 'Yes' }) })
        if (!response.ok) throw new Error(name + ': ' + await response.text())
      }
    }, id)
    await page.getByLabel('More actions').click()
    await page.getByRole('button', { name: 'Refresh transportation' }).click()
    await page.getByLabel('Pickup and arrival date').selectOption('2027-02-08')
    await page.getByRole('checkbox', { name: /Bulk Dubey/ }).check()
    await page.getByRole('checkbox', { name: /Bulk Tiwari/ }).check()
    await page.getByRole('button', { name: 'Set station or airport' }).click()
    await page.getByLabel('Where do they get off?').fill('Pune Junction')
    await page.getByRole('button', { name: 'Save for 2 guests' }).click()
    await page.getByText('Pune Junction saved for 2 guests.').waitFor()
    await page.getByLabel('Arriving at').selectOption('Pune Junction')
    assert.equal(await page.getByRole('checkbox', { name: /Bulk Later/ }).count(), 0, name + ': the list is not narrowed to one station')
    await page.getByRole('button', { name: 'Assign pickup to 2 guests' }).click()
    await page.getByText('Passengers · 2 selected').waitFor()
    assert.deepEqual(await page.locator('form [name="date"], form [name="time"], form [name="pickupPoint"]').evaluateAll(fields => fields.map(field => field.value)),
      ['2027-02-08', '07:00', 'Pune Junction'], name + ': what the guests share is not filled in')
    await page.locator('form [name="dropPoint"]').fill('Hotel Bulk Long Name Palace and Convention Centre')
    await page.getByRole('button', { name: 'Save pickup' }).click()
    await card('Bulk').getByText('2 passengers').waitFor()
    // Someone left over can join that pickup.
    await page.getByRole('checkbox', { name: /Bulk Later/ }).check()
    await page.getByLabel('Which pickup').selectOption({ label: '8 Feb 2027 · 07:00 · Pune Junction → Hotel Bulk Long Name Palace and Convention Centre' })
    // A long route stays inside the bar, on the narrowest phones too.
    for (const wide of [320, width]) {
      await page.setViewportSize({ width: wide, height })
      assert.ok(await page.evaluate(() => {
        const bar = document.querySelector('.guest-selection-bar').getBoundingClientRect(), select = document.querySelector('.pickup-target').getBoundingClientRect()
        return document.documentElement.scrollWidth <= innerWidth && select.left >= bar.left && select.right <= bar.right
      }), name + ': a long route runs off the page at ' + wide)
    }
    await page.getByRole('button', { name: 'Add 1 guest', exact: true }).click()
    await page.getByText('Passengers · 3 selected').waitFor()
    await page.getByRole('button', { name: 'Save pickup' }).click()
    await card('Bulk').getByText('3 passengers').waitFor()

    // A hotel booked before anyone is marked as staying shows its rooms all the same.
    const early = await api(page, '/api/workspace/weddings', { name: 'Rooms first ' + name, date: '2027-02-10', timeZone: 'Asia/Kolkata' })
    await api(page, '/api/workspace/weddings/' + early.id + '/rooms/hotel', { id: '', placeId: '', name: 'Early Hotel', checkIn: '2027-02-09', checkOut: '2027-02-11', showGuests: false,
      sets: [{ beds: 2, for: '', checkIn: '', checkOut: '', count: 2, ratePaise: 0 }] })
    await page.goto(base + '/#workspace/' + early.id + '/accommodation')
    await page.locator('.room-board').getByRole('group', { name: 'Double 2', exact: true }).waitFor()

    // Rooms: guests without a room, free beds and check-in dates come first; choosing a room from the list places a guest.
    await page.evaluate(async id => {
      const post = (path, body) => fetch('/api/workspace/weddings/' + id + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(async response => { if (!response.ok) throw new Error(path + ': ' + await response.text()); return response })
      const stay = (name, more) => post('/guests', { name, stayRequired: 'Yes', ...more }).then(response => response.json()).then(guest => guest.id)
      const first = await stay('Room Rekha', { arrivalDate: '2027-02-08', departureDate: '2027-02-11' })
      const second = await stay('Room Ravi', { arrivalDate: '2027-02-09', departureDate: '2027-02-12' })
      await stay('Room Uma', { arrivalDate: '2027-02-09' })
      await post('/rooms/plan', { rooms: [{ label: 'Lotus', beds: 3, guests: [first] }, { label: 'Tulsi', beds: 1, guests: [second] }] })
    }, id)
    await open('/accommodation'); await title('Accommodation').waitFor()
    const planner = page.locator('.room-planner')
    const roomSummary = planner.locator('.room-planner-summary')
    const openMore = async () => { const button = planner.getByRole('button', { name: 'Hotels and more' }); if (await button.getAttribute('aria-expanded') !== 'true') await button.click() }
    const closeMore = async () => { const button = planner.getByRole('button', { name: 'Hotels and more' }); if (await button.getAttribute('aria-expanded') === 'true') await button.click() }
    // Everyone across all the days is what opens; the cards are kept under "Hotels and more".
    const openCards = async () => { await openMore(); await planner.getByRole('button', { name: 'Show room cards' }).click() }
    await roomSummary.getByText('7 guests staying · 5 without a room · 2 free beds in 2 rooms').waitFor()
    assert.ok(await planner.evaluate(node => node.querySelector('.room-work').getBoundingClientRect().top - node.getBoundingClientRect().top) < 420, name + ': the guests and rooms start too far down')
    await openCards()
    await planner.getByText('Not in a room yet · 5').waitFor()
    const room = label => planner.locator('article').filter({ has: page.getByRole('button', { name: label, exact: true }) })
    assert.match(await room('Lotus').innerText(), /8 Feb – 11 Feb · 2 free beds/)
    // A room reads as a few lines until it's opened, and only one is open at a time.
    assert.equal(await planner.getByRole('button', { name: /^One more bed/ }).count(), 0)
    await planner.getByRole('button', { name: 'Edit Lotus', exact: true }).click()
    await planner.getByRole('button', { name: 'One more bed in Lotus' }).waitFor()
    await planner.getByRole('button', { name: 'Edit Tulsi', exact: true }).click()
    assert.equal(await planner.getByRole('button', { name: 'One more bed in Lotus' }).count(), 0)
    await planner.getByRole('button', { name: 'Done editing Tulsi', exact: true }).click()
    await planner.getByRole('button', { name: '1 With free beds' }).click()
    assert.equal(await planner.locator('article').count(), 1)
    await planner.getByRole('button', { name: '2 All rooms' }).click()
    // Every room is offered: one with a free bed first, a full one with what it would need.
    await planner.getByRole('button', { name: /^Room Uma/ }).click()
    const choice = planner.getByLabel('Room for Room Uma')
    assert.deepEqual(await choice.locator('option:not([disabled])').allInnerTexts(), ['Lotus · 2 free', 'Tulsi · full, needs 1 extra mattress', 'A new room'])
    // Browsing the list moves no one until Move, and a room someone else has just filled is refused with the reason.
    const lotus = (await page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/rooms').then(response => response.json()), id)).rooms
      .find(room => room.label === 'Lotus').id
    const lotusBeds = beds => page.evaluate(([path, beds]) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Lotus', beds }) }).then(response => response.status), ['/api/workspace/weddings/' + id + '/rooms/' + lotus, beds])
    await choice.selectOption({ label: 'Lotus · 2 free' })
    assert.match(await roomSummary.innerText(), /5 without a room/)
    assert.equal(await lotusBeds(1), 204)
    await planner.getByRole('button', { name: 'Move', exact: true }).click()
    await planner.getByText('That room has just filled up. Choose another room.').waitFor()
    assert.match(await roomSummary.innerText(), / 0 free beds/)
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    assert.equal(await lotusBeds(3), 204)
    await page.reload(); await openCards()
    await planner.getByRole('button', { name: /^Room Uma/ }).click()
    await choice.selectOption({ label: 'Lotus · 2 free' })
    await planner.getByRole('button', { name: 'Move', exact: true }).click()
    await room('Lotus').getByRole('button', { name: /^Room Uma/ }).waitFor()
    assert.match(await roomSummary.innerText(), /4 without a room/)
    await openMore()
    // Unsettled sharing choices are flagged before a plan replaces the rooms, and saying no keeps them.
    await planner.getByRole('button', { name: 'Compare sharing plans' }).click()
    await planner.getByText(/Settle before you use a plan: \d+ guests/).waitFor()
    let asked = ''
    page.once('dialog', dialog => { asked = dialog.message(); return dialog.dismiss() })
    await planner.getByRole('button', { name: 'Use this plan' }).first().click()
    assert.match(asked, /not marked as a man, woman or child yet[^]*in place of your current rooms/)
    await planner.getByRole('button', { name: 'Close plans' }).click()
    assert.equal(await planner.locator('article').count(), 2)
    // One person too many is never stopped: the room says it needs a mattress, and on which nights.
    await room('Tulsi').getByRole('button', { name: /^Room Ravi/ }).waitFor()
    await room('Lotus').getByRole('button', { name: /^Room Uma/ }).click()
    await choice.selectOption({ label: 'Tulsi · full, needs 1 extra mattress' })
    await planner.getByRole('button', { name: 'Move', exact: true }).click()
    await room('Tulsi').getByText('Needs 1 extra mattress, 9 Feb – 12 Feb').waitFor()
    await planner.getByRole('heading', { name: '1 extra mattress to arrange' }).waitFor()
    // A hotel's rooms are told line by line: who they are for, and the nights when not the hotel's.
    await planner.getByRole('button', { name: 'Add hotel', exact: true }).click()
    const hotelForm = planner.locator('.room-hotel-form'), line = number => hotelForm.getByRole('group', { name: 'Rooms, line ' + number })
    const typed = hotelForm.getByLabel('Saved place')
    if (await typed.count()) await typed.selectOption('')
    await hotelForm.getByLabel('Hotel name').fill('Lines Hotel')
    await hotelForm.getByLabel('Check-in').fill('2027-02-08'); await hotelForm.getByLabel('Check-out').fill('2027-02-11')
    await line(1).getByLabel('Rooms', { exact: true }).fill('3'); await line(1).getByRole('combobox', { name: 'For', exact: true }).selectOption('bride')
    await hotelForm.getByRole('button', { name: 'Add another line' }).click()
    await line(2).getByLabel('Rooms', { exact: true }).fill('2'); await line(2).getByRole('combobox', { name: 'For', exact: true }).selectOption('+')
    await line(2).getByLabel('Group name').fill('Band')
    await line(2).getByLabel(/Different nights/).check()
    await line(2).getByLabel('Check-in').fill('2027-02-10')
    await hotelForm.getByRole('button', { name: 'Add hotel', exact: true }).click()
    await planner.getByText('3 for the bride’s side, 2 for Band').waitFor()
    const groupTab = name => planner.locator('.room-more').getByRole('group', { name: 'Rooms for' }).getByRole('button', { name })
    await groupTab('2 Band').click()
    await planner.getByRole('heading', { name: '2 of 5 booked rooms are for Band' }).waitFor()
    const nights = planner.locator('.room-nights-list li')
    assert.match(await nights.filter({ hasText: '10 Feb' }).innerText(), /2 free of 2/)
    assert.equal(await planner.locator('article').count(), 2)
    await groupTab('Everyone').click()
    // A form opened before a room changed elsewhere is refused, rather than adding rooms twice; an up-to-date one saves.
    const bookings = planner.locator('.room-hotels'), editHotel = async () => { await openMore(); await bookings.getByRole('button', { name: 'Edit hotel and rooms' }).first().click() }
    const roomsNow = () => page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/rooms').then(response => response.json()).then(saved => saved.rooms), id)
    await editHotel()
    const changed = (await roomsNow()).find(room => room.for === 'bride')
    await api(page, '/api/workspace/weddings/' + id + '/rooms/' + changed.id, { label: changed.label, beds: changed.beds, for: 'groom' })
    await hotelForm.getByRole('button', { name: 'Save hotel' }).click()
    await planner.getByText('rooms have changed since you opened this form').waitFor()
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    await page.reload(); await editHotel()
    await hotelForm.getByRole('button', { name: 'Save hotel' }).click()
    await hotelForm.waitFor({ state: 'detached' })
    assert.equal((await roomsNow()).filter(room => room.hotelId).length, 5)
    // Filling rooms shows what would change first. A plan made before someone else moved a guest is refused, then made again.
    await planner.getByRole('button', { name: 'Fill rooms automatically' }).click()
    const filling = planner.locator('.room-fill'), saveFill = filling.getByRole('button', { name: 'Save these rooms' })
    await filling.getByText(/guests? gets? a room/).first().waitFor()
    await filling.getByLabel(/Use the other side/).check()
    await filling.locator('.room-fill-list li').first().waitFor()
    const unbooked = (await roomsNow()).find(room => !room.hotelId && room.guests.length), target = (await roomsNow()).find(room => room.hotelId && !room.guests.length)
    await api(page, '/api/workspace/weddings/' + id + '/rooms/move', { guest: unbooked.guests[0], room: target.id, beds: 2 })
    await saveFill.click()
    await planner.getByText('Some guests were moved since this plan was made').waitFor()
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    for (const wide of [1366, 390, 360]) {
      await page.setViewportSize({ width: wide, height })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': filling rooms runs off the page at ' + wide)
    }
    await page.setViewportSize({ width, height })
    await filling.locator('.room-fill-list li').first().waitFor()
    await filling.getByLabel(/Rooms to keep empty/).selectOption('1')
    await filling.getByRole('status').getByText(/guests? gets? a room|No guests to place/).waitFor()
    await filling.getByLabel(/Rooms to keep empty/).selectOption('0')
    await filling.getByLabel(/Add one extra mattress/).check()
    await filling.locator('.room-fill-list li').first().waitFor()
    const housed = (await roomsNow()).filter(room => room.hotelId).flatMap(room => room.guests).length
    await saveFill.click()
    await planner.getByText(/Rooms saved\. \d+ guests? ha/).waitFor()
    assert.equal(await filling.count(), 0)
    assert.ok((await roomsNow()).filter(room => room.hotelId).flatMap(room => room.guests).length > housed)
    // The choices are there next time, for everyone on the wedding.
    await page.reload(); await planner.getByRole('button', { name: 'Fill rooms automatically' }).click()
    assert.ok(await filling.getByLabel(/Add one extra mattress/).isChecked() && await filling.getByLabel(/Use the other side/).isChecked())
    assert.ok(await filling.getByLabel(/Keep guests who already have/).isChecked())
    // Someone who arrives in the small hours can have the night before.
    await api(page, '/api/workspace/weddings/' + id + '/guests', { name: 'Early Esha', stayRequired: 'Yes', arrivalDate: '2027-02-10', arrivalTime: '03:30', departureDate: '2027-02-11' })
    await page.reload(); await planner.getByRole('button', { name: /before 6 am/ }).click(); await planner.getByText('Early Esha (10 Feb, 3:30 am)').waitFor()
    const people = async night => Number((await nights.filter({ hasText: night }).innerText()).match(/(\d+) (?:person|people) staying/)[1]), ninth = await people('9 Feb')
    await planner.getByRole('button', { name: 'Count the night before too' }).click()
    await planner.getByRole('button', { name: 'Count from the day they arrive' }).waitFor()
    assert.equal(await people('9 Feb'), ninth + 1)
    // The board: a family is one bar, moves together or one by one, and a change made elsewhere meanwhile is refused.
    const kin = await page.evaluate(async id => {
      const base = '/api/workspace/weddings/' + id, post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json())
      const made = []
      for (const [name, arrivalDate] of [['Board Bela', '2027-02-09'], ['Board Bharat', '2027-02-10']]) made.push((await post('/guests', { name, household: 'Board', side: 'Bride', stayRequired: 'Yes', arrivalDate, departureDate: '2027-02-11' })).id)
      return made
    }, id)
    const roomBoard = planner.locator('.room-board'), guestList = planner.getByRole('region', { name: 'Guests', exact: true }), give = planner.getByRole('region', { name: 'Give a room' })
    // A phone shows the guests or the rooms; a laptop both.
    const side = async label => { if (width <= 740) await planner.getByRole('group', { name: 'What to show' }).getByRole('button', { name: label }).click() }
    const showRooms = () => side('Rooms, all days'), showGuests = () => side('Guests')
    const reopen = async () => { await page.reload(); await planner.locator('.room-work').waitFor() }
    const bar = roomBoard.getByRole('button', { name: /^Board family/ }), roomChoice = give.getByLabel('Room for those ticked'), move = give.getByRole('button', { name: 'Move', exact: true })
    const roomWithKin = async () => (await roomsNow()).filter(room => room.guests.some(guest => kin.includes(guest)))
    const turnsNow = () => page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/rooms').then(response => response.json()).then(saved => saved.turns), id)
    const settled = check => page.waitForFunction(([id, kin, check]) => fetch('/api/workspace/weddings/' + id + '/rooms').then(response => response.json()).then(saved => new Function('rooms', 'kin', 'return ' + check)(saved.rooms, kin)), [id, kin, check])
    const pickDay = label => guestList.getByRole('group', { name: 'Day' }).getByRole('button', { name: label })
    await reopen()
    // Ticking a family takes everyone in it; an empty room is found for all their nights, and can be put back.
    await guestList.getByLabel('Find a guest or family').fill('board')
    await guestList.getByLabel(/^Board family/).check()
    assert.ok(await guestList.getByLabel(/^Board Bharat/).isChecked())
    await give.getByText('2 guests ticked').waitFor()
    await roomChoice.selectOption('new'); await move.click()
    await planner.getByText('2 guests moved to a new room.').waitFor()
    assert.deepEqual((await roomWithKin()).map(room => [room.guests.length, room.beds]), [[2, 2]])
    assert.equal(await give.count(), 0)
    await planner.getByRole('button', { name: 'Undo', exact: true }).click()
    await planner.getByText('Put back as it was.').waitFor()
    assert.deepEqual(await roomWithKin(), [])
    for (const room of (await roomsNow()).filter(room => room.hotelId)) await api(page, '/api/workspace/weddings/' + id + '/rooms/' + room.id, { clear: true })
    await reopen()
    await guestList.getByLabel('Find a guest or family').fill('board')
    await guestList.getByLabel(/^Board family/).check()
    await give.getByRole('button', { name: 'Assign an empty room' }).click()
    await planner.getByText(/^2 guests in /).waitFor()
    const given = await roomWithKin()
    assert.ok(given.length === 1 && given[0].hotelId && given[0].guests.length === 2, name + ': the family did not get one booked room')
    // The rules give a room to only those ticked.
    await planner.getByRole('button', { name: 'Undo', exact: true }).click()
    await planner.getByText('Put back as it was.').waitFor()
    await guestList.getByLabel(/^Board family/).check()
    await give.getByRole('button', { name: 'Assign by your rules' }).click()
    await planner.getByText(/^2 guests in |^Board B\w+ in /).waitFor()
    assert.deepEqual((await roomsNow()).filter(room => room.hotelId).flatMap(room => room.guests).sort(), [...kin].sort())
    // The hotel's own number is typed over the room's name, and is what it is called everywhere.
    const elsewhere = (await roomsNow()).find(room => room.hotelId && !room.guests.length)
    await api(page, '/api/workspace/weddings/' + id + '/rooms/' + elsewhere.id, { label: 'Suite', beds: 2 })
    await reopen(); await showRooms()
    await roomBoard.getByLabel('Hotel’s number for Suite').fill('707'); await page.keyboard.press('Enter')
    await roomBoard.getByRole('group', { name: '707 · Suite', exact: true }).waitFor()
    elsewhere.label = '707 · Suite'
    // Tapping a family on the board and then a room moves them; a change made elsewhere meanwhile is refused.
    await bar.click()
    assert.match(await roomChoice.locator('option[value="' + elsewhere.id + '"]').innerText(), /^707 · Suite · /)
    await api(page, '/api/workspace/weddings/' + id + '/rooms/move', { guest: kin[0], room: '', beds: 2 })
    await roomBoard.getByRole('button', { name: new RegExp('^Put 2 in ' + elsewhere.label) }).click()
    await planner.getByText('no one was moved').waitFor()
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    assert.deepEqual((await roomWithKin()).map(room => room.guests), [[kin[1]]])
    await api(page, '/api/workspace/weddings/' + id + '/rooms/move', { guest: kin[0], room: (await roomWithKin())[0].id, beds: 2 })
    await reopen(); await showRooms()
    await bar.click()
    await roomBoard.getByRole('button', { name: new RegExp('^Put 2 in ' + elsewhere.label) }).click()
    await planner.getByText('2 guests moved to ' + elsewhere.label + '.').waitFor()
    assert.deepEqual((await roomWithKin()).map(room => room.id), [elsewhere.id])
    // A room's details open in place, with everything that can be changed about it.
    const roomDetails = roomBoard.getByRole('button', { name: /^Details of / }).first()
    await roomDetails.click()
    await roomBoard.locator('article').getByRole('button', { name: /^One more bed/ }).waitFor()
    await roomDetails.click()
    // A day lists who stays and who arrives then, and the board keeps showing every day.
    await showGuests()
    await pickDay('9 Feb').click()
    // Rooms booked only from the next day are folded away, and one tap brings them back.
    await showRooms()
    const everyRoom = (await roomsNow()).filter(room => room.hotelId).length, bookedLater = (await roomsNow()).filter(room => room.checkIn === '2027-02-10' && !room.guests.length).length
    const hotelRows = roomBoard.locator('.room-board-row').filter({ has: page.getByLabel(/^Hotel’s number/) })
    assert.ok(bookedLater > 0)
    assert.equal(await hotelRows.count(), everyRoom - bookedLater, name + ': rooms not booked that day are listed')
    await roomBoard.getByText(bookedLater + ' rooms not booked on 9 Feb').getByRole('button', { name: 'Show' }).click()
    assert.equal(await hotelRows.count(), everyRoom)
    await showGuests()
    await guestList.getByRole('button', { name: /^Staying/ }).click()
    await guestList.getByLabel(/^Board Bela/).waitFor()
    assert.equal(await guestList.getByLabel(/^Board Bharat/).count(), 0, name + ': someone who comes the next day is listed')
    await pickDay('10 Feb').click(); await guestList.getByRole('button', { name: /^Arriving/ }).click()
    assert.ok((await guestList.locator('label').filter({ hasText: 'Board Bharat' }).innerText()).includes('707'), name + ': an arriving guest’s room is not shown')
    assert.equal(await guestList.getByLabel(/^Board Bela/).count(), 0)
    await showRooms()
    assert.equal(await roomBoard.locator('.room-board-days button[aria-pressed="true"]').count(), 1)
    await bar.waitFor()
    await showGuests()
    // A room for one night only: the nights before it stay in the first room.
    const nextDoor = (await roomsNow()).find(room => room.hotelId && room.id !== elsewhere.id)
    await guestList.getByRole('button', { name: /^Staying/ }).click(); await guestList.getByLabel('Find a guest or family').fill('board')
    await guestList.getByLabel(/^Board Bela/).check()
    await give.getByLabel('Nights to change').selectOption({ label: 'Only 10 Feb' })
    await roomChoice.selectOption(nextDoor.id); await move.click()
    await planner.getByText(/^Board Bela moved to .* for the night of 10 Feb\.$/).waitFor()
    assert.deepEqual((await turnsNow())[kin[0]], [{ from: '2027-02-10', room: nextDoor.id }])
    await pickDay('9 Feb').click()
    assert.ok((await guestList.locator('label').filter({ hasText: 'Board Bela' }).innerText()).includes('707'))
    // And one room again for all of them.
    await pickDay('10 Feb').click(); await guestList.getByLabel(/^Board Bela/).check()
    await roomChoice.selectOption(elsewhere.id); await move.click()
    await planner.getByText('Board Bela moved to ' + elsewhere.label + '.', { exact: true }).waitFor()
    assert.deepEqual([(await turnsNow())[kin[0]], (await roomWithKin()).map(room => room.id)], [undefined, [elsewhere.id]])
    if (width > 740) {
      await roomBoard.getByRole('button', { name: /^Board family/ }).dragTo(roomBoard.getByRole('group', { name: nextDoor.number ? nextDoor.number + ' · ' + nextDoor.label : nextDoor.label, exact: true }))
      await settled('rooms.find(room => room.id === ' + JSON.stringify(nextDoor.id) + ').guests.length === kin.length')
    }
    // With no room empty, what can be done instead is offered, and adding a mattress is never stopped.
    await page.evaluate(async id => {
      const base = '/api/workspace/weddings/' + id, post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json())
      for (const room of (await fetch(base + '/rooms').then(response => response.json())).rooms.filter(room => !room.guests.length)) {
        const guest = await post('/guests', { name: 'Filler ' + room.label + ' ' + room.id.slice(0, 4), stayRequired: 'Yes', arrivalDate: '2027-02-08', departureDate: '2027-02-11' })
        await fetch(base + '/rooms/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guest: guest.id, room: room.id, beds: 2 }) })
      }
      await post('/guests', { name: 'Late Lata', stayRequired: 'Yes', arrivalDate: '2027-02-10', departureDate: '2027-02-11' })
    }, id)
    await reopen()
    await guestList.getByLabel('Find a guest or family').fill('late lata'); await guestList.getByLabel(/^Late Lata/).check()
    await give.getByRole('button', { name: 'Assign an empty room' }).click()
    await give.getByText('No empty room suits Late Lata').waitFor()
    await give.getByRole('button', { name: /^Share / }).click()
    await planner.getByText(/^Late Lata moved to /).waitFor()
    await planner.getByRole('button', { name: 'Undo', exact: true }).waitFor()
    for (const wide of [1366, 820, 390, 360]) {
      await page.setViewportSize({ width: wide, height })
      await guestList.getByRole('button', { name: /^Everyone/ }).click()
      await guestList.getByLabel(/^Late Lata/).check()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': the guests run off the page at ' + wide)
      if (wide <= 1100) await planner.getByRole('group', { name: 'What to show' }).getByRole('button', { name: 'Rooms, all days' }).click()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': the rooms run off the page at ' + wide)
      assert.ok(await roomBoard.evaluate(node => { const day = node.querySelector('.room-board-days button').getBoundingClientRect(), box = node.querySelector('.room-board-scroll').getBoundingClientRect(); return day.right <= box.right + 1 }), name + ': no day is in sight at ' + wide)
      await give.getByRole('button', { name: 'Cancel' }).click()
      if (wide <= 1100) await planner.getByRole('group', { name: 'What to show' }).getByRole('button', { name: 'Guests' }).click()
    }
    await page.setViewportSize({ width, height })
    // Showing one side's rooms lists only their guests, and says so where the guests are.
    await showRooms()
    await roomBoard.getByRole('group', { name: 'Rooms for' }).getByRole('button', { name: /^Groom/ }).click()
    await showGuests()
    await guestList.getByText('Showing only: Groom’s side').waitFor()
    await guestList.getByRole('button', { name: 'Show all guests' }).click()
    assert.equal(await guestList.getByText('Showing only').count(), 0)
    // A refusal from elsewhere on the page shows in its usual place.
    await page.route('**/rooms/hotel', route => route.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"Changed elsewhere."}' }), { times: 1 })
    await editHotel()
    await planner.getByRole('button', { name: 'Save hotel' }).click()
    await planner.getByRole('alert').getByText('Changed elsewhere.').waitFor()
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    await planner.locator('.room-hotel-form').getByRole('button', { name: 'Cancel' }).click()
    await closeMore()

    // The schedule opens on today with what is on now and next; a person needed twice is named, and each event shows its own overlaps.
    const organizer = (await page.evaluate(id => fetch('/api/workspace/weddings/' + id).then(response => response.json()), id)).people[0]
    const addPlan = (kind, values) => api(page, '/api/workspace/weddings/' + id + '/planning/' + kind + '/new', values)
    const event = (title, start, duration, people) => addPlan('functions', { name: title, venue: title + ' lawn', start, placeId: '', duration, people, items: [],
      revision: 0, familyOnly: false })
    await event('Haldi', '2027-02-10T10:00', 90, [{ personId: organizer.id, role: '', neededBy: '' }])
    await event('Baraat', '2027-02-10T17:00', 60, null)
    await event('Brunch', '2027-02-11T11:00', 60, null)
    await addPlan('timeline', { fields: ['2027-02-10', '11:00', 'Gate 2', 'Receive flowers', '', '', 'Pending', '', '45', ''], ownerId: organizer.id, functionId: '', revision: 0 })
    await page.clock.setFixedTime(new Date('2027-02-10T10:30:00+05:30'))
    await open('/schedule-board'); await title('Schedule Board').waitFor()
    const skyNow = page.getByRole('group', { name: 'Now and next' }), dayView = page.getByRole('region', { name: 'Day view' })
    await skyNow.getByText('On now: Haldi').waitFor()
    assert.match(await skyNow.innerText(), /On now: Haldi\s+Next, in 30 min: Receive flowers$/)
    const skyCard = title => dayView.getByRole('group', { name: 'Sky for Wednesday, 10 February' }).getByRole('button', { name: title })
    for (const [title, detail] of [['Haldi', '10:00–11:30'], ['Receive flowers', '11:00–11:45'], ['Baraat', '17:00–18:00']])
      assert.match(await skyCard(title).innerText(), new RegExp(detail))
    await dayView.getByText(organizer.name + ' is down for Haldi and Receive flowers at the same time.').waitFor()
    const details = page.getByRole('dialog')
    await skyCard('Haldi').click()
    assert.match(await details.innerText(), new RegExp('Haldi lawn[^]*' + organizer.name + ' is also down for Receive flowers, 11:00–11:45'))
    await details.getByRole('button', { name: 'Close' }).click()
    await skyCard('Baraat').click()
    assert.ok(!/also down|Same time/.test(await details.innerText()))
    await page.keyboard.press('Escape')
    await details.waitFor({ state: 'detached' })
    // Following one person fades what they aren't needed for.
    await dayView.getByRole('group', { name: 'Follow a person' }).getByRole('button', { name: organizer.name }).click()
    assert.ok(await skyCard('Baraat').evaluate(button => button.classList.contains('is-faded')))
    assert.ok(!await skyCard('Haldi').evaluate(button => button.classList.contains('is-faded')))
    // Printing from the browser's menu gives the day's table.
    await page.emulateMedia({ media: 'print' })
    assert.ok(await page.locator('.section-print td', { hasText: 'Receive flowers' }).isVisible(), name + ': the schedule prints blank')
    await page.emulateMedia({ media: null })
    // One tap moves an activity to the nearest time everyone is free, and Undo puts it back.
    const summary = dayView.getByText(/^3 events/)
    await dayView.getByRole('button', { name: 'Move Receive flowers to 11:30' }).click()
    await dayView.getByText('Receive flowers moved to 11:30.').waitFor()
    await dayView.getByText('3 events · nothing overlaps').waitFor()
    await dayView.getByRole('button', { name: 'Undo' }).click()
    await dayView.getByText('Receive flowers is back as it was.').waitFor()
    assert.match(await skyCard('Receive flowers').innerText(), /11:00–11:45/)
    // A function's time and length are saved from its card, and nothing else about it changes.
    const functions = () => page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/planning').then(response => response.json()).then(plan => plan.functions), id)
    const haldi = (await functions()).find(item => item.name === 'Haldi')
    await skyCard('Haldi').click()
    await details.getByRole('button', { name: '−15 min' }).click()
    await details.getByRole('button', { name: '1 h', exact: true }).click()
    await details.getByText(/Guests with this function/).waitFor()
    assert.equal(await details.getByText(/also down for/).count(), 0)
    await details.getByRole('button', { name: 'Save' }).click()
    await dayView.getByText('Haldi moved to 09:45.').waitFor()
    const moved = (await functions()).find(item => item.name === 'Haldi')
    assert.deepEqual({ ...moved, startsAt: haldi.startsAt, duration: haldi.duration, revision: haldi.revision }, haldi)
    assert.equal(moved.duration, 60)
    await dayView.getByRole('button', { name: 'Undo' }).click()
    await dayView.getByText('Haldi is back as it was.').waitFor()
    // A change someone else made first is kept, and shown with the reason.
    const flowers = (await page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/planning').then(response => response.json()), id)).timeline.find(row => row.fields[3] === 'Receive flowers')
    await skyCard('Receive flowers').click()
    await details.getByRole('button', { name: '+15 min' }).click()
    await api(page, '/api/workspace/weddings/' + id + '/planning/timeline/' + flowers.id, {
      ownerId: flowers.ownerId, functionId: flowers.functionId, revision: flowers.revision, fields: flowers.fields.with(5, 'Florist') })
    await details.getByRole('button', { name: 'Save' }).click()
    await details.getByRole('alert').waitFor()
    await details.getByRole('button', { name: 'Save' }).click()
    await dayView.getByText('Receive flowers moved to 11:15.').waitFor()
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    await dayView.getByRole('button', { name: 'Undo' }).click()
    await dayView.getByText('Receive flowers is back as it was.').waitFor()
    // A length someone else saved meanwhile is kept when only the time was changed here.
    const activities = () => page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/planning').then(response => response.json()).then(plan => plan.timeline), id)
    const activity = async title => (await activities()).find(row => row.fields[3] === title)
    const saveFields = async (row, changes) => api(page, '/api/workspace/weddings/' + id + '/planning/timeline/' + row.id, {
      ownerId: row.ownerId, functionId: row.functionId, revision: row.revision, fields: row.fields.map((value, index) => changes[index] ?? value) })
    await skyCard('Receive flowers').click()
    await details.getByRole('button', { name: '+15 min' }).click()
    await details.getByText('If you shared a call sheet with Florist, it will show the change.').waitFor()
    await saveFields(await activity('Receive flowers'), { 8: '40' })
    await details.getByRole('button', { name: 'Save' }).click()
    await details.getByRole('alert').waitFor()
    assert.equal(await details.getByLabel('Length in minutes').inputValue(), '40')
    // The message goes with the form.
    const message = await details.getByRole('alert').innerText()
    await details.getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await dayView.getByText(message).count(), 0)
    problems.splice(0, problems.length, ...problems.filter(problem => !/409/.test(problem)))
    // The clash says that a vendor may see the move. A length in words, as an import leaves it, survives every change and its undo.
    await dayView.getByText('If you shared a call sheet with Florist, it will show the change.').waitFor()
    for (const [words, shown] of [['1 hour', '11:00–12:00'], ['about an hour', '11:00']]) {
      await saveFields(await activity('Receive flowers'), { 8: words })
      await page.reload()
      assert.match(await skyCard('Receive flowers').innerText(), new RegExp(shown + '(?!–)'))
      const undone = async () => {
        await dayView.getByRole('button', { name: 'Undo' }).click()
        await dayView.getByText('Receive flowers is back as it was.').waitFor()
        assert.deepEqual((await activity('Receive flowers')).fields.filter((_, index) => [1, 6, 8].includes(index)), ['11:00', 'Pending', words])
      }
      await skyCard('Receive flowers').click()
      await details.getByRole('button', { name: 'Mark done' }).click()
      await dayView.getByText('Receive flowers marked done.').waitFor()
      assert.equal((await activity('Receive flowers')).fields[8], words)
      await undone()
      await skyCard('Receive flowers').click()
      await details.getByRole('button', { name: '+15 min' }).click()
      await details.getByRole('button', { name: 'Save' }).click()
      await dayView.getByText('Receive flowers moved to 11:15.').waitFor()
      assert.equal((await activity('Receive flowers')).fields[8], words)
      await undone()
      await skyCard('Receive flowers').click()
      await details.getByRole('button', { name: '1.5 h', exact: true }).click()
      await details.getByRole('button', { name: 'Save' }).click()
      await dayView.getByText('Receive flowers saved.').waitFor()
      assert.equal((await activity('Receive flowers')).fields[8], '90 min')
      await undone()
    }
    // The Wedding Timeline form keeps such a length too, until minutes are entered.
    for (const [words, minutes] of [['about an hour', ''], ['1 hour', '60']]) {
      await saveFields(await activity('Receive flowers'), { 8: words })
      const edit = async change => {
        await open('/wedding-timeline?activity=' + flowers.id)
        await page.reload()
        const length = page.getByLabel(/^Duration \(minutes\)/)
        assert.equal(await length.inputValue(), minutes)
        assert.equal(await page.getByText('Written as “' + words + '”').count(), minutes ? 0 : 1)
        await change(length)
        await page.getByRole('button', { name: 'Save activity' }).click()
        await page.getByText('Activity saved.').waitFor()
      }
      await edit(() => page.getByLabel('Location', { exact: true }).fill('Gate 3'))
      assert.deepEqual((await activity('Receive flowers')).fields.filter((_, index) => [2, 8].includes(index)), ['Gate 3', words])
      await edit(length => length.fill('50'))
      assert.equal((await activity('Receive flowers')).fields[8], '50 min')
    }
    await saveFields(await activity('Receive flowers'), { 2: 'Gate 2', 5: '', 8: '45' })
    await open('/schedule-board')
    await page.reload()
    await skyCard('Receive flowers').waitFor()
    if (name === 'desktop') {
      // Dropping a card asks before anything is saved.
      const box = await skyCard('Baraat').boundingBox()
      await page.mouse.move(box.x + 20, box.y + 20)
      await page.mouse.down()
      await page.mouse.move(box.x + 140, box.y + 20, { steps: 5 })
      await page.mouse.up()
      assert.notEqual(await details.getByLabel('Start time').inputValue(), '17:00')
      await details.getByRole('button', { name: 'Cancel' }).click()
      assert.match(await skyCard('Baraat').innerText(), /17:00–18:00/)
    }
    await summary.waitFor()
    // Something done no longer clashes with anything.
    await addPlan('timeline', { fields: ['2027-02-10', '17:15', 'Gate 1', 'Band arrives', '', '', 'Done', '', '30', ''], ownerId: '', functionId: '', revision: 0 })
    await page.reload()
    await dayView.getByRole('button', { name: '✓ Band arrives' }).waitFor()
    await dayView.getByText('4 events').waitFor()
    assert.equal(await dayView.getByText(/is down for/).count(), 1)
    // Just before midnight, something soon after it is hours away, not only tomorrow.
    await page.clock.setFixedTime(new Date('2027-02-10T23:30:00+05:30'))
    await page.reload()
    await skyNow.getByText('Next, in 11 h 30 min: Brunch').waitFor()
    await page.clock.setFixedTime(new Date('2027-02-10T10:30:00+05:30'))
    await page.reload()
    await skyNow.getByText('On now: Haldi').waitFor()
    // A computer shows a row for each place; a phone shows one day downwards.
    assert.equal(await dayView.getByRole('heading', { name: 'Baraat lawn' }).isVisible(), name === 'desktop')
    await dayView.getByRole('group', { name: 'Day', exact: true }).getByRole('button', { name: 'Thu, 11 Feb' }).click()
    await dayView.getByRole('button', { name: 'Brunch' }).waitFor()
    // The day's pickup is on the board too.
    await dayView.getByText('2 events · nothing overlaps · 1 pickup without a confirmed driver').waitFor()

    const nowNext = page.getByRole('region', { name: 'Now and next' })
    // The wedding day itself: what is on, what still needs someone, and who to call.
    const guestAt = (values) => api(page, '/api/workspace/weddings/' + id + '/guests', { name: '', phone: '', household: 'Day family', side: 'Groom', rsvp: 'Confirmed',
      arrivalDate: '2027-02-10', arrivalTime: '', arrivalMode: 'Train', transportRequired: 'No', stayRequired: 'No', revision: 0, ...values })
    await guestAt({ name: 'Nita Daytime', phone: '+91 98200 55501', arrivalTime: '12:15', transportRequired: 'Yes', stayRequired: 'Yes' })
    await guestAt({ name: 'Omkar Later', arrivalDate: '2027-02-11', transportRequired: 'Yes', stayRequired: 'Yes' })
    const ride = { vehicle: 'Innova', status: 'Planned', driverConfirmed: 'No' }
    await guestAt({ name: 'Ravi Rider', arrivalTime: '12:30', transportRequired: 'Yes' })
    await guestAt({ name: 'Tara Tomorrow', arrivalDate: '2027-02-11', transportRequired: 'Yes' })
    const riders = await page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/guests').then(response => response.json()), id)
    const riding = name => ({ passengers: riders.filter(guest => guest.name === name).map(({ id, revision }) => ({ id, revision })) })
    await api(page, '/api/workspace/weddings/' + id + '/transportation', { ...ride, ...riding('Ravi Rider'), date: '2027-02-10', time: '13:00', pickupPoint: 'Day station', dropPoint: 'Day hotel', driver: 'Salim Day', driverPhone: '+91 98200 55502' })
    await api(page, '/api/workspace/weddings/' + id + '/transportation', { ...ride, ...riding('Tara Tomorrow'), date: '2027-02-11', time: '09:00', pickupPoint: 'Next station', dropPoint: 'Day hotel', driver: 'Tomorrow Driver', driverPhone: '' })
    const dayTask = (title, due) => api(page, '/api/workspace/weddings/' + id + '/tasks', { title, due, assignee: null, function: null, claimable: false })
    await dayTask('Collect garlands', '2027-02-09'); await dayTask('Pay the band', '2027-02-10'); await dayTask('Return the chairs', '2027-02-12')
    await open(''); await page.reload()
    await page.getByRole('link', { name: /It’s a wedding day/ }).click()
    await title('Wedding Day').waitFor()
    const part = label => page.getByRole('region', { name: label, exact: true })
    await nowNext.getByText('On now').waitFor()
    await part('Pickups').getByText('1 pickup to sort out').waitFor()
    await page.getByRole('group', { name: 'Needs attention' }).getByRole('button', { name: '2 Tasks' }).click()
    assert.ok(await part('Tasks').evaluate(section => section === document.activeElement && section.getBoundingClientRect().top < innerHeight / 2 + 200))
    assert.match(await part('Pickups').innerText(), /13:00 · Day station → Day hotel[^]*Nita Daytime/)
    assert.ok(!/Next station|Omkar/.test(await part('Pickups').innerText()), name + ': another day’s pickups are listed')
    assert.match(await part('Rooms').innerText(), /Nita Daytime/)
    assert.ok(!/Omkar/.test(await part('Rooms').innerText()), name + ': someone who hasn’t arrived needs a room')
    assert.match(await part('Tasks').innerText(), /Collect garlands\s+Overdue[^]*Pay the band\s+Due today/)
    assert.ok(!/Return the chairs/.test(await part('Tasks').innerText()))
    await part('Who to call').getByRole('link', { name: 'Call Salim Day on +91 98200 55502' }).waitFor()
    await page.getByRole('searchbox', { name: 'Find a guest, driver or contact' }).fill('nita')
    await part('Who to call').getByRole('link', { name: 'Call Nita Daytime on +91 98200 55501' }).waitFor()
    assert.equal(await part('Who to call').getByText('Salim Day').count(), 0)
    // A conflict and a failed read-back must never claim the latest ride is displayed.
    await page.route('**/transportation/*/progress', route => route.fulfill({ status: 409, json: { error: 'Changed. Refresh and try again.' } }), { times: 1 })
    await page.route('**/weddings/*/transportation', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
    await part('Pickups').getByRole('button', { name: /^Driver confirmed for Day station/ }).click()
    await part('Pickups').getByText('Changed. Refresh and try again.', { exact: true }).waitFor()
    await part('Pickups').getByText(/Could not update pickups/).waitFor()
    await part('Pickups').getByRole('button', { name: /^Driver confirmed for Day station/ }).click()
    await page.getByText('Driver confirmed for Day station → Day hotel.', { exact: true }).waitFor()
    await part('Pickups').getByText('1 guest without a pickup', { exact: true }).waitFor()
    await part('Tasks').getByRole('button', { name: 'Mark done Collect garlands' }).click()
    await part('Tasks').getByRole('button', { name: 'Undo Collect garlands' }).waitFor()
    await page.getByRole('button', { name: 'Next day' }).click()
    await part('Pickups').getByRole('heading', { name: /Next station/ }).waitFor()
    await page.getByRole('button', { name: 'Previous day' }).click()
    // What could not be checked says so, rather than look clear. What was on screen stays.
    const pickupList = '**/api/workspace/weddings/*/transportation'
    await context.route(pickupList, route => route.fulfill({ status: 500, json: { error: 'Resting.' } }))
    await page.getByRole('button', { name: 'Refresh' }).click()
    await part('Pickups').getByText('Could not update pickups. What you see may be out of date.').waitFor()
    await part('Pickups').getByText('Nita Daytime').waitFor()
    await page.reload()
    await part('Pickups').getByText('Could not load pickups.').waitFor()
    assert.ok(!/No pickups|ready or done/.test(await part('Pickups').innerText()), name + ': pickups that failed to load look clear')
    await context.unroute(pickupList)
    await part('Pickups').getByRole('button', { name: 'Try again' }).click()
    await part('Pickups').getByText('Nita Daytime').waitFor()
    // A change someone else made first is refused beside the task, not off the top of the screen.
    const band = await page.evaluate(id => fetch('/api/workspace/weddings/' + id).then(response => response.json()), id)
    const pay = band.tasks.find(task => task.title === 'Pay the band')
    await api(page, '/api/workspace/weddings/' + id + '/reassign', { task: pay.id, revision: pay.revision, assignee: band.people[0].id })
    await part('Tasks').getByRole('button', { name: 'Mark done Pay the band' }).click()
    const payRow = part('Tasks').getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Pay the band' }) })
    await payRow.getByText('The plan changed. The latest is shown now. Try again if it still needs doing.').waitFor()
    await payRow.getByRole('button', { name: 'Mark done Pay the band' }).click()
    await payRow.getByRole('button', { name: 'Undo Pay the band' }).waitFor()
    assert.equal(await payRow.getByRole('alert').count(), 0)
    // The same for a pickup, and a lost connection says what to do in our words.
    const rides = await page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/transportation').then(response => response.json()), id)
    const dayRide = rides.find(pickup => pickup.pickupPoint === 'Day station')
    await api(page, '/api/workspace/weddings/' + id + '/transportation/' + dayRide.id + '/progress', { driverConfirmed: 'No', revision: dayRide.revision })
    await page.getByRole('button', { name: 'Refresh' }).click()
    await part('Pickups').getByRole('button', { name: /^Driver confirmed for Day/ }).waitFor()
    await api(page, '/api/workspace/weddings/' + id + '/transportation/' + dayRide.id + '/progress', { driverConfirmed: 'No', revision: dayRide.revision + 1 })
    await part('Pickups').getByRole('button', { name: /^Driver confirmed for Day/ }).click()
    await part('Pickups').getByText('guest record changed. The latest is shown now. Try again if it still needs doing.').waitFor()
    await context.route('**/progress', route => route.abort())
    await part('Pickups').getByRole('button', { name: /^Driver confirmed for Day/ }).click()
    await part('Pickups').getByText('Could not reach the planner. Check your connection and try again.').waitFor()
    await context.unroute('**/progress')
    await part('Pickups').getByRole('button', { name: /^Driver confirmed for Day/ }).click()
    await page.getByText('Driver confirmed for Day station → Day hotel.', { exact: true }).waitFor()
    // After midnight, last night's function, pickup and arrivals are still in hand.
    await event('Sangeet', '2027-02-10T21:00', 300, null)
    await guestAt({ name: 'Late Lata', arrivalTime: '23:40', transportRequired: 'Yes', stayRequired: 'Yes' })
    await guestAt({ name: 'Night Rider', arrivalTime: '23:10', transportRequired: 'Yes' })
    const nightRider = (await page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/guests').then(response => response.json()), id)).find(guest => guest.name === 'Night Rider')
    await api(page, '/api/workspace/weddings/' + id + '/transportation', { ...ride, passengers: [{ id: nightRider.id, revision: nightRider.revision }],
      date: '2027-02-10', time: '23:30', pickupPoint: 'Night station', dropPoint: 'Day hotel', driver: 'Night Driver', driverPhone: '' })
    await page.clock.setFixedTime(new Date('2027-02-11T00:30:00+05:30'))
    await page.reload()
    await nowNext.getByText('On now').waitFor()
    assert.match(await nowNext.innerText(), /On now\s+Sangeet/)
    await part('Pickups').getByRole('heading', { name: 'Yesterday 23:30 · Night station → Day hotel' }).waitFor()
    assert.match(await part('Pickups').innerText(), /Late Lata\s+Yesterday, 23:40/)
    await page.clock.setFixedTime(new Date('2027-02-11T09:00:00+05:30'))
    await page.reload()
    await part('Pickups').getByRole('heading', { name: /Next station/ }).waitFor()
    assert.ok(!/Night station|Late Lata/.test(await part('Pickups').innerText()), name + ': last night’s pickups stay all day')
    await page.clock.setFixedTime(new Date('2027-02-10T10:30:00+05:30'))
    // Refresh also finds out that access has ended, and takes the names and numbers away.
    await page.reload(); await part('Pickups').getByRole('heading', { name: /Day station|Nita/ }).first().waitFor()
    await context.route('**/api/workspace/weddings/' + id, route => route.fulfill({ status: 404, json: { error: 'This record is unavailable.' } }))
    await page.getByRole('button', { name: 'Refresh' }).click()
    await page.getByText('This record is unavailable.').waitFor()
    assert.equal(await page.getByText('+91 98200 55501').count(), 0, name + ': numbers stay after access ended')
    await context.unroute('**/api/workspace/weddings/' + id)
    await page.reload(); await title('Wedding Day').waitFor()
    // A family member sees the day and their own tasks, and nothing about guests or numbers.
    const { token: familyToken } = await api(page, '/api/workspace/weddings/' + id + '/people', { name: 'Day helper' }).then(async () => {
      const helper = (await page.evaluate(id => fetch('/api/workspace/weddings/' + id).then(response => response.json()), id)).people.find(person => person.name === 'Day helper')
      await api(page, '/api/workspace/weddings/' + id + '/tasks', { title: 'Hold the rings', due: '2027-02-10', assignee: helper.id, function: null, claimable: false })
      return api(page, '/api/workspace/weddings/' + id + '/invite', { person: helper.id, role: 'family' })
    })
    const familyContext = await browser.newContext({ viewport: { width, height } })
    const familyPage = await familyContext.newPage()
    await familyPage.clock.setFixedTime(new Date('2027-02-10T10:30:00+05:30'))
    await familyPage.goto(base + '/#workspace')
    await api(familyPage, '/auth/local', { account: 'family' })
    await api(familyPage, '/api/workspace/join', { token: familyToken })
    const loaded = []
    familyPage.on('request', request => loaded.push(new URL(request.url()).pathname))
    await familyPage.goto(base + '/' + wedding + '/wedding-day'); await familyPage.reload()
    await familyPage.getByRole('region', { name: 'Tasks', exact: true }).getByRole('heading', { name: 'Hold the rings' }).waitFor()
    await familyPage.getByRole('region', { name: 'Now and next' }).getByRole('heading', { name: 'Haldi' }).waitFor()
    await familyPage.getByText('Today · 10:00–11:30').waitFor()
    assert.equal(await familyPage.getByRole('region', { name: /^(Pickups|Rooms|Who to call)$/ }).count(), 0)
    assert.ok(!loaded.some(path => /guests|transportation|rooms|emergency/.test(path)), name + ': a family member’s page asked for guest records')
    // They see the same function running after midnight as the organizers do.
    await familyPage.clock.setFixedTime(new Date('2027-02-11T00:30:00+05:30'))
    await familyPage.reload()
    await familyPage.getByText('On now').waitFor()
    await familyPage.getByRole('region', { name: 'Now and next' }).getByRole('heading', { name: 'Sangeet' }).waitFor()
    // Functions can be narrowed to one date, for the family as well.
    await familyPage.evaluate(hash => { window.location.hash = hash }, wedding + '/functions-events')
    await familyPage.getByText('Sangeet night').waitFor()
    await familyPage.getByLabel('Date', { exact: true }).selectOption('2027-02-10')
    await familyPage.getByText('Sangeet night').waitFor({ state: 'detached' })
    await familyPage.locator('.focus-item', { hasText: 'Haldi' }).waitFor()
    await familyPage.evaluate(hash => { window.location.hash = hash }, wedding + '/wedding-day')
    await familyPage.getByText('Hold the rings').first().waitFor()
    // Someone who has been removed stops seeing the page when it next checks.
    await familyContext.route('**/api/workspace/weddings/' + id, route => route.fulfill({ status: 404, json: { error: 'This record is unavailable.' } }))
    await familyPage.evaluate(() => window.dispatchEvent(new Event('focus')))
    await familyPage.getByText('Hold the rings').first().waitFor({ state: 'detached' })
    // Signing out leaves no invitation draft or saved filter behind, and keeps choices that say nothing about the wedding.
    await familyPage.evaluate(() => {
      for (const key of ['shaadi-invitation-preview', 'shaadi-guest-filters:["a","b"]', 'spp-install-dismissed']) localStorage.setItem(key, '{}')
    })
    await Promise.all([familyPage.waitForEvent('load'), familyPage.getByRole('button', { name: 'Sign out' }).click()])
    assert.deepEqual(await familyPage.evaluate(() => Object.keys(localStorage).filter(key => /^shaadi-(invitation-preview|guest-filters)|^spp-install/.test(key))), ['spp-install-dismissed'])
    await familyContext.close()
    await page.clock.setFixedTime(new Date())
    await open('/family-responsibilities'); await title('Family Responsibilities').waitFor()

    // Functions narrow to one date of the wedding's own calendar, and one just saved is never hidden.
    await open('/functions-events'); await title('Functions & Events').waitFor()
    const dateFilter = page.getByLabel('Date', { exact: true }), shownFunctions = page.locator('article.focus-card h3')
    await dateFilter.selectOption('2027-02-09')
    await page.getByRole('status').filter({ hasText: /^1 of \d+ functions$/ }).waitFor()
    assert.deepEqual(await shownFunctions.allTextContents(), ['Sangeet night'])
    assert.deepEqual((await page.getByLabel('Function to print').locator('option').allTextContents()), ['All functions', 'Sangeet night'])
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': the functions page scrolls sideways')
    await page.getByRole('button', { name: 'Add function' }).click()
    await page.getByLabel('Function name', { exact: true }).fill('Midnight puja')
    await page.getByLabel('Starts in Asia/Kolkata').fill('2027-02-12T00:15')
    await page.getByLabel('Venue or room within the place', { exact: true }).fill('Temple')
    await page.getByRole('button', { name: 'Save function' }).click()
    await shownFunctions.getByText('Midnight puja').waitFor()
    assert.equal(await dateFilter.inputValue(), '')
    await dateFilter.selectOption('2027-02-12')
    await shownFunctions.getByText('Sangeet night').waitFor({ state: 'detached' })
    assert.deepEqual(await shownFunctions.allTextContents(), ['Midnight puja'])
    await open('/family-responsibilities'); await title('Family Responsibilities').waitFor()

    // The installable app: the browser accepts it, My weddings offers it once, and a lost connection says so.
    await page.evaluate(() => { window.location.hash = '#workspace' })
    await title('My weddings').waitFor()
    // Creating and joining stay in view at the end of a long list, and the lesser actions open from the same row.
    await page.locator('.wedding-list').first().waitFor()
    await page.evaluate(() => { document.querySelector('.wedding-list').style.paddingBottom = '150vh'; window.scrollTo(0, document.body.scrollHeight) })
    for (const link of ['Create a wedding', 'Join a wedding']) {
      const box = await page.locator('.wedding-list-actions').getByRole('link', { name: link }).boundingBox()
      assert.ok(box.y >= 0 && box.y < 80, name + ': ' + link + ' scrolled out of view')
    }
    await page.evaluate(() => { document.querySelector('.wedding-list').style.paddingBottom = ''; window.scrollTo(0, 0) })
    await page.getByLabel('More actions').click()
    await page.getByRole('button', { name: 'Preview an invitation' }).click()
    await page.getByRole('heading', { name: 'Preview your wedding invitation' }).waitFor()
    await page.getByLabel('More actions').click()
    await page.getByRole('button', { name: 'Hide invitation preview' }).click()
    await page.getByRole('heading', { name: 'Preview your wedding invitation' }).waitFor({ state: 'hidden' })
    const account = page.getByLabel(', account')
    await account.click(); await page.getByRole('button', { name: 'Sign out' }).waitFor(); await account.click()
    for (const narrow of [320, width]) {
      await page.setViewportSize({ width: narrow, height })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': My weddings scrolls sideways at ' + narrow)
    }
    const devtools = await context.newCDPSession(page)
    const manifest = await devtools.send('Page.getAppManifest')
    assert.deepEqual(manifest.errors, [])
    assert.equal(JSON.parse(manifest.data).start_url, '/#workspace')
    for (const icon of [...JSON.parse(manifest.data).icons.map(icon => icon.src), '/apple-touch-icon.png', '/icon.svg']) {
      assert.match(await page.evaluate(async src => { const response = await fetch(src); return response.ok + response.headers.get('content-type') }, icon), /^trueimage\//, icon)
    }
    const installCard = page.locator('.install-app')
    assert.equal(await installCard.count(), 0)
    const offerApp = outcome => page.evaluate(outcome => {
      const event = new Event('beforeinstallprompt', { cancelable: true })
      window.dispatchEvent(Object.assign(event, { prompt: async () => { window.promptedInstall = true }, userChoice: Promise.resolve({ outcome }) }))
      return event.defaultPrevented
    }, outcome)
    assert.ok(await offerApp('dismissed'))
    await installCard.getByRole('button', { name: 'Install' }).click()
    await installCard.waitFor({ state: 'detached' })
    assert.ok(await page.evaluate(() => window.promptedInstall))
    await page.reload(); await title('My weddings').waitFor(); await offerApp('accepted'); await wait(200)
    assert.equal(await installCard.count(), 0, name + ': a declined install was offered again')
    await context.setOffline(true)
    await page.getByText('You’re offline.').waitFor()
    await context.setOffline(false)
    await page.getByText('You’re offline.').waitFor({ state: 'detached' })
    // The home page offers the app too: the browser's own prompt when there is one, or the steps.
    const home = await context.newPage()
    await home.goto(base + '/')
    const getApp = home.locator('.home-app')
    await home.getByRole('button', { name: 'Get the app' }).click()
    await getApp.getByText('Install').first().waitFor()
    assert.equal(await home.evaluate(() => document.activeElement.id + location.hash), 'home-app-title')
    assert.equal(await getApp.getByRole('button').count(), 0)
    await home.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => { window.promptedInstall = true }, userChoice: Promise.resolve({ outcome: 'dismissed' }) })))
    await getApp.getByRole('button', { name: 'Install the app' }).click()
    await getApp.getByRole('button').waitFor({ state: 'detached' })
    assert.ok(await home.evaluate(() => window.promptedInstall))
    await getApp.getByText('Shaadi Planner also works as an app, free to install.').waitFor()
    assert.ok(await home.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': the home page scrolls sideways')
    await home.close()
    // An invitation or RSVP link opens the same site, but never offers guests a planner to install.
    const guestPage = await context.newPage()
    await guestPage.goto(base + '/rsvp'); await guestPage.getByRole('heading').first().waitFor()
    assert.equal(await guestPage.locator('link[rel=manifest]').count(), 0)
    await guestPage.close()
    // iPhones have no install button, so the steps are written out.
    const apple = await browser.newContext({ viewport: { width, height }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', storageState: await context.storageState() })
    const applePage = await apple.newPage()
    await applePage.addInitScript(() => localStorage.clear())
    await applePage.goto(base + '/#workspace')
    await applePage.locator('.install-app').getByText('choose Add to Home Screen').waitFor()
    assert.ok(await applePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await applePage.goto(base + '/')
    await applePage.locator('.home-app').getByText('In your browser’s Share menu').waitFor()
    // Opened from the home screen, there is nothing left to offer.
    await applePage.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
    await applePage.reload(); await applePage.getByRole('heading', { level: 1 }).waitFor(); await wait(200)
    assert.equal(await applePage.locator('.home-app').count() + await applePage.getByRole('button', { name: 'Get the app' }).count(), 0)
    await applePage.goto(base + '/#workspace'); await applePage.getByRole('heading', { level: 1, name: 'My weddings' }).waitFor(); await wait(200)
    assert.equal(await applePage.locator('.install-app').count(), 0)
    await apple.close()

    // The invitation studio: four steps, a preview that fills a phone, and a draft that says it isn't published.
    await open('/digital-invitation')
    const studio = page.locator('.studio'), stepBar = page.getByRole('navigation', { name: 'Invitation studio' })
    const goTo = step => stepBar.getByRole('button', { name: step }).click()
    await stepBar.waitFor()
    assert.deepEqual((await stepBar.getByRole('button').allTextContents()).map(text => text.replace(/\d[A-Z][a-z]+$/, '')), ['1. Choose', '2. Personalise', '3. Preview', '4. Share'])
    await goTo('2. Personalise')
    await studio.getByRole('button', { name: 'Couple', exact: true }).click()
    await studio.getByRole('group', { name: 'Groom' }).getByLabel('Full name').fill('Kabir')
    await studio.locator('.studio-draft-note').getByText('Unsaved changes').waitFor()
    await studio.getByRole('button', { name: /^Save draft/ }).click()
    await studio.locator('.studio-draft-note').getByText('Saved draft').waitFor()
    assert.match(await studio.locator('.studio-draft-note').innerText(), /Not published yet, so guests can’t see it/)
    await goTo('3. Preview')
    const frame = page.getByTitle('Live preview')
    await studio.getByText('“Sharma family” is a sample name').waitFor()
    await page.frameLocator('iframe[title="Live preview"]').locator('.guest-wedding-page, [data-section]').first().waitFor({ state: 'attached' })
    if (name === 'mobile') {
      const box = await frame.boundingBox(), closer = await studio.getByRole('button', { name: 'Close preview' }).boundingBox()
      assert.ok(box.width === width && box.height > height * .8, 'the preview fills the phone')
      assert.ok(closer.y >= box.y + box.height, 'a button covers the invitation')
      await page.keyboard.press('Escape')
      await studio.getByRole('heading', { name: 'Check your invitation' }).waitFor()
      assert.equal(await frame.isVisible(), false)
      await studio.getByRole('button', { name: 'See it full screen' }).click()
      await studio.getByRole('button', { name: 'Close preview' }).click()
      // Closing takes the preview off the page, so its music can't play on; the steps fit the screen.
      assert.equal(await frame.count(), 0)
      await goTo('2. Personalise')
      assert.equal(await frame.count(), 0)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Personalise is wider than the screen')
      await studio.getByRole('button', { name: 'Show live preview' }).click()
      const section = page.frameLocator('iframe[title="Live preview"]').locator('[data-section="couple"]').first()
      await section.waitFor({ state: 'attached' })
      await page.waitForFunction(() => {
        const box = document.querySelector('iframe[title="Live preview"]')?.contentDocument?.querySelector('[data-section="couple"]')?.getBoundingClientRect()
        return box && Math.abs(box.top) < 200
      })
      await studio.getByRole('button', { name: 'Close preview' }).click()
      assert.equal(await frame.count(), 0)
      await goTo('3. Preview')
      await studio.getByRole('button', { name: 'Close preview' }).click()
    }
    await studio.getByRole('heading', { name: 'WhatsApp videos', exact: true }).waitFor()
    await studio.getByRole('button', { name: 'Next: Share' }).first().click()
    await studio.getByRole('heading', { name: 'Publish to guests' }).waitFor()

    // The five finance totals sit together, and each opens the records behind it.
    const financePath = '/api/workspace/weddings/' + id + '/finance/'
    const vendorIds = []
    for (const [category, vendor] of [['Decor', 'Sample Decor'], ['Catering', 'Sample Caterer'], ['Photography', 'Sample Photos']]) {
      vendorIds.push((await api(page, financePath + 'vendors/new', { values: [category, vendor, '', '', '', '', '', '', '', ''], vendorId: '', revision: 0 })).id)
    }
    const contractIds = []
    for (const [index, value] of [[0, '1000'], [1, '5000']]) {
      contractIds.push((await api(page, financePath + 'contracts/new', { values: ['', '', '', value, '', '', '', '', '', ''], vendorId: vendorIds[index], revision: 0 })).id)
    }
    const payer = await page.evaluate(async id => (await (await fetch('/api/workspace/weddings/' + id)).json()).wedding.personId, id)
    await api(page, financePath + 'payments/' + contractIds[0], { amount: '1000', date: '2026-12-01', method: '', notes: '', paidBy: payer, revision: 1 })
    await api(page, financePath + 'payments/' + contractIds[1], { amount: '2000', date: '2026-12-01', method: '', notes: '', paidBy: payer, revision: 1 })
    for (const [category, budget] of [['Decor', '800'], ['Catering', '6000']]) await api(page, financePath + 'budgets/new', { category, budget, revision: 0 })
    await open(''); await title('Overview').waitFor()
    await page.locator('.wedding-overview-metrics').getByText(/3,000.* paid · .*3,000.* outstanding/).waitFor()
    const figures = page.locator('.finance-totals')
    const total = label => figures.locator('div', { has: page.locator('dt', { hasText: new RegExp('^' + label + '$') }) })
    const openTotal = async (label, heading, cards) => {
      await total(label).getByRole('link').click()
      await title(heading).waitFor()
      await page.waitForFunction(cards => JSON.stringify([...document.querySelectorAll('.focus-record-grid h3')].map(card => card.textContent)) === cards, JSON.stringify(cards))
      await page.waitForFunction(() => document.activeElement?.classList.contains('finance-list'))
    }
    for (const path of ['/budget-vs-actual', '/vendor-payments']) {
      await open(path); await figures.waitFor()
      assert.deepEqual(await figures.locator('dd').evaluateAll(items => items.map(item => item.firstChild.textContent)), ['₹6,800', '₹6,000', '₹3,000', '₹3,000', '₹800'])
    }
    await openTotal('Outstanding', 'Vendor Payments', ['Sample Caterer'])
    await openTotal('Paid', 'Vendor Payments', ['Sample Caterer', 'Sample Decor'])
    await page.goBack()
    await page.getByText('1 of 2 contracts').waitFor()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByText('2 of 2 contracts').waitFor()
    await openTotal('Budget remaining', 'Budget vs Actual', ['Decor'])
    await page.getByRole('link', { name: /^See \d+ contracts? for Decor$/ }).click()
    await title('Vendor Payments').waitFor()
    await page.getByText('1 of 2 contracts').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'finance is wider than the screen')
    // A contract splits into stages; what they leave is due last, and payments settle the earliest first.
    const inDays = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await page.getByRole('button', { name: 'Edit Sample Caterer' }).click()
    const stage = number => page.getByRole('group', { name: 'Stage ' + number, exact: true })
    for (const [number, amount, offset] of [[1, '3000', -3], [2, '2500', 20]]) {
      await page.getByRole('button', { name: 'Add a stage' }).click()
      await stage(number).getByLabel('Amount (INR)').fill(amount)
      await stage(number).getByLabel('Due date').fill(inDays(offset))
    }
    await page.getByText('The stages add up to ₹500 more than the contract value.').waitFor()
    assert.ok(await page.getByRole('button', { name: 'Save contract' }).isDisabled())
    await stage(2).getByLabel('Amount (INR)').fill('1500')
    await page.getByText('₹500 is left for the final due date.').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'stages are wider than the screen')
    await page.getByRole('button', { name: 'Save contract' }).click()
    await page.getByText('Contract saved.').waitFor()
    const caterer = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Sample Caterer' }) })
    await caterer.getByText(/^Late: ₹1,000 · Advance · /).waitFor()
    await page.locator('.finance-list select').last().selectOption({ label: 'Late or due in 30 days' })
    await page.getByText('1 of 2 contracts').waitFor()
    await caterer.getByRole('button', { name: 'Record payment' }).click()
    assert.equal(await page.getByLabel('Amount (INR)').inputValue(), '1000')
    await page.getByRole('button', { name: 'Save payment' }).click()
    await caterer.getByText(/^Next due: ₹1,500 · Instalment 2 · /).waitFor()
    await page.getByText('Payment history · Sample Caterer').click()
    assert.deepEqual((await page.locator('.payment-schedule li').allInnerTexts()).map(text => text.replace(/ · [^·]*\d{4} · /, ' · ')),
      ['Advance · ₹3,000 · Paid', 'Instalment 2 · ₹1,500 · Not paid', 'Balance · ₹500 · No due date · Not paid'])
    await page.getByRole('button', { name: 'Clear filters' }).click()

    // Someone with view-only finance sees the totals but no way to change them; without access there is nothing to see.
    const weddingRecord = '**/api/workspace/weddings/' + id
    for (const access of ['view', 'none']) {
      await context.route(weddingRecord, async route => {
        const response = await route.fetch(), body = await response.json()
        await route.fulfill({ response, json: { ...body, wedding: { ...body.wedding, role: 'co-organizer', financeAccess: access } } })
      })
      await page.goto(base + '/' + wedding + '/budget-vs-actual'); await page.reload()
      if (access === 'view') {
        await total('Outstanding').getByRole('link').waitFor()
        assert.equal(await page.getByRole('button', { name: /budget for|Add budget/ }).count(), 0)
        await openTotal('Outstanding', 'Vendor Payments', ['Sample Caterer'])
        assert.equal(await page.getByRole('button', { name: /^Edit|Record payment|Add contract/ }).count(), 0)
      } else {
        await page.locator('.wedding-content').waitFor(); await page.waitForLoadState('networkidle')
        assert.equal(await figures.count(), 0)
        requests = []
        await open(''); await title('Overview').waitFor(); await page.waitForLoadState('networkidle')
        assert.equal(requests.filter(path => path.endsWith('/finance')).length, 0)
      }
      await context.unroute(weddingRecord)
    }
    await page.goto(base + '/' + wedding + '/family-responsibilities'); await page.reload()

    // A family wedding keeps its own wording and has no agency link.
    await open('/family-responsibilities'); await title('Family Responsibilities').waitFor()
    assert.equal(await page.locator('a[href^="#professional"]').count(), 0)
    // An agency's wedding uses working terms and leads back to that agency, not the first one.
    const agencies = []
    for (const label of ['First agency ', 'Second agency ']) {
      agencies.push(await api(page, '/api/workspace/professional/organizations', { name: label + name + ' ' + id.slice(0, 8) }))
    }
    const agency = agencies[1]
    const project = await api(page, '/api/workspace/professional/organizations/' + agency.id + '/weddings', { name: 'Client ' + name,
      date: '2027-02-10', timeZone: 'Asia/Kolkata', creationKey: crypto.randomUUID(), useFamilyPass: false })
    await page.evaluate(id => { window.location.hash = '#workspace/' + id + '/family-responsibilities' }, project.id)
    await title('Tasks & assignments').waitFor()
    // The arrow leads back to the agency; the menu still offers every wedding, and closes on Escape or a tap elsewhere.
    const more = page.getByLabel('More actions'), everyWedding = page.locator('.header-menu').getByRole('link', { name: 'My weddings', exact: true })
    await more.click(); await everyWedding.waitFor()
    assert.ok(await page.locator('.header-menu > div').evaluate(menu => { const box = menu.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth }), name + ': the menu runs off the screen')
    await page.keyboard.press('Escape'); await everyWedding.waitFor({ state: 'hidden' })
    await more.click(); await everyWedding.waitFor()
    await title('Tasks & assignments').click(); await everyWedding.waitFor({ state: 'hidden' })
    await page.getByRole('link', { name: 'Back to ' + agency.name }).click()
    const agencyName = title => page.locator('.agency-header').getByRole('heading', { level: 1, name: title })
    await agencyName(agency.name).waitFor()
    // An agency with weddings opens on what's overdue and who has it.
    const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
    const me = await page.evaluate(async id => (await (await fetch('/api/workspace/weddings/' + id)).json()).wedding.personId, project.id)
    for (const [title, offset, assignee] of [['Send reminders', 4, null], ['Freeze hotel rooms', -3, me]]) {
      await api(page, '/api/workspace/weddings/' + project.id + '/tasks', { title, due: day(offset), assignee, function: null, claimable: false })
    }
    const section = title => page.getByRole('navigation', { name: 'Agency sections' }).getByRole('button', { name: title })
    assert.equal(await section('Dashboard').getAttribute('aria-pressed'), 'true')
    await page.getByRole('button', { name: 'Refresh' }).click()
    const deadlines = page.locator('.professional-deadline')
    await deadlines.nth(1).waitFor()
    assert.match(await deadlines.nth(0).innerText(), /Freeze hotel rooms[^]*Client [^]*Test owner[^]*Overdue/)
    assert.match(await deadlines.nth(1).innerText(), /Send reminders[^]*No owner/)
    await page.getByRole('link', { name: 'Add the guest list' }).waitFor()
    // A change that can't be saved says so beside its task, and leaves it open.
    await context.route('**/weddings/*/complete', route => route.fulfill({ status: 503, json: { error: 'Try again shortly.' } }))
    await deadlines.nth(1).getByRole('button', { name: 'Mark done' }).click()
    await deadlines.nth(1).getByRole('alert').filter({ hasText: 'Try again shortly.' }).waitFor()
    await deadlines.nth(1).getByRole('button', { name: 'Mark done' }).waitFor()
    await context.unroute('**/weddings/*/complete')
    // Finishing a task here keeps it in place until the list is refreshed, so a slip can be undone.
    const lateCount = page.locator('.professional-overdue strong')
    await deadlines.nth(0).getByRole('button', { name: 'Mark done' }).click()
    await deadlines.nth(0).getByText('Done · ').waitFor()
    await lateCount.waitFor({ state: 'detached' })
    await deadlines.nth(0).getByRole('button', { name: 'Undo' }).click()
    await lateCount.waitFor()
    await deadlines.nth(0).getByRole('button', { name: 'Mark done Freeze hotel rooms' }).waitFor()
    // My work holds only the reader's own tasks, and its count follows what is still late.
    const mine = page.locator('.professional-operations').filter({ has: page.getByRole('heading', { name: 'My work' }) })
    await section(/^My work/).click()
    await mine.getByRole('heading', { name: 'Overdue' }).waitFor()
    assert.match(await mine.innerText(), /Freeze hotel rooms/)
    assert.doesNotMatch(await mine.innerText(), /Send reminders|New for you/)
    await section('My work (1 late)').waitFor()
    await mine.getByRole('button', { name: 'Mark done' }).click()
    await section(/^My work$/).waitFor()
    await mine.getByRole('button', { name: 'Undo' }).click()
    await section('My work (1 late)').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'my work is wider than the screen')
    await section('Dashboard').click()
    // Vendor payments that are late or coming up are listed across weddings, and open the contracts behind them.
    await page.getByText('No vendor payments are late or due in the next 30 days.').waitFor()
    const money = '/api/workspace/weddings/' + project.id + '/finance/'
    const vendor = (await api(page, money + 'vendors/new', { values: ['Decor', 'Dashboard Decor', '', '', '', '', '', '', '', ''], vendorId: '', revision: 0 })).id
    await api(page, money + 'contracts/new', { values: ['', '', '', '250000', '', '', '', '', '', ''], vendorId: vendor, revision: 0,
      stages: [{ label: 'Advance', amount: '100000', due: day(-3) }, { label: 'Second', amount: '50000', due: day(10) }] })
    await page.getByRole('button', { name: 'Refresh' }).click()
    await page.getByText('₹1,00,000 late · ₹50,000 due in the next 30 days').waitFor()
    await page.getByText('₹1,00,000 more is owed with no due date.').waitFor()
    const dues = page.locator('.professional-deadline').filter({ hasText: 'Dashboard Decor' })
    assert.match(await dues.nth(0).innerText(), /Dashboard Decor · ₹1,00,000[^]*Client [^]*Advance[^]*Late · /)
    assert.match(await dues.nth(1).innerText(), /Dashboard Decor · ₹50,000[^]*Second/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'vendor payments are wider than the dashboard')
    await dues.nth(0).getByRole('link').click()
    await title('Vendor Payments').waitFor()
    await page.getByText('1 of 1 contracts').waitFor()
    // A vendor typed into one wedding joins the agency's list, which fills the form in the next one. No price goes along.
    const vendorForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Add vendor' }) })
    await page.evaluate(id => { window.location.hash = '#workspace/' + id + '/vendor-comparison' }, project.id)
    await title('Vendor Comparison').waitFor()
    await page.getByRole('button', { name: 'Add vendor', exact: true }).click()
    // Fields side by side line up, and the ones seldom needed are folded away.
    const crooked = await vendorForm.locator('.focus-form-grid').first().evaluate(grid => {
      const boxes = [...grid.querySelectorAll('input, select, textarea')].filter(field => field.checkVisibility()).map(field => field.getBoundingClientRect())
      return boxes.some((box, i) => boxes.slice(i + 1).some(other => Math.abs(box.top - other.top) < 40 && Math.abs(box.top - other.top) > 1))
    })
    assert.ok(!crooked, name + ': the vendor form’s fields are out of line')
    assert.ok(!await vendorForm.getByRole('combobox', { name: 'Rating', exact: true }).isVisible())
    await vendorForm.getByText('More details').click()
    await vendorForm.getByRole('combobox', { name: 'Rating', exact: true }).waitFor()
    await vendorForm.getByRole('textbox', { name: 'Category', exact: true }).fill('Catering')
    await vendorForm.getByRole('textbox', { name: 'Vendor', exact: true }).fill('Saffron Table')
    await vendorForm.getByRole('textbox', { name: 'Phone' }).fill('98200 55501')
    await vendorForm.getByLabel('Quote (INR)').fill('765432')
    assert.ok(await vendorForm.getByLabel(/Also add to your agency’s vendor list/).isChecked())
    await vendorForm.getByRole('button', { name: 'Save vendor' }).click()
    await page.getByText('Vendor saved.').waitFor()
    await page.getByRole('link', { name: 'Call Saffron Table on 98200 55501' }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'WhatsApp Saffron Table' }).getAttribute('href'), 'https://wa.me/919820055501')
    await page.getByRole('button', { name: 'Add vendor', exact: true }).click()
    await vendorForm.getByLabel('Choose from your agency’s vendors').selectOption({ label: 'Saffron Table · Catering' })
    assert.deepEqual(await Promise.all([vendorForm.getByRole('textbox', { name: 'Vendor', exact: true }), vendorForm.getByRole('textbox', { name: 'Phone' }), vendorForm.getByLabel('Quote (INR)')].map(field => field.inputValue())),
      ['Saffron Table', '98200 55501', ''])
    await vendorForm.getByRole('button', { name: 'Cancel' }).click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'vendors are wider than the screen')
    // Its call sheet: a page of its own by link, without prices, that follows later changes and ends when sharing stops.
    await api(page, '/api/workspace/weddings/' + project.id + '/functions', { name: 'Sangeet', venue: 'Lawn', startsAt: day(20) + 'T19:00' })
    await api(page, '/api/workspace/weddings/' + project.id + '/functions', { name: 'Pheras', venue: 'Mandap', startsAt: day(21) + 'T00:30' })
    await page.goto(base + '/#workspace/' + project.id + '/vendor-contacts'); await page.reload()
    await title('Vendor contacts & call sheets').waitFor()
    const contacts = page.getByRole('region', { name: 'Vendor contacts' })
    await contacts.getByRole('button', { name: 'Make a call sheet for Saffron Table' }).click()
    const sheetForm = contacts.locator('form')
    await sheetForm.getByRole('checkbox').first().check()
    await sheetForm.getByRole('checkbox').nth(1).check()
    await sheetForm.getByLabel('Arrive by, for Pheras').fill('01:00')
    assert.equal(await sheetForm.getByText('The evening before').count(), 0)
    await sheetForm.getByLabel('Arrive by, for Pheras').fill('22:00')
    await sheetForm.getByText('The evening before').waitFor()
    // A late arrival at an evening function is on the same day.
    await sheetForm.getByLabel('Arrive by, for Sangeet').fill('20:45')
    assert.equal(await sheetForm.getByText('The evening before').count(), 1)
    await sheetForm.getByLabel('Who they call on the day').fill('Asha')
    await sheetForm.getByLabel('Their phone').fill('98200 55509')
    await sheetForm.getByLabel('Notes for this vendor').fill('Use the service gate')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the call sheet form is wider than the screen')
    await sheetForm.getByRole('button', { name: 'Save and get link' }).click()
    await contacts.getByText('Call sheet saved for Saffron Table. It is ready to send.').waitFor()
    const sent = decodeURIComponent(await contacts.getByRole('link', { name: 'Send the call sheet to Saffron Table on WhatsApp' }).getAttribute('href'))
    const sheetURL = await contacts.getByRole('link', { name: 'View the call sheet for Saffron Table' }).getAttribute('href')
    assert.ok(sent.startsWith('https://wa.me/919820055501?text=') && sent.endsWith(sheetURL), sent)
    // Opened as the vendor: another browser, not signed in.
    const vendorContext = await browser.newContext({ viewport: { width: 360, height: 740 } }), vendorPage = await vendorContext.newPage()
    await vendorPage.goto(sheetURL)
    await vendorPage.getByRole('heading', { name: 'Saffron Table', level: 1 }).waitFor()
    await vendorPage.getByRole('listitem').filter({ hasText: 'Arrive for Sangeet' }).getByText('8:45 pm').waitFor()
    assert.deepEqual(await vendorPage.getByRole('region').filter({ has: vendorPage.getByRole('list') }).evaluateAll(days => days.map(day => [...day.querySelectorAll('strong')].map(item => item.textContent))),
      [['Sangeet starts', 'Arrive for Sangeet', 'Arrive for Pheras'], ['Pheras starts']])
    await vendorPage.getByRole('link', { name: 'Call Asha on 98200 55509' }).waitFor()
    const told = await vendorPage.locator('main').innerText()
    assert.ok(told.includes('Use the service gate') && told.includes(agency.name) && !told.includes('7,65,432') && !told.includes('765432'), told)
    assert.ok(await vendorPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the call sheet is wider than a phone')
    await contacts.getByRole('button', { name: 'Edit the call sheet for Saffron Table' }).click()
    assert.equal(await sheetForm.getByLabel('Arrive by, for Sangeet').inputValue(), '20:45')
    await sheetForm.getByLabel('Arrive by, for Sangeet').fill('07:00')
    await sheetForm.getByRole('button', { name: 'Save call sheet' }).click()
    await contacts.getByText('It is ready to send.').waitFor()
    await vendorPage.reload()
    await vendorPage.getByRole('listitem').filter({ hasText: 'Arrive for Sangeet' }).getByText('7:00 am').waitFor()
    await contacts.getByRole('button', { name: 'Edit the call sheet for Saffron Table' }).click()
    await sheetForm.getByRole('button', { name: 'Stop sharing' }).click()
    await contacts.getByRole('button', { name: 'Share the call sheet again for Saffron Table' }).waitFor()
    await vendorPage.reload()
    await vendorPage.getByText('This call sheet has expired or is no longer shared.').waitFor()
    await vendorContext.close()
    // Its number is also on the wedding day page.
    await page.evaluate(id => { window.location.hash = '#workspace/' + id + '/wedding-day' }, project.id)
    await page.getByRole('region', { name: 'Who to call' }).getByRole('link', { name: 'Call Saffron Table on 98200 55501' }).waitFor()
    await page.goto(base + '/#professional?organization=' + agency.id); await page.reload()
    await agencyName(agency.name).waitFor()
    await section('Vendors').click()
    const agencyVendors = page.locator('.professional-vendors')
    await agencyVendors.getByText('1 of 1 vendors').waitFor()
    assert.ok(!(await agencyVendors.innerText()).includes('7,65,432'))
    await agencyVendors.getByRole('button', { name: 'Edit Saffron Table' }).click()
    await agencyVendors.getByLabel('Notes for your team').fill('Ask for Imran')
    await agencyVendors.getByRole('button', { name: 'Save vendor' }).click()
    await agencyVendors.getByText('Ask for Imran').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'agency vendors are wider than the screen')
    // The agency's own logo and colour, on what it prints and, when the owner says so, on guest pages.
    await section('Brand').click()
    const brand = page.getByRole('region', { name: 'Agency brand' })
    await brand.getByLabel('Logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
    await brand.locator('.agency-mark img').waitFor({ state: 'attached' })
    await brand.getByLabel('Use my own colour').check()
    await brand.getByLabel('Colour', { exact: true }).fill('#125544')
    assert.ok(!await brand.getByLabel(/Planned by/).isChecked())
    await brand.getByLabel(/Planned by/).check()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the brand page is wider than the screen')
    await brand.getByRole('button', { name: 'Save brand' }).click()
    await brand.getByText('Brand saved.').waitFor()
    const shownLogo = await brand.locator('.agency-mark img').getAttribute('src')
    assert.match(shownLogo, /^\/media\/logos\/[0-9a-f]{64}\.png$/)
    const scheduleURL = await page.evaluate(async path => (await (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).url,
      '/api/workspace/weddings/' + project.id + '/guest-rsvp/schedule')
    const brandedContext = await browser.newContext({ viewport: { width: 360, height: 740 } }), brandedPage = await brandedContext.newPage()
    await brandedPage.goto(scheduleURL)
    const plannedBy = brandedPage.locator('.agency-planned-by')
    await plannedBy.getByText(agency.name).waitFor()
    assert.ok(await plannedBy.locator('img').evaluate(async image => { await image.decode(); return image.naturalWidth > 0 }), 'the logo does not load for guests')
    // A schedule link opens the schedule even once an invitation is published, with the invitation one tap away.
    const invitationPath = '/api/workspace/weddings/' + project.id + '/guest-rsvp/invitation'
    await api(page, invitationPath, { revision: 0, content: { groom: { name: 'Aarav Sharma', shortName: 'Aarav' }, bride: { name: 'Meera Iyer', shortName: 'Meera' } },
      template: { id: 'blush-envelope', options: {} } })
    await api(page, invitationPath + '/publish', { action: 'publish', revision: 1 })
    await brandedPage.reload()
    const planned = brandedPage.getByRole('heading', { name: 'What’s planned' }), toInvitation = brandedPage.getByRole('button', { name: 'View the invitation' })
    await planned.waitFor()
    assert.ok(await brandedPage.locator('.invite-event').count() > 0, 'the schedule link lists no functions')
    await toInvitation.click()
    await planned.waitFor({ state: 'detached' })
    await brandedPage.getByRole('button', { name: 'Back to the schedule' }).waitFor({ state: 'attached' })
    await brandedPage.goBack()
    await planned.waitFor()
    await brandedContext.close()
    await page.goto(base + '/#workspace/' + project.id + '/vendor-comparison'); await page.reload()
    await title('Vendor Comparison').waitFor()
    await page.getByRole('button', { name: 'Print this section' }).waitFor()
    await page.emulateMedia({ media: 'print' })
    const printed = page.locator('.section-print')
    assert.ok((await printed.innerText()).startsWith(agency.name))
    assert.equal(await printed.locator('.agency-mark img').getAttribute('src'), shownLogo)
    await page.emulateMedia({ media: null })
    // My weddings leads with the agencies.
    await page.goto(base + '/#workspace'); await page.reload()
    await page.getByRole('link', { name: 'Open dashboard for ' + agency.name }).click()
    await agencyName(agency.name).waitFor()
    // Tasks: the reader's own come first, and finishing one updates the open count and the client's shared milestone.
    const root = '/api/workspace/professional/organizations/' + agency.id + '/weddings/' + project.id + '/client-portal'
    const portal = () => page.evaluate(root => fetch(root).then(response => response.json()), root)
    const ravi = (await api(page, '/api/workspace/weddings/' + project.id + '/people', { name: 'Ravi Runner' })).id
    await api(page, '/api/workspace/weddings/' + project.id + '/tasks', { title: 'Book the band', due: day(-1), assignee: ravi, function: null, claimable: false })
    const freeze = (await portal()).tasks.find(task => task.title === 'Freeze hotel rooms')
    await page.evaluate(([root, body]) => fetch(root, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(response => { if (!response.ok) throw new Error('portal ' + response.status) }), [root, { title: 'Our wedding', update: 'Rooms are still in progress.', published: true, reviewed: true,
      revision: 0, done: [], contents: { milestones: [{ taskId: freeze.id, label: 'Rooms booked', showDue: false }], events: [] } }])
    await page.evaluate(id => { window.location.hash = '#workspace/' + id + '/family-responsibilities' }, project.id)
    await title('Tasks & assignments').waitFor()
    const tasksPage = page.locator('.task-sections'), taskRow = title => tasksPage.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) })
    await taskRow('Book the band').waitFor()
    assert.deepEqual(await tasksPage.getByRole('heading', { level: 2 }).allInnerTexts(), ['My tasks', 'No owner yet', 'Ravi Runner'])
    assert.match(await taskRow('Freeze hotel rooms').innerText(), /Overdue\s+You · Due [^]*Shared with your client/)
    await tasksPage.getByText('Ravi Runner doesn’t have access to this wedding').waitFor()
    await tasksPage.getByRole('button', { name: '1 No owner' }).click()
    assert.deepEqual(await tasksPage.getByRole('heading', { level: 3 }).allInnerTexts(), ['Send reminders'])
    await tasksPage.getByRole('button', { name: '2 Overdue' }).click()
    assert.deepEqual(await tasksPage.getByRole('heading', { level: 3 }).allInnerTexts(), ['Freeze hotel rooms', 'Book the band'])
    await tasksPage.getByRole('button', { name: '3 Open' }).click()
    await taskRow('Freeze hotel rooms').getByRole('button', { name: 'Mark done' }).click()
    await taskRow('Freeze hotel rooms').getByText('2 tasks still open. Your client’s shared progress shows this as complete.').waitFor()
    await tasksPage.getByRole('button', { name: '2 Open' }).waitFor()
    assert.equal((await portal()).tasks.find(task => task.id === freeze.id).done, true)
    await taskRow('Freeze hotel rooms').getByRole('button', { name: 'Undo' }).click()
    await tasksPage.getByRole('button', { name: '3 Open' }).waitFor()
    await taskRow('Freeze hotel rooms').getByRole('button', { name: 'Mark done' }).click()
    await tasksPage.getByRole('button', { name: '2 Open' }).waitFor()
    // The finished milestone may contradict what the client was told, so the message gets a look.
    await taskRow('Freeze hotel rooms').getByRole('link', { name: 'Check your message to them' }).click()
    await agencyName(agency.name).waitFor()
    assert.equal(await section('Clients').getAttribute('aria-pressed'), 'true')
    const clients = page.locator('.client-admin'), check = clients.locator('.client-message-check'), shown = clients.locator('.client-preview')
    await check.getByText('“Rooms booked” is now complete').waitFor()
    assert.equal(await check.locator('blockquote').innerText(), 'Rooms are still in progress.')
    await check.getByRole('button', { name: 'Keep it as it is' }).click()
    await check.waitFor({ state: 'detached' })
    assert.equal((await portal()).update, 'Rooms are still in progress.')
    assert.deepEqual((await portal()).messageDone, [freeze.id])
    // The preview is the client's page with the changes so far, before anything is published.
    await clients.getByLabel('Client-facing wedding title').fill('Meera and Aarav')
    await clients.getByLabel('Phone or WhatsApp').fill('+91 98100 00123')
    await shown.getByRole('heading', { name: 'Meera and Aarav' }).waitFor()
    assert.match(await shown.innerText(), /Rooms booked\s+Complete/)
    assert.doesNotMatch(await shown.innerText(), /Freeze hotel rooms/)
    assert.equal(await shown.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'), 'https://wa.me/919810000123')
    for (const [phone, digits] of [['+65 9123 4567', '6591234567'], ['+44 (0)20 7946 0000', '442079460000'], ['+91 98100 00123', '919810000123']]) {
      await clients.getByLabel('Phone or WhatsApp').fill(phone)
      assert.equal(await shown.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'), 'https://wa.me/' + digits)
      assert.equal(await shown.getByRole('link', { name: 'Call ' }).getAttribute('href'), 'tel:+' + digits)
    }
    assert.equal((await portal()).title, 'Our wedding')
    await clients.getByText(/checked the preview/).click()
    await clients.getByRole('button', { name: 'Save published update' }).click()
    await page.getByText('Client portal published.').waitFor()
    assert.deepEqual((await portal()).contents.contact, { phone: '+91 98100 00123' })
    // Coming back to the window checks for finished tasks, but never over what is being typed or ticked, and failing changes nothing.
    const reviewBox = clients.getByRole('checkbox', { name: /checked the preview/ }), messageBox = clients.getByLabel('Message from the planner')
    const settingsRoute = '**' + root
    for (const status of [200, 503]) {
      let answered = 0
      await context.route(settingsRoute, async route => {
        const response = await route.fetch(); await wait(500)
        await (status === 200 ? route.fulfill({ response }) : route.fulfill({ status, json: { error: 'Resting' } })).catch(() => {})
        answered++
      })
      const comeBack = async act => {
        const before = answered
        await page.evaluate(() => window.dispatchEvent(new Event('focus')))
        await act()
        while (answered === before) await wait(50)
        await wait(150)
      }
      await comeBack(() => reviewBox.check())
      assert.ok(await reviewBox.isChecked(), name + ': coming back cleared the review tick')
      await reviewBox.uncheck()
      await comeBack(async () => {})
      assert.equal(await messageBox.inputValue(), 'Rooms are still in progress.')
      await comeBack(() => messageBox.fill('Typed on return'))
      assert.equal(await messageBox.inputValue(), 'Typed on return')
      await context.unroute(settingsRoute)
      page.once('dialog', dialog => dialog.accept())
      await clients.getByRole('button', { name: 'Reload' }).click()
      await page.waitForFunction(() => document.querySelector('.client-portal-editor textarea')?.value === 'Rooms are still in progress.')
    }
    // Invitations say they aren't sent, and offer ways to share them.
    await clients.getByLabel('Client Google email').fill('client@example.com')
    await clients.getByRole('button', { name: 'Invite client' }).click()
    await clients.getByText('Waiting for client@example.com').waitFor()
    assert.match(decodeURIComponent(await clients.locator('.professional-invite-sharing').getByRole('link', { name: 'Share on WhatsApp' }).getAttribute('href')), /#client-portal and sign in with this Google email: client@example.com/)
    // The team: what an invitation gives comes before the form, and expired ones can be renewed.
    await section('Team').click()
    const team = page.locator('.professional-team')
    assert.match(await team.locator('.professional-invite-scope').innerText(), /Staff[^]*None until you assign them[^]*without finance/)
    const organization = '**/api/workspace/professional/organizations/' + agency.id
    await context.route(organization, async route => {
      const response = await route.fetch(), body = await response.json()
      await route.fulfill({ response, json: { ...body, staff: [{ accountId: crypto.randomUUID(), name: 'Asha Staff' }],
        invitations: [{ id: crypto.randomUUID(), name: body.organization.name, email: 'late@example.com', expiresAt: new Date(Date.now() - 86400000).toISOString() }] } })
    })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await team.getByText('Asha Staff has no upcoming wedding.').waitFor()
    await team.getByRole('heading', { name: 'Expired invitations (1)' }).waitFor()
    await team.getByRole('heading', { name: 'Accepted, on your team (1)' }).waitFor()
    await context.unroute(organization)
    await team.getByRole('button', { name: 'Renew invitation for late@example.com' }).click()
    await team.getByRole('heading', { name: 'Pending invitations (1)' }).waitFor()
    await team.getByRole('link', { name: 'Share on WhatsApp' }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the team page is wider than the screen')
    await section('Clients').click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the client setup is wider than the screen')

    // The client's own page: next event and milestone first, who to contact, and when the message was written.
    const portalId = crypto.randomUUID()
    const local = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10) + ' 18:00'
    await context.route('**/api/workspace/client-portals', route => route.fulfill({ json: [{ id: portalId, inviteId: portalId, title: 'Meera and Aarav', organization: agency.name, accepted: true, expiresAt: local(7) }] }))
    await context.route('**/api/workspace/client-portals/' + portalId, route => route.fulfill({ json: { title: 'Meera and Aarav', organization: agency.name, date: '2027-02-10', timeZone: 'Asia/Kolkata',
      update: 'Rooms are still in progress.', updatedAt: '2026-12-20T06:30:00Z', messageAt: '2026-12-12T06:30:00Z', contact: { phone: '+91 98100 00123', email: 'hello@example.com' },
      milestones: [{ label: 'Rooms booked', done: true }, { label: 'Menu agreed', done: false }, { label: 'Outfits ready', done: false, due: day(9) }],
      events: [{ label: 'Engagement', localStart: local(-9) }, { label: 'Mehndi', localStart: local(12), duration: 90 }, { label: 'Wedding', localStart: local(14) }] } }))
    await page.evaluate(() => { window.location.hash = '#client-portal' })
    const clientPage = page.locator('.client-portal-detail')
    await clientPage.waitFor()
    assert.match(await clientPage.locator('.client-next').innerText(), /Next event\s+Mehndi[^]*Next milestone\s+Outfits ready/)
    assert.equal(await clientPage.getByRole('link', { name: 'Call +91 98100 00123' }).getAttribute('href'), 'tel:+919810000123')
    await clientPage.getByText('Written 12 Dec 2026, 12:00 pm').waitFor()
    assert.deepEqual(await clientPage.getByRole('heading', { level: 2 }).allInnerTexts(), ['Meera and Aarav', 'Planning milestones', 'Message from your planner', 'Shared wedding schedule'])
    assert.equal(await page.getByRole('heading', { name: 'Your shared weddings' }).count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the client page is wider than the screen')
    await context.unroute('**/api/workspace/client-portals'); await context.unroute('**/api/workspace/client-portals/' + portalId)
    await page.evaluate(id => { window.location.hash = '#workspace/' + id + '/family-responsibilities' }, project.id)
    await title('Tasks & assignments').waitFor()
    // On the next visit it is folded away, and can still be reopened.
    await page.reload()
    await tasksPage.getByText('1 done').click()
    await taskRow('Freeze hotel rooms').getByRole('button', { name: 'Reopen' }).waitFor()
    await page.getByRole('link', { name: 'Back to ' + agency.name }).click()
    await agencyName(agency.name).waitFor()
    // New wedding opens the form; a new agency starts at its projects.
    await page.getByRole('button', { name: 'New wedding' }).click()
    await page.getByRole('heading', { name: 'Create a new agency wedding' }).waitFor()
    await page.locator('.professional-switcher > summary').click()
    await page.getByRole('button', { name: agencies[0].name }).click()
    await agencyName(agencies[0].name).waitFor()
    await page.getByText('No agency weddings yet.').waitFor()
    assert.equal(await section('Projects').getAttribute('aria-pressed'), 'true')
    // The open form stays behind: a wedding must not be created in the wrong agency.
    const form = page.locator('#professional-project-create-form')
    assert.equal(await form.count(), 0, name + ': the new wedding form followed to another agency')
    await page.locator('.professional-switcher > summary').click()
    await page.getByRole('button', { name: agency.name }).click()
    await agencyName(agency.name).waitFor()
    await deadlines.first().waitFor()
    assert.equal(await form.count(), 0, name + ': the new wedding form reopened by itself')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': the agency page scrolls sideways')
    await open('/guests'); await title('Guest List').waitFor()

    // A date changed in the invitation studio reaches the rest of the planner.
    await open('/digital-invitation')
    await page.getByRole('navigation', { name: 'Invitation studio' }).getByRole('button').nth(1).click()
    await page.locator('.studio-steps').getByRole('button', { name: 'Couple' }).click()
    await page.getByRole('button', { name: 'Change date' }).click()
    await page.getByLabel('New wedding date').fill('2027-03-15')
    await page.getByRole('button', { name: 'Save date' }).click()
    await page.locator('.wedding-hero').getByText('15 Mar 2027').waitFor()
    await open('/functions-events')
    await title('Functions & Events').waitFor()
    await page.locator('.wedding-hero').getByText('15 Mar 2027').waitFor()

    // Settings changes the name and date together, and changes them back.
    await open('/settings'); await title('Settings').waitFor()
    const settings = page.locator('.wedding-settings')
    const called = await settings.getByLabel('Wedding name').inputValue()
    for (const [newName, newDate, shown] of [['Renamed wedding', '2027-03-16', '16 Mar 2027'], [called, '2027-03-15', '15 Mar 2027']]) {
      assert.ok(await settings.getByRole('button', { name: 'Save changes' }).isDisabled())
      await settings.getByLabel('Wedding name').fill(newName)
      await settings.getByLabel('Wedding date').fill(newDate)
      await settings.getByText('Moving from').waitFor()
      await settings.getByRole('button', { name: 'Save changes' }).click()
      await settings.getByText('Name saved. Date saved, and your functions moved with it.').waitFor()
      await page.locator('.wedding-hero').getByText(newName + ' · ' + shown).waitFor()
    }

    // An invite link doesn't follow its maker to another section and back.
    await open('/invitations')
    await api(page, '/api/workspace/weddings/' + id + '/people', { name: 'Sample cousin' })
    await open('/settings'); await title('Settings').waitFor()
    await open('/invitations')
    await page.getByLabel('Who are you inviting?').selectOption({ label: 'Sample cousin' })
    await page.getByRole('button', { name: 'Create invite link' }).click()
    await page.getByRole('heading', { name: 'Share the invite link' }).waitFor()
    // Copying it is a success, and a refused copy says what to do instead.
    const copy = page.getByRole('button', { name: 'Copy invite link' })
    await page.evaluate(() => { navigator.clipboard.writeText = async () => {} })
    await copy.click()
    await page.locator('.notice-saved', { hasText: 'Invite link copied.' }).waitFor()
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('refused') } })
    await copy.click()
    await page.locator('.notice-hint', { hasText: 'copy it manually' }).waitFor()
    assert.equal(await page.locator('.notice-error, .notice-saved').count(), 0)
    await open('/settings'); await title('Settings').waitFor()
    await open('/invitations'); await title('People & access').waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Share the invite link' }).count(), 0)

    // When the plan can't be read again after a failed invite either, the new person still stays chosen.
    const wholePlan = '**/api/workspace/weddings/' + id, failedInvite = '**/api/workspace/weddings/*/invite'
    const beforeDrop = problems.length
    await context.route(failedInvite, route => route.abort())
    await context.route(wholePlan, route => route.abort())
    await page.getByLabel('Who are you inviting?').selectOption('new')
    await page.getByRole('textbox', { name: 'Their name' }).fill('Dropped Cousin')
    await page.getByRole('button', { name: 'Create invite link' }).click()
    await page.getByRole('alert').first().waitFor()
    assert.equal(await page.getByLabel('Who are you inviting?').locator('option:checked').innerText(), 'Dropped Cousin')
    await context.unroute(failedInvite)
    await context.unroute(wholePlan)
    problems.length = beforeDrop
    await open('/settings'); await title('Settings').waitFor()
    await open('/invitations'); await title('People & access').waitFor()

    // Someone new is added and invited in one go, and only once when the invite has to be tried again.
    const invites = '**/api/workspace/weddings/*/invite'
    await context.route(invites, route => route.fulfill({ status: 503, json: { error: 'Try the invite again.' } }))
    const beforeInvite = problems.length
    await page.getByLabel('Who are you inviting?').selectOption('new')
    await page.getByRole('textbox', { name: 'Their name' }).fill('Brand New Cousin')
    await page.getByRole('button', { name: 'Create invite link' }).click()
    await page.getByRole('alert').first().waitFor()
    await context.unroute(invites)
    problems.length = beforeInvite
    assert.equal(await page.getByLabel('Who are you inviting?').locator('option:checked').innerText(), 'Brand New Cousin')
    await page.getByRole('button', { name: 'Create invite link' }).click()
    await page.getByRole('heading', { name: 'Share the invite link' }).waitFor()
    assert.equal(await page.getByLabel('Who are you inviting?').locator('option', { hasText: 'Brand New Cousin' }).count(), 1)

    // The couple page keeps its switch at the top, and saving opens the section holding whatever is missing.
    await open('/couple-page')
    await page.getByLabel('Show the page to guests').check()
    const coupleSection = name => page.locator('.couple-editor-fold').filter({ has: page.getByRole('heading', { name, level: 2, exact: true }) })
    const fold = name => coupleSection(name).locator('summary').click()
    await fold('Games')
    await page.getByRole('button', { name: 'Add a question' }).click()
    await fold('Games')
    const savePage = page.locator('.couple-editor-save').getByRole('button', { name: 'Save' })
    await savePage.click()
    assert.equal(await coupleSection('Games').evaluate(section => section.open && section.contains(document.activeElement)), true)
    await coupleSection('Games').getByRole('button', { name: /^Remove/ }).first().click()
    await savePage.click()
    await page.locator('.couple-editor-save').getByText('Add both names before showing the page to guests.').waitFor()
    for (const [side, person] of [['Bride', 'Meera'], ['Groom', 'Aarav']]) await coupleSection(side).getByLabel('First name').fill(person)
    await savePage.click()
    await page.getByRole('heading', { name: 'Guests can see this page' }).waitFor()
    problems.splice(0, problems.length, ...problems.filter(problem => !/422/.test(problem)))

    // One screen crashing doesn't take the others with it.
    const guests = '**/api/workspace/weddings/*/guests'
    await context.route(guests, route => route.fulfill({ json: { unexpected: true } }))
    const before = problems.length
    await open('/guests')
    await page.getByRole('heading', { name: 'This page didn’t load' }).waitFor()
    problems.length = before
    await context.unroute(guests)
    await open('/budget-vs-actual')
    await title('Budget vs Actual').waitFor()

    // A dropped connection keeps the wedding open; losing access closes it.
    const plan = '**/api/workspace/weddings/' + id
    await context.route(plan, route => route.abort())
    await open('/settings'); await title('Settings').waitFor(); await wait(300)
    assert.ok(await title('Settings').isVisible())
    await context.unroute(plan)
    await context.route(plan, route => route.fulfill({ status: 404, json: { error: 'This record is unavailable.' } }))
    await open('/guests')
    await page.getByText('This record is unavailable.').waitFor()
    assert.equal(await page.locator('.wedding-content').count(), 0)
    await context.unroute(plan)
    await page.getByRole('button', { name: 'Try again' }).click()
    await title('Guest List').waitFor()

    // A busy reply on returning to the tab keeps the page and what's being typed.
    await page.getByRole('button', { name: 'Add guest' }).click()
    await page.getByRole('textbox', { name: 'Guest name' }).fill('Half typed')
    await context.route(plan, route => route.fulfill({ status: 429, json: { error: 'Too many requests.' } }))
    const busy = page.waitForResponse(response => response.status() === 429)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await busy; await wait(100)
    assert.equal(await page.getByRole('textbox', { name: 'Guest name' }).inputValue(), 'Half typed')
    await context.unroute(plan)

    // Phones move between sections from the bar at the bottom; wider screens keep the sidebar.
    const tabs = page.getByRole('navigation', { name: 'Main sections' })
    const list = page.getByRole('navigation', { name: 'Wedding planning pages' })
    if (name === 'mobile') {
      const more = tabs.getByRole('button', { name: 'More' })
      await tabs.getByRole('link', { name: 'Schedule' }).click()
      await title('Schedule Board').waitFor()
      await page.getByRole('navigation', { name: 'Schedule pages' }).getByRole('link', { name: 'Functions & Events' }).click()
      await title('Functions & Events').waitFor()
      assert.equal(await tabs.locator('[aria-current]').innerText(), 'Schedule')
      await tabs.getByRole('link', { name: 'Tasks' }).click()
      await title('Family Responsibilities').waitFor()
      await more.click()
      await page.keyboard.press('Escape')
      await list.waitFor({ state: 'hidden' })
      assert.ok(await more.evaluate(button => button === document.activeElement))
      await more.click()
      await list.getByRole('link', { name: 'Settings' }).click()
      await title('Settings').waitFor()
      await list.waitFor({ state: 'hidden' })
      // Back closes the open list.
      await more.click()
      await list.waitFor()
      await page.goBack()
      await title('Family Responsibilities').waitFor()
      await list.waitFor({ state: 'hidden' })
      // Wide tables scroll inside their card. If they widened the page, the phone would push the bar below the screen.
      await api(page, '/api/workspace/weddings/' + id + '/tasks', { title: 'A task with a long description of everything to arrange',
        due: '2027-01-10', assignee: null, function: null, claimable: false })
      for (const [path, heading] of [['/family-responsibilities', 'Family Responsibilities'], ['/wedding-timeline', 'Wedding Timeline'],
        ['/guest-rsvp', 'Guest RSVP'], ['/accommodation', 'Accommodation']]) {
        await open(path + '?layout=workbook'); await title(heading).waitFor()
        await page.reload()
        await page.waitForFunction(() => document.querySelector('.wedding-tabs') && !document.querySelector('.notice-loading'))
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), heading + ' is wider than the phone')
      }
      await open('/family-responsibilities?layout=cards')
      await title('Family Responsibilities').waitFor()
      // The end of the page clears the bar.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      assert.ok(await page.evaluate(() => document.querySelector('.wedding-content').getBoundingClientRect().bottom
        <= document.querySelector('.wedding-tabs').getBoundingClientRect().top), 'the bar covers the end of the page')
      // The invitation studio keeps its own bar, with the Sections button above.
      await open('/digital-invitation')
      await page.getByRole('navigation', { name: 'Invitation studio' }).waitFor()
      assert.equal(await tabs.count(), 0)
      await page.getByRole('button', { name: 'Sections' }).click()
      await list.getByRole('link', { name: 'Guest List' }).click()
      await title('Guest List').waitFor()
    } else {
      assert.ok(await list.isVisible())
      assert.equal(await tabs.count(), 0)
    }

    // Pages that share a link are one tab apart, and their own addresses still open them.
    for (const [label, first, pages] of [['RSVP', 'Guest RSVP', [['Follow-up', 'RSVP Follow-up'], ['Links & replies', 'Guest RSVP']]],
      ['Vendors', 'Vendor Comparison', [['Payments', 'Vendor Payments'], ['Contacts & call sheets', 'Vendor contacts & call sheets']]],
      ['Settings', 'Settings', [['People & access', 'People & access'], ['Import history', 'Import history'], ['Wedding', 'Settings']]]]) {
      if (name === 'mobile') await tabs.getByRole('button', { name: 'More' }).click()
      await list.getByRole('link', { name: label, exact: true }).click()
      await title(first).waitFor()
      // On a phone the Guests tab's own row leads to the RSVP pages.
      const row = page.getByRole('navigation', { name: label + ' tabs' })
      if (name === 'mobile' && label === 'RSVP') { assert.equal(await row.count(), 0); continue }
      for (const [tab, heading] of pages) {
        await row.getByRole('link', { name: tab, exact: true }).click()
        await title(heading).waitFor()
        assert.equal(await row.locator('[aria-current]').innerText(), tab)
        assert.equal(await page.locator('.planner-nav [aria-current]').textContent(), label)
        // On a narrow phone the row scrolls, and the tab you are on is in view.
        if (name === 'mobile') {
          const size = page.viewportSize()
          await page.setViewportSize({ width: 320, height: size.height })
          await page.reload(); await title(heading).waitFor()
          assert.ok(await row.locator('[aria-current]').evaluate(link => { const { left, right } = link.getBoundingClientRect(); return left >= 0 && right <= innerWidth }), heading + ': its tab is cut off')
          await page.setViewportSize(size)
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), label + ' tabs widen the page')
    }

    // A page whose records didn't load can try again without leaving it.
    for (const [path, heading, records] of [['/functions-events', 'Functions & Events', 'planning'], ['/guests', 'Guest List', 'guests'],
      ['/accommodation', 'Accommodation', 'rooms'], ['/transportation', 'Transportation', 'transportation'], ['/guest-rsvp', 'Guest RSVP', 'guest-rsvp'],
      ['/vendor-payments', 'Vendor Payments', 'finance'], ['/settle-up', 'Settle Up', 'settle-up'], ['/gifts', 'Gifts', 'details/gifts'],
      ['/import-history', 'Import history', 'imported-sections']]) {
      const glob = '**/api/workspace/weddings/*/' + '{' + records + ',*/' + records + '}'
      await context.route(glob, route => route.fulfill({ status: 503, json: { error: 'Resting: ' + records } }))
      await open(path); await title(heading).waitFor()
      if (records === 'imported-sections') await page.reload()
      const failed = page.locator('.notice-error', { hasText: 'Resting: ' + records })
      await failed.first().waitFor()
      await context.unroute(glob)
      await failed.first().getByRole('button', { name: 'Try again' }).click()
      await page.waitForFunction(() => !document.querySelector('.notice-error, .notice-loading'))
    }

    // Outfits, gifts and contacts can be added, changed and removed.
    for (const [path, heading, noun, field] of [['/outfits-jewellery', 'Outfits & Jewellery', 'outfit', 'Outfit'], ['/gifts', 'Gifts', 'gift', 'Gift'], ['/emergency-contacts', 'Contacts', 'contact', 'Name']]) {
      await open(path); await title(heading).waitFor()
      await page.getByText('No ' + noun + 's yet.').waitFor()
      await page.getByRole('button', { name: 'Add ' + noun }).click()
      const form = page.locator('.wedding-details form')
      await form.getByLabel(field, { exact: true }).fill('First ' + noun)
      if (noun === 'gift') { await form.getByLabel('Quantity').fill('3'); await form.getByLabel('Cost or value of each').fill('1200') }
      if (noun === 'contact') await form.getByLabel('Phone', { exact: true }).fill('98765 43210')
      await form.getByRole('button', { name: 'Save ' + noun }).click()
      await page.getByText('First ' + noun + ' saved.').waitFor()
      if (noun === 'gift') await page.locator('.focus-summary').getByText('₹3,600').waitFor()
      if (noun === 'contact') assert.equal(await page.getByRole('link', { name: 'Call First contact' }).getAttribute('href'), 'tel:9876543210')
      await page.getByRole('button', { name: 'Edit First ' + noun }).click()
      await form.getByLabel(field, { exact: true }).fill('Changed ' + noun)
      await form.getByRole('button', { name: 'Save ' + noun }).click()
      await page.getByRole('heading', { name: 'Changed ' + noun }).waitFor()
      await page.getByRole('button', { name: 'Edit Changed ' + noun }).click()
      page.once('dialog', dialog => dialog.accept())
      await form.getByRole('button', { name: 'Remove ' + noun }).click()
      await page.getByText('No ' + noun + 's yet.').waitFor()
    }

    // One failed load of the workbook records or wedding list is tried again on the next section.
    for (const [glob, failed] of [['**/api/workspace/weddings/*/imported-sections', 'Records are resting.'], ['**/api/workspace/weddings', 'List is resting.']]) {
      await context.route(glob, route => route.fulfill({ status: 503, json: { error: failed } }))
      await open('/import-history')
      await page.reload()
      await page.getByText(failed).waitFor()
      await context.unroute(glob)
      await open('/budget-vs-actual'); await title('Budget vs Actual').waitFor()
      await open('/import-history')
      await page.getByText('No Excel workbook was imported for this wedding.').waitFor()
      await page.waitForLoadState('networkidle')
      assert.equal(await page.getByText(failed).count(), 0, name + ': error stayed after recovery')
    }

    // Another tab signs in as someone else in this wedding: the name follows the account.
    const { token } = await api(page, '/api/workspace/weddings/' + id + '/invite', { person: await page.evaluate(async id =>
      (await (await fetch('/api/workspace/weddings/' + id)).json()).people.find(person => person.name === 'Sample cousin').id, id), role: 'co-organizer' })
    const accountName = () => page.evaluate(async () => (await (await fetch('/api/workspace/session')).json()).name)
    const owner = await accountName()
    await page.getByText('Signed in as ' + owner).waitFor({ state: 'attached' })
    const other = await context.newPage()
    await other.goto(base + '/')
    await api(other, '/auth/local', { account: 'cousin' })
    await api(other, '/api/workspace/join', { token })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    const cousin = await accountName()
    assert.notEqual(cousin, owner)
    await page.getByText('Signed in as ' + cousin).waitFor({ state: 'attached' })
    assert.equal(await page.getByText('Signed in as ' + owner).count(), 0)
    await api(other, '/auth/local', { account: 'owner' })
    await other.close()
    await open('/guests'); await page.getByText('Signed in as ' + owner).waitFor({ state: 'attached' })
    await title('Guest List').waitFor()

    // One very long word in a name or place breaks, rather than widen the page and lose the phone's bottom bar.
    const long = 'Venkatanarasimharajuvaripetalakshminarayanasubramaniamhousehold'
    await guestAt({ name: long + ' Rao', household: long, transportRequired: 'Yes', stayRequired: 'Yes' })
    const longGuest = (await page.evaluate(id => fetch('/api/workspace/weddings/' + id + '/guests').then(response => response.json()), id)).find(guest => guest.household === long)
    await api(page, '/api/workspace/weddings/' + id + '/transportation', { ...ride, passengers: [{ id: longGuest.id, revision: longGuest.revision }], date: '2027-02-10', time: '14:00', pickupPoint: long, dropPoint: long, driver: long, driverPhone: '' })
    await event(long, '2027-02-10T12:00', 60, null)
    await dayTask(long, '2027-02-10')
    for (const [path, heading] of [['/wedding-day', 'Wedding Day'], ['/guests', 'Guest List'], ['/functions-events', 'Functions & Events'], ['/schedule-board', 'Schedule Board'],
      ['/family-responsibilities', 'Family Responsibilities'], ['/transportation', 'Transportation'], ['/accommodation', 'Accommodation'], ['/guest-rsvp', 'Guest RSVP']]) {
      await open(path + '?layout=cards'); await title(heading).waitFor()
      await page.locator('main').getByText(long).first().waitFor({ state: 'attached' })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), name + ': a long name widens ' + heading)
    }
    await open('/guests'); await title('Guest List').waitFor()

    // Money totals stay on one line at every width that gives them a box of their own.
    const demoPage = await context.newPage()
    for (const [path, size] of [['budget-vs-actual', 390], ['vendor-payments', 390], ['budget-vs-actual', 768], ['vendor-payments', 768], ['import-history', 1280]]) {
      await demoPage.setViewportSize({ width: size, height: 844 })
      await demoPage.goto('about:blank')
      await demoPage.goto(base + '/#demo/' + path)
      await demoPage.locator('.focus-summary dd').first().waitFor()
      // The amount is the first text in its box; a note can follow and wrap.
      const totals = await demoPage.locator('.focus-summary dd').evaluateAll(boxes => boxes.map(box => {
        const range = document.createRange()
        range.selectNodeContents(box.firstChild)
        return { text: box.firstChild.textContent, lines: new Set([...range.getClientRects()].map(line => Math.round(line.top))).size }
      }).filter(total => total.text.startsWith('₹')))
      assert.ok(totals.length > 2, name + ': no totals on ' + path)
      assert.deepEqual(totals.filter(total => total.lines > 1), [], name + ': totals split across lines on ' + path + ' at ' + size)
    }
    await demoPage.close()

    // The session can't be checked: offer a retry, not sign-in.
    const session = '**/api/workspace/session'
    await context.route(session, route => route.abort())
    await page.reload()
    await page.getByRole('button', { name: 'Try again' }).waitFor()
    assert.equal(await page.getByRole('heading', { name: /Sign in/ }).count(), 0)
    await context.unroute(session)
    await page.getByRole('button', { name: 'Try again' }).click()
    await title('Guest List').waitFor()

    // A session that has really ended still leads to sign-in.
    await context.clearCookies()
    await page.evaluate(() => { window.headings = [] })
    await open('/accommodation')
    await page.getByRole('heading', { name: 'Sign in to your wedding planner' }).waitFor()
    assert.ok(!(await page.evaluate(() => window.headings)).includes('My weddings'), name + ': wedding list shown before sign-in')
    assert.deepEqual(problems, [], name)
    await context.close()
  }))
  console.log('Wedding navigation, guest search, date change, failed loads, account switch, access loss and sign-in, desktop and mobile: PASS')
} finally { await browser.close() }
